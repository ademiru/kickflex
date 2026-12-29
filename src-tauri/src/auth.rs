//! The kick.com session: sign-in through Kick's own page in a separate window, secure storage,
//! sign-out, and noticing when Kick has ended the session.

use std::sync::PoisonError;
use std::sync::atomic::Ordering;
use std::path::{Path, PathBuf};
use std::time::Duration;

use kick_core::types::Me;
use kick_core::{ApiError, ErrorKind, session_token_from_cookie};
use tauri::{AppHandle, Emitter, Manager, Url, WebviewUrl, WebviewWindowBuilder};

use crate::AppState;

pub const LOGIN_WINDOW: &str = "login";
const KICK_HOME: &str = "https://kick.com/";
/// Kick's own sign-in page (captcha, 2FA, social sign-in); it returns to kick.com when done.
const KICK_LOGIN: &str = "https://id.kick.com/login?redirect=https%3A%2F%2Fkick.com%2F";
const SESSION_COOKIE: &str = "session_token";
const FOLLOW_WINDOW: &str = "follow";
const SUBSCRIBE_WINDOW: &str = "subscribe";
const COOKIE_POLL: Duration = Duration::from_millis(700);

/// Keep the original Windows credential namespace across updates. No secrets in frontend storage.
mod store {
    use kick_core::ApiError;

    const ACCOUNT: &str = "kick-session";

    fn entry(service: &str) -> Result<keyring::Entry, ApiError> {
        keyring::Entry::new(service, ACCOUNT).map_err(|e| ApiError::internal(format!("credential store: {e}")))
    }

    pub fn load(service: &str) -> Result<Option<String>, ApiError> {
        match entry(service)?.get_password() {
            Ok(token) if !token.trim().is_empty() => Ok(Some(token)),
            Ok(_) | Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(ApiError::internal(format!("credential store: {e}"))),
        }
    }

    pub fn save(service: &str, token: &str) -> Result<(), ApiError> {
        entry(service)?.set_password(token).map_err(|e| ApiError::internal(format!("credential store: {e}")))
    }

    pub fn delete(service: &str) -> Result<(), ApiError> {
        match entry(service)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(ApiError::internal(format!("credential store: {e}"))),
        }
    }
}

/// Restores the stored session at startup (validated lazily by `auth_status`).
pub fn restore(state: &AppState, service: &str) {
    match store::load(service) {
        Ok(token) => state.kick.set_session(token),
        Err(err) => log::warn!("could not read the stored session: {err}"),
    }
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, ApiError> + Send + 'static) -> Result<T, ApiError> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| ApiError::internal(format!("background task: {e}")))?
}

fn emit_changed(app: &AppHandle, me: Option<&Me>) {
    if let Err(err) = app.emit_to("main", "auth:changed", me) {
        log::warn!("auth:changed not delivered: {err}");
    }
}

/// Forgets the session locally: memory, credential store, realtime identity.
async fn forget(app: &AppHandle) -> Result<(), ApiError> {
    let state = app.state::<AppState>();
    let had_session = state.kick.signed_in();
    let service = app.config().identifier.clone();
    blocking(move || store::delete(&service)).await?;
    state.kick.set_session(None);
    state.presence.stop();
    crate::relay::close(app);
    for label in [FOLLOW_WINDOW, SUBSCRIBE_WINDOW] {
        if let Some(window) = app.get_webview_window(label) {
            let _ = window.destroy();
        }
    }
    if had_session {
        state.realtime.viewer(None);
        state.realtime.session_changed();
    }
    emit_changed(app, None);
    Ok(())
}

// A single anonymous response on startup is not enough to erase a saved login.
async fn verify_account<T, F: Future<Output = Result<T, ApiError>>>(
    mut check: impl FnMut() -> F,
    pause: Duration,
) -> Result<Option<T>, ApiError> {
    match check().await {
        Ok(value) => return Ok(Some(value)),
        Err(e) if e.kind == ErrorKind::Unauthorized => tokio::time::sleep(pause).await,
        Err(e) => return Err(e),
    }
    match check().await {
        Ok(value) => Ok(Some(value)),
        Err(e) if e.kind == ErrorKind::Unauthorized => Ok(None),
        Err(e) => Err(e),
    }
}

pub async fn status(app: &AppHandle) -> Result<Option<Me>, ApiError> {
    let state = app.state::<AppState>();
    let _guard = state.session_lock.lock().await;
    if !state.kick.signed_in() {
        // Credential Manager itself can be temporarily unavailable during startup.
        let service = app.config().identifier.clone();
        let Some(saved) = blocking(move || store::load(&service)).await? else { return Ok(None) };
        state.kick.set_session(Some(saved));
        state.realtime.session_changed();
    }
    let account = verify_account(|| state.kick.me(), Duration::from_secs(2)).await?;
    match &account {
        Some(me) => state.realtime.viewer(Some(me.id)),
        None => forget(app).await?,
    }
    Ok(account)
}

/// A session call failed as unauthorized: if Kick really ended the session, sign out everywhere.
pub async fn check_unauthorized<T>(app: &AppHandle, result: Result<T, ApiError>) -> Result<T, ApiError> {
    if let Err(err) = &result
        && err.kind == ErrorKind::Unauthorized
        && app.state::<AppState>().kick.signed_in()
    {
        // `status` clears the session when Kick no longer knows it.
        if let Err(check) = status(app).await {
            log::warn!("session check failed: {check}");
        }
    }
    result
}

// This directory is only for Kick's sign-in webview. It is independent of the product
// name, the executable location, the main window's local storage and the user's browser.
fn profile(app: &AppHandle) -> Result<PathBuf, ApiError> {
    app.path().app_local_data_dir().map(|dir| dir.join("kick-signin"))
        .map_err(|_| ApiError::internal("sign-in profile unavailable"))
}

/// The profile, emptied first if signing out could not finish doing so.
fn ready_profile(app: &AppHandle) -> Result<PathBuf, ApiError> {
    let dir = profile(app)?;
    let marker = dir.with_extension("clear");
    if marker.exists() {
        clear_profile(&dir)?;
        std::fs::remove_file(marker).map_err(|_| ApiError::internal("resetting sign-in profile"))?;
    }
    Ok(dir)
}

fn clear_profile(dir: &Path) -> Result<(), ApiError> {
    match std::fs::remove_dir_all(dir) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(_) => Err(ApiError::internal("could not clear sign-in profile")),
    }
}

pub async fn logout(app: &AppHandle) -> Result<(), ApiError> {
    let state = app.state::<AppState>();
    let _guard = state.session_lock.lock().await;
    state.login_epoch.fetch_add(1, Ordering::SeqCst);
    finish(app, Err(ApiError::invalid("signed out")));
    if let Some(window) = app.get_webview_window(LOGIN_WINDOW) {
        window.destroy().map_err(|_| ApiError::internal("closing the sign-in window"))?;
    }
    let dir = profile(app)?;
    let marker = dir.with_extension("clear");
    let marked = !dir.exists() || std::fs::write(&marker, []).is_ok();
    forget(app).await?;
    // WebView2 can keep files locked briefly after its last window closes.
    blocking(move || {
        for _ in 0..10 {
            if clear_profile(&dir).is_ok() {
                let _ = std::fs::remove_file(marker);
                return Ok(());
            }
            std::thread::sleep(Duration::from_millis(150));
        }
        Err(ApiError::internal(if marked { "sign-in profile is still busy" } else { "could not remove sign-in profile" }))
    }).await
}

fn channel_page(slug: &str, page: &str) -> Result<Url, ApiError> {
    if slug.is_empty() || slug.len() > 100 || !slug.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_') {
        return Err(ApiError::invalid("invalid channel"));
    }
    Url::parse(&format!("{KICK_HOME}{slug}{page}")).map_err(|_| ApiError::invalid("invalid channel"))
}

/// kick.com's own scripts read this cookie to authorize their API calls (the follow button among
/// them), exactly as kick.com sets it; hidden from them, the page only looks signed in.
fn session_cookie(token: &str) -> tauri::webview::Cookie<'static> {
    let encoded = percent_encoding::utf8_percent_encode(token, percent_encoding::NON_ALPHANUMERIC).to_string();
    tauri::webview::Cookie::build((SESSION_COOKIE, encoded)).domain("kick.com").path("/").secure(true).http_only(false).build()
}

/// Resolves when the window is gone.
fn closed(window: &tauri::WebviewWindow) -> tokio::sync::oneshot::Receiver<()> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    let sender = std::sync::Mutex::new(Some(tx));
    window.on_window_event(move |event| {
        if matches!(event, tauri::WindowEvent::Destroyed)
            && let Some(tx) = sender.lock().unwrap_or_else(PoisonError::into_inner).take()
        {
            let _ = tx.send(());
        }
    });
    rx
}

/// Kick's own subscribe page, signed in, with its payment form or gift choices already open. Choosing
/// how to pay and paying is between the viewer and Kick: the form is neither filled in nor read.
/// Resolves when the window closes, by itself once Kick reports the change; `true` if it did.
pub async fn subscribe_window(app: &AppHandle, channel_id: u64, slug: &str, gift: bool, turkish: bool) -> Result<bool, ApiError> {
    let url = channel_page(slug, "/subscribe")?;
    let state = app.state::<AppState>();
    let token = state.kick.session().ok_or_else(|| ApiError::unauthorized("not signed in"))?;
    let main = app.get_webview_window("main").ok_or_else(|| ApiError::internal("missing main window"))?;
    let error = |_| ApiError::internal("could not open Kick");
    // One at a time; its name is free again only once it is really gone.
    if let Some(open) = app.get_webview_window(SUBSCRIBE_WINDOW) {
        open.destroy().map_err(error)?;
        for _ in 0..100 {
            if app.get_webview_window(SUBSCRIBE_WINDOW).is_none() {
                break;
            }
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
    }
    let title = match (turkish, gift) {
        (true, false) => format!("Kick · {slug} kanalına abone ol"),
        (true, true) => format!("Kick · {slug} kanalına abonelik hediye et"),
        (false, false) => format!("Kick · Subscribe to {slug}"),
        (false, true) => format!("Kick · Gift subs to {slug}"),
    };
    let window = WebviewWindowBuilder::new(app, SUBSCRIBE_WINDOW, WebviewUrl::External(Url::parse("about:blank").expect("valid blank page")))
        .title(title)
        .inner_size(860.0, 760.0)
        .min_inner_size(480.0, 560.0)
        .parent(&main).map_err(error)?
        .center()
        .data_directory(ready_profile(app)?)
        .general_autofill_enabled(false)
        // Banks and payment providers have their own addresses.
        .on_navigation(|url| url.scheme() == "https" || url.as_str() == "about:blank")
        // The channel is already playing in the main window.
        .initialization_script(r#"document.addEventListener("play", (e) => { e.target.muted = true; e.target.pause(); }, true);"#)
        .build().map_err(error)?;
    let gone = closed(&window);
    if let Err(err) = window.set_cookie(session_cookie(&token)).and_then(|_| window.navigate(url)) {
        let _ = window.destroy();
        return Err(error(err));
    }
    let kick = state.kick.clone();
    // What Kick counted before the payment; without it the viewer closes the window themselves.
    let before = kick.support(channel_id).await.ok();
    let changed = |now: kick_core::Support| before.is_some_and(|before| if gift { now.gifted > before.gifted } else { now.subscribed && !before.subscribed });
    tokio::select! {
        // Closed right after paying, before the last look.
        _ = gone => Ok(kick.support(channel_id).await.is_ok_and(changed)),
        result = watch_payment(&kick, &window, channel_id, gift, changed) => {
            let _ = window.destroy();
            result.map(|()| true)
        }
    }
}

/// Opens what the viewer asked for on Kick's page, by the page's own button: the one with the price
/// brings up the payment form, the one beside it the gift choices. One press in the page's life, and
/// never inside a dialog: the form has a Pay button of its own, which only the viewer may press.
fn payment_script(gift: bool) -> String {
    format!(
        r##"(() => {{
  if (location.origin !== "https://kick.com" || document.readyState === "loading") return "wait";
  if (!location.pathname.endsWith("/subscribe")) return "none";
  if (window.kickflexPressed || [...document.querySelectorAll("[role=dialog]")].some((d) => d.getClientRects().length && !d.closest("#onetrust-consent-sdk"))) return "open";
  // Until React has taken the button over, a press does nothing.
  const buttons = [...document.querySelectorAll("main button, body > div button")]
    .filter((b) => !b.disabled && !b.closest("[role=dialog], form") && Object.keys(b).some((k) => k.startsWith("__reactProps")));
  const priced = buttons.find((b) => /^(Subscribe|Abone Ol)\s*\$\d/.test(b.innerText.trim()));
  const button = {gift} ? buttons.find((b) => ["Gift subs", "Abonelik hediye et"].includes(b.innerText.trim())) : priced;
  if (!button) return "wait";
  window.kickflexPressed = true;
  button.click();
  return "open";
}})()"##
    )
}

/// Resolves once Kick counts the subscription or the gift.
async fn watch_payment(
    kick: &kick_core::Kick,
    window: &tauri::WebviewWindow,
    channel_id: u64,
    gift: bool,
    changed: impl Fn(kick_core::Support) -> bool,
) -> Result<(), ApiError> {
    const STEP: Duration = Duration::from_millis(400);
    const CHECK: Duration = Duration::from_secs(4);
    let script = payment_script(gift);
    // A page in another language or layout is left as it is after this: its own buttons are right there.
    for _ in 0..40 {
        match crate::relay::eval(window, script.clone()).await.as_deref() {
            Some(r#""open""#) => break,
            Some(r#""none""#) => return Err(ApiError::not_found("the channel sells no subscriptions")),
            _ => tokio::time::sleep(STEP).await,
        }
    }
    let mut pause = CHECK;
    loop {
        tokio::time::sleep(pause).await;
        match kick.support(channel_id).await {
            Ok(now) if changed(now) => {
                // Kick's own confirmation gets its moment.
                tokio::time::sleep(CHECK).await;
                return Ok(());
            }
            Ok(_) => pause = CHECK,
            Err(_) => pause = (pause * 2).min(Duration::from_secs(30)),
        }
    }
}

/// Follows or unfollows on Kick's own page, which Kick's follow limits accept when the API refuses.
/// No session data crosses frontend IPC; the command resolves when the window closes.
pub async fn follow_window(app: &AppHandle, slug: &str, follow: bool, turkish: bool) -> Result<(), ApiError> {
    use tauri::webview::NewWindowResponse;

    let url = channel_page(slug, "")?;
    let state = app.state::<AppState>();
    let token = state.kick.session().ok_or_else(|| ApiError::unauthorized("not signed in"))?;
    let main = app.get_webview_window("main").ok_or_else(|| ApiError::internal("missing main window"))?;
    let blank = Url::parse("about:blank").expect("valid blank page");
    let error = |_| ApiError::internal("could not open Kick");
    let prompt = match (turkish, follow) {
        (true, true) => "Takip et ve bu pencereyi kapat",
        (true, false) => "Takipten çık ve bu pencereyi kapat",
        (false, true) => "Follow and close this window",
        (false, false) => "Unfollow and close this window",
    };
    let window = WebviewWindowBuilder::new(app, FOLLOW_WINDOW, WebviewUrl::External(blank))
        .title(format!("KickFlex · {slug} · {prompt}"))
        .inner_size(860.0, 650.0)
        .parent(&main).map_err(error)?
        .center()
        .incognito(true)
        .visible(false)
        .on_navigation(|url| url.as_str() == "about:blank"
            || (url.scheme() == "https" && matches!(url.host_str(), Some("kick.com" | "id.kick.com")) && url.port().is_none()))
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .build().map_err(error)?;
    let gone = closed(&window);
    if state.kick.session().as_ref() != Some(&token) {
        let _ = window.destroy();
        return Err(ApiError::unauthorized("session changed"));
    }
    // The page works out of sight; the window only shows up if that stalls.
    if let Err(err) = window.set_cookie(session_cookie(&token)).and_then(|_| window.navigate(url)) {
        let _ = window.destroy();
        return Err(error(err));
    }
    tauri::async_runtime::spawn(press_follow(app.clone(), window.clone(), slug.to_owned(), follow));
    gone.await.map_err(|_| ApiError::internal("Kick window interrupted"))
}

/// Kick's follow button, by the labels its English and Turkish pages use, pressed once per page.
/// Unfollowing presses "Following" and then the "Unfollow" Kick asks to confirm with.
fn follow_script(want: bool) -> String {
    let (press, confirm) = if want {
        (r#"["Follow","Takip Et"]"#, "[]")
    } else {
        (r#"["Following","Takip ediliyor"]"#, r#"["Unfollow","Takibi Bırak"]"#)
    };
    format!(
        r#"(() => {{
  const named = (labels) => (b) => labels.includes(b.getAttribute("aria-label")) || labels.includes(b.innerText.trim());
  const usable = (b) => !b.disabled && !b.hasAttribute("inert") && b.getAttribute("aria-hidden") !== "true";
  const confirm = [...document.querySelectorAll('[role="dialog"] button, [role="alertdialog"] button')].find((b) => named({confirm})(b) && usable(b));
  if (confirm) return confirm.click();
  if (window.__rustykickPressed) return;
  const button = [...document.querySelectorAll("button")].find((b) => named({press})(b) && usable(b));
  if (button) {{ window.__rustykickPressed = true; button.click(); }}
}})()"#
    )
}

/// Presses follow on the page and closes it as soon as Kick confirms the change.
/// Shown after ten seconds without a confirmation, so the viewer can finish it by hand.
async fn press_follow(app: AppHandle, window: tauri::WebviewWindow, slug: String, want: bool) {
    const STEP: Duration = Duration::from_millis(750);
    let script = follow_script(want);
    let mut channel = None;
    let mut next_check = tokio::time::Instant::now() + STEP * 2;
    let mut pause = STEP * 2;
    for step in 0u32..80 {
        tokio::time::sleep(STEP).await;
        if app.get_webview_window(FOLLOW_WINDOW).is_none() {
            return;
        }
        let _ = window.eval(&script);
        if tokio::time::Instant::now() >= next_check {
            let kick = app.state::<AppState>().kick.clone();
            let state = async {
                if channel.is_none() {
                    channel = Some(kick.channel_id(&slug).await?);
                }
                kick.follow_state(channel.unwrap_or_default()).await
            };
            match state.await {
                Ok(Some(now)) if now == want => {
                    let _ = window.destroy();
                    return;
                }
                Ok(_) => {}
                Err(err) => {
                    log::warn!("follow check for {slug}: {err}");
                    // Asking on while Kick refuses only keeps the refusal alive.
                    pause = (pause * 2).min(Duration::from_secs(15));
                }
            }
            next_check = tokio::time::Instant::now() + pause;
        }
        if step == 13 {
            let _ = window.show();
            let _ = window.set_focus();
        }
    }
}

pub async fn login(app: &AppHandle, turkish: bool, google: bool) -> Result<Me, ApiError> {
    let state = app.state::<AppState>();
    let guard = state.session_lock.lock().await;
    let (tx, rx) = tokio::sync::oneshot::channel();
    let first = {
        let mut waiters = state.login_waiters.lock().unwrap_or_else(PoisonError::into_inner);
        waiters.push(tx);
        waiters.len() == 1
    };
    if first {
        let epoch = state.login_epoch.fetch_add(1, Ordering::SeqCst) + 1;
        if let Err(err) = open_window(app, turkish, google, epoch) {
            finish(app, Err(err));
        }
    } else if let Some(window) = app.get_webview_window(LOGIN_WINDOW) {
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
    drop(guard);
    rx.await.unwrap_or_else(|_| Err(ApiError::internal("sign-in was interrupted")))
}

/// Resolves every pending `auth_login` call.
fn finish(app: &AppHandle, result: Result<Me, ApiError>) {
    let waiters = std::mem::take(&mut *app.state::<AppState>().login_waiters.lock().unwrap_or_else(PoisonError::into_inner));
    for waiter in waiters {
        let _ = waiter.send(result.clone());
    }
}

fn kick_login_page(url: &Url) -> bool {
    url.origin().ascii_serialization() == "https://id.kick.com" && url.path() == "/login"
}

fn open_window(app: &AppHandle, turkish: bool, google: bool, epoch: u64) -> Result<(), ApiError> {
    let dir = ready_profile(app)?;
    let choose_google = std::sync::atomic::AtomicBool::new(google);
    let url: Url = KICK_LOGIN.parse().map_err(|e| ApiError::internal(format!("{e}")))?;
    let main = app.get_webview_window("main");
    let mut builder = WebviewWindowBuilder::new(app, LOGIN_WINDOW, WebviewUrl::External(url))
        .title(if turkish { "Kick ile giriş yap" } else { "Sign in with Kick" })
        .inner_size(590.0, 760.0)
        .min_inner_size(420.0, 560.0)
        .data_directory(dir)
        .general_autofill_enabled(false)
        .on_navigation(|url| url.scheme() == "https" || url.as_str() == "about:blank")
        .on_page_load(move |window, payload| {
            // Only start the provider selected by the viewer, once, on Kick's own page.
            // Google handles account choice, password and 2FA; a cancellation stays on Kick.
            if payload.event() == tauri::webview::PageLoadEvent::Finished
                && kick_login_page(payload.url()) && choose_google.swap(false, Ordering::SeqCst)
            {
                // The server renders the button before Kick attaches its submit handler.
                // Leave the normal form alone if the viewer starts interacting first.
                let _ = window.eval(r#"if (location.origin === 'https://id.kick.com' && location.pathname === '/login') {
                    const controller = new AbortController();
                    const stop = () => controller.abort();
                    for (const event of ['pointerdown', 'keydown', 'pagehide']) {
                        window.addEventListener(event, stop, {once: true, signal: controller.signal});
                    }
                    setTimeout(() => {
                        if (controller.signal.aborted || location.pathname !== '/login') return;
                        stop();
                        document.querySelector('button[data-testid="oauth-google"]:enabled')?.click();
                    }, 900);
                }"#);
            }
        })
        .focused(true);
    builder = match &main {
        Some(main) => builder.parent(main).map_err(|e| ApiError::internal(format!("sign-in window: {e}")))?.center(),
        None => builder.center(),
    };
    let window = builder.build().map_err(|e| ApiError::internal(format!("sign-in window: {e}")))?;
    let handle = app.clone();
    window.on_window_event(move |event| {
        if matches!(event, tauri::WindowEvent::Destroyed) {
            let handle = handle.clone();
            tauri::async_runtime::spawn(async move {
                let state = handle.state::<AppState>();
                let _guard = state.session_lock.lock().await;
                if state.login_epoch.compare_exchange(epoch, epoch + 1, Ordering::SeqCst, Ordering::SeqCst).is_ok() {
                    finish(&handle, Err(ApiError::invalid("the sign-in window was closed")));
                }
            });
        }
    });
    let app = app.clone();
    tauri::async_runtime::spawn(async move { watch(app, epoch).await });
    Ok(())
}

/// Watches the sign-in window's cookies until kick.com sets a session that `/api/v1/user` accepts.
async fn watch(app: AppHandle, epoch: u64) {
    let home: Url = match KICK_HOME.parse() {
        Ok(url) => url,
        Err(_) => return,
    };
    let mut rejected: Option<String> = None;
    loop {
        tokio::time::sleep(COOKIE_POLL).await;
        let state = app.state::<AppState>();
        if state.login_epoch.load(Ordering::SeqCst) != epoch { return; }
        let Some(window) = app.get_webview_window(LOGIN_WINDOW) else { return };
        // Do not inspect cookies while the provider is still choosing an account.
        if !window.url().is_ok_and(|url| url.origin() == home.origin()) {
            continue;
        }
        // Must run off the main thread on Windows (WebView2 cookie manager), which this task is.
        let cookies = match window.cookies_for_url(home.clone()) {
            Ok(cookies) => cookies,
            Err(err) => {
                log::warn!("reading sign-in cookies failed: {err}");
                continue;
            }
        };
        let Some(token) =
            cookies.iter().find(|c| c.name() == SESSION_COOKIE).and_then(|c| session_token_from_cookie(c.value()))
        else {
            continue;
        };
        if rejected.as_deref() == Some(token.as_str()) {
            continue;
        }
        match verify_account(|| state.kick.me_with(&token), Duration::from_secs(2)).await {
            Ok(Some(me)) => {
                let _guard = state.session_lock.lock().await;
                if state.login_epoch.load(Ordering::SeqCst) != epoch { return; }
                if app.get_webview_window(LOGIN_WINDOW).is_none() {
                    finish(&app, Err(ApiError::invalid("the sign-in window was closed")));
                    return;
                }
                let stored = token.clone();
                let service = app.config().identifier.clone();
                if let Err(err) = blocking(move || store::save(&service, &stored)).await {
                    let _ = window.destroy();
                    finish(&app, Err(err));
                    return;
                }
                state.kick.set_session(Some(token));
                state.realtime.viewer(Some(me.id));
                state.realtime.session_changed();
                emit_changed(&app, Some(&me));
                let _ = window.destroy();
                finish(&app, Ok(me));
                return;
            }
            // A cookie that isn't (yet) a signed-in session; wait for the next one.
            Ok(None) => rejected = Some(token),
            Err(err) => {
                let delay = if err.kind == ErrorKind::RateLimited { 30 } else { 3 };
                for _ in 0..delay {
                    if app.get_webview_window(LOGIN_WINDOW).is_none() { break; }
                    tokio::time::sleep(Duration::from_secs(1)).await;
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_temporary_failure_is_not_logout() {
        tauri::async_runtime::block_on(async {
            let denied = || Err::<u32, _>(ApiError::unauthorized("expired"));
            for second in [Ok(42), denied(), Err(ApiError::network("offline"))] {
                let expected = match &second {
                    Ok(id) => Ok(Some(*id)),
                    Err(e) if e.kind == ErrorKind::Unauthorized => Ok(None),
                    Err(e) => Err(e.clone()),
                };
                let mut replies = [denied(), second].into_iter();
                let result = verify_account(|| std::future::ready(replies.next().unwrap()), Duration::ZERO).await;
                assert_eq!(result, expected);
            }
        });
    }

    #[test]
    fn google_starts_only_at_kicks_https_login() {
        assert!(kick_login_page(&KICK_LOGIN.parse().unwrap()));
        for other in ["https://id.kick.com.example.com/login", "https://accounts.google.com/login",
                      "http://id.kick.com/login", "https://id.kick.com/callback"] {
            assert!(!kick_login_page(&other.parse().unwrap()));
        }
    }

    #[test]
    fn logout_only_clears_the_signin_profile() {
        let root = tempfile::tempdir().unwrap();
        let profile = root.path().join("kick-signin");
        std::fs::create_dir_all(profile.join("Default")).unwrap();
        std::fs::write(profile.join("Default/Cookies"), []).unwrap();
        let settings = root.path().join("settings");
        std::fs::write(&settings, []).unwrap();
        clear_profile(&profile).unwrap();
        clear_profile(&profile).unwrap();
        assert!(!profile.exists());
        assert!(settings.exists());
    }

    #[cfg(windows)]
    #[test]
    fn credential_survives_reopen_until_logout() {
        let isolated = format!("kickflex.test.{}.{}", std::process::id(),
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos());
        store::save(&isolated, "fixture").unwrap();
        let restored = store::load(&isolated);
        store::delete(&isolated).unwrap();
        assert!(restored.unwrap().as_deref() == Some("fixture"));
        assert!(store::load(&isolated).unwrap().is_none());
    }
}
