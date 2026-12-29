//! Kick links clicked in other programs. Windows gives every web link to one browser, so the viewer can
//! choose KickFlex as it: Kick's pages open here, every other address goes on to their own browser.
//! That hand-over runs before anything else of KickFlex, so it works whatever state the app is in.
use std::{ffi::OsString, io, path::Path, os::windows::process::CommandExt, process::Command, sync::LazyLock};

use kick_core::ApiError;
use serde::Serialize;
use tauri::Url;
use tauri_plugin_opener::open_url;
use windows::{
    Win32::{
        Globalization::GetUserDefaultUILanguage,
        System::Com::{COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE, CoInitializeEx},
        UI::{
            Shell::{
                ASSOCF, ASSOCF_IS_PROTOCOL, ASSOCF_NONE, ASSOCSTR, ASSOCSTR_COMMAND, ASSOCSTR_PROGID, AssocQueryStringW, SEE_MASK_CLASSNAME, SEE_MASK_FLAG_NO_UI,
                SEE_MASK_NOASYNC, SHCNE_ASSOCCHANGED, SHCNF_IDLIST, SHChangeNotify, SHELLEXECUTEINFOW, ShellExecuteExW,
            },
            WindowsAndMessaging::{MB_ICONWARNING, MB_OK, MessageBoxW, SW_SHOWNORMAL},
        },
    },
    core::{HSTRING, PCWSTR, PWSTR},
};
use winreg::{
    RegKey,
    enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE},
};

// A development build registers beside the installed app, never over it.
const DEV: bool = cfg!(debug_assertions);
const NAME: &str = if DEV { "KickFlex Dev" } else { "KickFlex" };
const CLASS: &str = if DEV { "KickFlexDevURL" } else { "KickFlexURL" };
const STORE: &str = if DEV { r"Software\KickFlex Dev" } else { r"Software\KickFlex" };
const APPS: &str = r"Software\RegisteredApplications";
const APP_PATHS: &str = r"Software\Microsoft\Windows\CurrentVersion\App Paths";
/// Only Windows' own command for web links carries it.
const FLAG: &str = "--web";
const EDGE: &str = "MSEdgeHTM";

/// Pages only kick.com has; the frontend reads the same list.
static KICK_ONLY: LazyLock<Vec<String>> =
    LazyLock::new(|| serde_json::from_str(include_str!("../../src/lib/kickOnly.json")).expect("a list of names"));

fn web(address: &str) -> Option<Url> {
    Url::parse(address).ok().filter(|url| {
        matches!(url.scheme(), "http" | "https") && url.username().is_empty() && url.password().is_none()
    })
}

/// Whether KickFlex has a place for this address.
pub fn kick_page(address: &str) -> bool {
    web(address).is_some_and(|url| {
        matches!(url.host_str(), Some("kick.com" | "www.kick.com" | "m.kick.com" | "player.kick.com"))
            && url.port().is_none()
            && url.path_segments().and_then(|mut path| path.find(|part| !part.is_empty()))
                .is_none_or(|first| !KICK_ONLY.iter().any(|page| page.eq_ignore_ascii_case(first)))
    })
}

fn user() -> RegKey {
    RegKey::predef(HKEY_CURRENT_USER)
}

fn stored() -> io::Result<RegKey> {
    user().open_subkey(STORE)
}

fn on() -> bool {
    stored().and_then(|key| key.get_value::<u32, _>("KickLinks")).is_ok_and(|on| on == 1)
}

/// What Windows has registered for a scheme or a class.
fn association(name: &str, flags: ASSOCF, what: ASSOCSTR) -> Option<String> {
    let mut buffer = [0u16; 2048];
    let mut length = buffer.len() as u32;
    // SAFETY: `length` is the capacity of `buffer`, which outlives the call.
    unsafe { AssocQueryStringW(flags, what, &HSTRING::from(name), PCWSTR::null(), Some(PWSTR(buffer.as_mut_ptr())), &mut length) }.ok().ok()?;
    Some(String::from_utf16_lossy(&buffer[..(length as usize).saturating_sub(1)]))
}

/// The program Windows gives this kind of address to.
fn current(scheme: &str) -> Option<String> {
    association(scheme, ASSOCF_IS_PROTOCOL, ASSOCSTR_PROGID)
}

fn chosen(scheme: &str) -> bool {
    current(scheme).is_some_and(|class| class == CLASS)
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Browser {
    /// Its class in the registry.
    id: String,
    name: String,
}

/// Every program that opens https addresses, except KickFlex.
fn browsers() -> Vec<Browser> {
    let mut found: Vec<Browser> = Vec::new();
    for root in [user(), RegKey::predef(HKEY_LOCAL_MACHINE)] {
        let Ok(apps) = root.open_subkey(APPS) else { continue };
        for (registered, _) in apps.enum_values().flatten() {
            let Ok(app) = apps.get_value::<String, _>(&registered).and_then(|path| root.open_subkey(path)) else { continue };
            let Ok(id) = app.open_subkey("URLAssociations").and_then(|urls| urls.get_value::<String, _>("https")) else { continue };
            if ["KickFlexURL", "KickFlexDevURL"].contains(&id.as_str()) || found.iter().any(|b| b.id == id) {
                continue;
            }
            // Names starting with @ point into a resource file.
            let name = app.get_value::<String, _>("ApplicationName").ok().filter(|name| !name.is_empty() && !name.starts_with('@'));
            found.push(Browser { id, name: name.unwrap_or(registered) });
        }
    }
    found.sort_by_key(|b| b.name.to_lowercase());
    found
}

/// The browser for everything that isn't Kick, then the ones to try if it is gone.
fn in_order(mut all: Vec<Browser>, preferred: Option<&str>) -> Vec<Browser> {
    all.sort_by_key(|b| (Some(b.id.as_str()) != preferred, b.id != EDGE));
    all
}

fn elsewhere() -> Vec<Browser> {
    let preferred = stored().and_then(|key| key.get_value::<String, _>("Browser")).ok();
    in_order(browsers(), preferred.as_deref())
}

/// A browser's registered command for this address: the program, and its arguments as they are.
fn command_for(registered: &str, url: &Url) -> Option<(String, String)> {
    let registered = registered.trim();
    let (program, arguments) = match registered.strip_prefix('"') {
        Some(rest) => rest.split_once('"')?,
        None => registered.split_once(' ')?,
    };
    // A parsed address has no spaces or quotes left, so it can't become another argument.
    let place = ["%1", "%L", "%l"].into_iter().find(|place| arguments.contains(place))?;
    Some((program.into(), arguments.trim_start().replacen(place, url.as_str(), 1)))
}

/// Opens the address with this browser, whatever Windows' default is.
fn open_with(browser: &Browser, url: &Url) -> bool {
    // By its own command: given only the class, Windows may download the page and hand over a file.
    if let Some((program, arguments)) = association(&browser.id, ASSOCF_NONE, ASSOCSTR_COMMAND).and_then(|c| command_for(&c, url)) {
        return Command::new(program).raw_arg(arguments).spawn().is_ok();
    }
    // Browsers from the Store have no command.
    let (class, file) = (HSTRING::from(&browser.id), HSTRING::from(url.as_str()));
    let mut info = SHELLEXECUTEINFOW {
        cbSize: size_of::<SHELLEXECUTEINFOW>() as u32,
        // The process may end right after, so the call has to finish first.
        fMask: SEE_MASK_CLASSNAME | SEE_MASK_NOASYNC | SEE_MASK_FLAG_NO_UI,
        lpClass: PCWSTR(class.as_ptr()),
        lpFile: PCWSTR(file.as_ptr()),
        nShow: SW_SHOWNORMAL.0,
        ..Default::default()
    };
    // SAFETY: both strings outlive the call. This thread is used for nothing else.
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
        ShellExecuteExW(&mut info).is_ok()
    }
}

fn open_elsewhere(url: Url) -> bool {
    std::thread::spawn(move || elsewhere().iter().any(|browser| open_with(browser, &url))).join().unwrap_or(false)
}

/// Started by Windows for a web link that isn't ours: passes it on. True when there is nothing left to do.
pub fn pass_on() -> bool {
    let mut args = std::env::args_os().skip(1);
    if args.next().is_none_or(|arg| arg != FLAG) {
        return false;
    }
    let address = args.next().unwrap_or_default().to_string_lossy().into_owned();
    if on() && kick_page(&address) {
        return false;
    }
    if let Some(url) = web(&address)
        && !open_elsewhere(url)
    {
        // SAFETY: a plain message box; both strings outlive it.
        unsafe {
            let turkish = GetUserDefaultUILanguage() & 0x3ff == 0x1f;
            let text = if turkish { "Bu bağlantıyı açacak başka bir tarayıcı bulunamadı. Windows Ayarları → Varsayılan uygulamalar'dan bir tarayıcı seç." }
                else { "No other browser was found for this link. Choose one in Windows Settings → Default apps." };
            MessageBoxW(None, &HSTRING::from(text), &HSTRING::from(NAME), MB_OK | MB_ICONWARNING);
        }
    }
    true
}

fn app_path(exe: &Path) -> String {
    format!(r"{APP_PATHS}\{}", exe.file_name().unwrap_or_default().display())
}

fn command() -> io::Result<String> {
    Ok(format!("\"{}\" {FLAG} \"%1\"", std::env::current_exe()?.display()))
}

/// Puts KickFlex on Windows' list of browsers. Windows lets only the viewer choose from it.
fn register() -> io::Result<()> {
    let (user, icon) = (user(), format!("\"{}\",0", std::env::current_exe()?.display()));
    let (class, _) = user.create_subkey(format!(r"Software\Classes\{CLASS}"))?;
    class.set_value("", &NAME)?;
    class.set_value("URL Protocol", &"")?;
    class.create_subkey("DefaultIcon")?.0.set_value("", &icon)?;
    class.create_subkey(r"shell\open\command")?.0.set_value("", &command()?)?;
    let (shown, _) = class.create_subkey("Application")?;
    shown.set_value("ApplicationName", &NAME)?;
    shown.set_value("ApplicationIcon", &icon)?;
    let (app, _) = user.create_subkey(format!(r"{STORE}\Capabilities"))?;
    app.set_value("ApplicationName", &NAME)?;
    app.set_value("ApplicationDescription", &"Opens Kick links itself and passes every other link to your browser.")?;
    app.set_value("ApplicationIcon", &icon)?;
    let (urls, _) = app.create_subkey("URLAssociations")?;
    urls.set_value("http", &CLASS)?;
    urls.set_value("https", &CLASS)?;
    user.create_subkey(APPS)?.0.set_value(NAME, &format!(r"{STORE}\Capabilities"))?;
    // Without this Windows may download a page first and hand over the file.
    let exe = std::env::current_exe()?;
    let (path, _) = user.create_subkey(app_path(&exe))?;
    path.set_value("", &exe.as_os_str())?;
    path.set_value("UseUrl", &1u32)?;
    // SAFETY: tells the shell to read its associations again; no memory is passed.
    unsafe { SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, None, None) };
    Ok(())
}

/// Takes KickFlex off the list again; only while Windows doesn't rely on it.
fn unregister() -> io::Result<()> {
    let gone = |result: io::Result<()>| match result {
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(()),
        other => other,
    };
    gone(user().open_subkey_with_flags(APPS, winreg::enums::KEY_SET_VALUE).and_then(|apps| apps.delete_value(NAME)))?;
    gone(user().delete_subkey_all(format!(r"Software\Classes\{CLASS}")))?;
    let exe = std::env::current_exe()?;
    // Another copy may own it by now.
    if user().open_subkey(app_path(&exe)).and_then(|key| key.get_value::<OsString, _>("")).is_ok_and(|path| path == exe) {
        gone(user().delete_subkey_all(app_path(&exe)))?;
    }
    gone(user().delete_subkey_all(STORE))?;
    unsafe { SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, None, None) };
    Ok(())
}

/// The viewer's browser is whichever one Windows used before KickFlex.
fn remember() -> io::Result<()> {
    match current("https") {
        Some(class) if class != CLASS && browsers().iter().any(|b| b.id == class) => user().create_subkey(STORE)?.0.set_value("Browser", &class),
        _ => Ok(()),
    }
}

/// Keeps the registration pointed at this executable, wherever it was moved.
pub fn start() -> io::Result<()> {
    let Ok(class) = user().open_subkey(format!(r"Software\Classes\{CLASS}\shell\open\command")) else { return Ok(()) };
    if class.get_value::<String, _>("").ok() != command().ok() {
        register()?;
    }
    remember()
}

#[derive(Serialize)]
pub struct WebLinks {
    on: bool,
    /// Windows gives web links to KickFlex.
    chosen: bool,
    /// Every other browser; the first one gets what isn't Kick.
    browsers: Vec<Browser>,
}

fn failed(what: &str) -> impl Fn(io::Error) -> ApiError {
    move |e| {
        log::warn!("{what}: {e}");
        ApiError::internal(what)
    }
}

#[tauri::command(async)]
pub fn web_links() -> WebLinks {
    WebLinks { on: on(), chosen: chosen("https"), browsers: elsewhere() }
}

#[tauri::command(async)]
pub fn web_links_set(on: bool) -> Result<WebLinks, ApiError> {
    let failed = failed("web links not saved");
    if !on && !chosen("https") && !chosen("http") {
        unregister().map_err(failed)?;
        return Ok(web_links());
    }
    // Turned off while Windows still sends links here: all of them are passed on.
    if on {
        register().and_then(|_| remember()).map_err(&failed)?;
    }
    user().create_subkey(STORE).and_then(|(key, _)| key.set_value("KickLinks", &u32::from(on))).map_err(&failed)?;
    Ok(web_links())
}

#[tauri::command(async)]
pub fn web_links_browser(id: String) -> Result<WebLinks, ApiError> {
    if !browsers().iter().any(|b| b.id == id) {
        return Err(ApiError::internal("no such browser"));
    }
    user().create_subkey(STORE).and_then(|(key, _)| key.set_value("Browser", &id)).map_err(failed("browser not saved"))?;
    Ok(web_links())
}

/// KickFlex's own page in Windows' default apps; older Windows opens the whole list.
#[tauri::command(async)]
pub fn web_links_choose() -> Result<(), ApiError> {
    let page = format!("ms-settings:defaultapps?registeredAppUser={}", NAME.replace(' ', "%20"));
    open_url(page, None::<&str>).map_err(|_| ApiError::internal("Windows settings did not open"))
}

/// Opens an address outside KickFlex, also when KickFlex is what Windows would open it with.
#[tauri::command(async)]
pub fn open_in_browser(url: String) -> Result<(), ApiError> {
    let url = web(&url).ok_or_else(|| ApiError::internal("not a web address"))?;
    let opened = if chosen(url.scheme()) { open_elsewhere(url) } else { open_url(url.as_str(), None::<&str>).is_ok() };
    opened.then_some(()).ok_or_else(|| ApiError::internal("no browser opened"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_kick_pages_we_have_stay_here() {
        for address in ["https://kick.com", "https://kick.com/xqc", "HTTPS://KICK.COM/xqc", "http://www.kick.com/xqc/videos/1", "https://m.kick.com/xqc?clip=clip_1", "https://player.kick.com/xqc", "https://kick.com/category/irl"] {
            assert!(kick_page(address), "{address}");
        }
        for address in [
            "https://kick.com/terms", "https://kick.com//Settings/profile", "https://id.kick.com/oauth/authorize", "https://dashboard.kick.com/stream",
            "https://kick.com.evil.example/xqc", "https://evil.example/https://kick.com/xqc", "https://kick.com@evil.example/", "https://a:b@kick.com/xqc",
            "https://kick.com:8443/xqc", "file:///C:/kick.com", "kick.com/xqc", "", "--flag",
        ] {
            assert!(!kick_page(address), "{address}");
        }
    }

    #[test]
    fn an_address_stays_one_argument() {
        let url = web("https://example.com/a b?q=\" --flag \"&u=ş#\"x y\"").unwrap();
        let safe = "https://example.com/a%20b?q=%22%20--flag%20%22&u=%C5%9F#%22x%20y%22";
        let of = |command: &str| command_for(command, &url);
        assert_eq!(of(r#""C:\Program Files\Zen\zen.exe" -osint -url "%1""#), Some((r"C:\Program Files\Zen\zen.exe".into(), format!("-osint -url \"{safe}\""))));
        assert_eq!(of(r"C:\chrome.exe --single-argument %1"), Some((r"C:\chrome.exe".into(), format!("--single-argument {safe}"))));
        assert_eq!(of(r#""C:\x.exe""#), None);
        assert_eq!(of(""), None);
    }

    #[test]
    fn a_missing_browser_leaves_the_rest_in_line() {
        let all = || ["Brave", EDGE, "Zen"].map(|id| Browser { id: id.into(), name: id.into() }).to_vec();
        let ids = |list: Vec<Browser>| list.into_iter().map(|b| b.id).collect::<Vec<_>>();
        assert_eq!(ids(in_order(all(), Some("Zen"))), ["Zen", EDGE, "Brave"]);
        assert_eq!(ids(in_order(all(), Some("Uninstalled"))), [EDGE, "Brave", "Zen"]);
        assert_eq!(ids(in_order(all(), None)), [EDGE, "Brave", "Zen"]);
    }
}
