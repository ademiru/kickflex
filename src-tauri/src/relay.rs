//! kick.com pages kept out of sight. Kick's firewall turns away requests from a plain HTTP client for
//! minutes at a time while the same requests from a browser page go through.

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::{Duration, Instant};

use kick_core::{ApiError, Relay};
use serde_json::json;
use tauri::webview::NewWindowResponse;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

struct Kind {
    window: &'static str,
    address: &'static str,
    ready: &'static str,
    /// The page closes after this long without a request.
    idle: Duration,
}

/// kick.com's own origin without its scripts, pictures or player.
const BLANK: Kind = Kind {
    window: "relay",
    address: "https://kick.com/robots.txt",
    ready: "document.readyState === 'complete'",
    idle: Duration::from_secs(180),
};

/// Following is accepted only from a page where Kick's bot check runs, so this is a real one, the
/// lightest without a player. The check is Kick's own script, left to do its work.
const CHECKED: Kind = Kind {
    window: "relay-checked",
    address: "https://kick.com/privacy-policy",
    ready: "window.KPSDK?.isReady?.() === true",
    idle: Duration::from_secs(90),
};

const OPENING: Duration = Duration::from_secs(12);
const ANSWER: Duration = Duration::from_secs(15);
const POLL: Duration = Duration::from_millis(25);

struct Page {
    app: AppHandle,
    kind: Kind,
    /// Held while the page opens or closes.
    turn: tokio::sync::Mutex<()>,
    used: Mutex<Instant>,
    count: AtomicU64,
}

pub struct Pages {
    blank: Arc<Page>,
    checked: Arc<Page>,
}

pub fn start(app: &AppHandle) -> Relay {
    let page = |kind| {
        Arc::new(Page {
            app: app.clone(),
            kind,
            turn: tokio::sync::Mutex::new(()),
            used: Mutex::new(Instant::now()),
            count: AtomicU64::new(0),
        })
    };
    let (blank, checked) = (page(BLANK), page(CHECKED));
    app.manage(Pages { blank: blank.clone(), checked: checked.clone() });
    Box::new(move |method, url, bearer| {
        let page = if method.as_str() == "POST" { checked.clone() } else { blank.clone() };
        Box::pin(async move { page.send(method.as_str(), &url, bearer.as_deref()).await })
    })
}

/// Opens the page a follow or an unfollow goes through, ahead of the press.
pub async fn prepare(app: &AppHandle, follow: bool) -> Result<(), ApiError> {
    let pages = app.state::<Pages>();
    let page = if follow { &pages.checked } else { &pages.blank }.clone();
    page.open().await.map(|_| ())
}

/// Signing out leaves nothing of the session behind in the page.
pub fn close(app: &AppHandle) {
    for kind in [BLANK, CHECKED] {
        if let Some(window) = app.get_webview_window(kind.window) {
            let _ = window.destroy();
        }
    }
}

impl Page {
    fn touch(&self) {
        *self.used.lock().unwrap_or_else(PoisonError::into_inner) = Instant::now();
    }

    async fn open(self: &Arc<Self>) -> Result<WebviewWindow, ApiError> {
        let _turn = self.turn.lock().await;
        self.touch();
        if let Some(window) = self.app.get_webview_window(self.kind.window) {
            return Ok(window);
        }
        let failed = |e: tauri::Error| ApiError::internal(format!("opening the page: {e}"));
        let main = self.app.get_webview_window("main").ok_or_else(|| ApiError::internal("missing main window"))?;
        let address = self.kind.address;
        let window = WebviewWindowBuilder::new(&self.app, self.kind.window, WebviewUrl::External(address.parse().expect("valid address")))
            .title("KickFlex")
            // Closes with the main window instead of keeping the app running.
            .parent(&main).map_err(failed)?
            .incognito(true)
            .visible(false)
            .focused(false)
            .skip_taskbar(true)
            .on_navigation(move |url| url.as_str() == address)
            .on_new_window(|_, _| NewWindowResponse::Deny)
            .build().map_err(failed)?;
        let ready = format!("location.origin === 'https://kick.com' && {}", self.kind.ready);
        let until = Instant::now() + OPENING;
        while Instant::now() < until {
            if eval(&window, ready.clone()).await.as_deref() == Some("true") {
                tauri::async_runtime::spawn(self.clone().close_when_idle());
                self.touch();
                return Ok(window);
            }
            tokio::time::sleep(POLL * 2).await;
        }
        let _ = window.destroy();
        Err(ApiError::internal("the page did not load"))
    }

    async fn close_when_idle(self: Arc<Self>) {
        loop {
            tokio::time::sleep(self.kind.idle / 6).await;
            let _turn = self.turn.lock().await;
            let Some(window) = self.app.get_webview_window(self.kind.window) else { return };
            if self.used.lock().unwrap_or_else(PoisonError::into_inner).elapsed() > self.kind.idle {
                let _ = window.destroy();
                return;
            }
        }
    }

    async fn send(self: &Arc<Self>, method: &str, url: &str, bearer: Option<&str>) -> Result<(u16, String), ApiError> {
        let window = self.open().await?;
        let id = self.count.fetch_add(1, Ordering::Relaxed);
        if eval(&window, request_script(id, method, url, bearer)).await.as_deref() != Some("true") {
            // A page that no longer answers or is not Kick's is of no use to the next request either.
            let _ = window.destroy();
            return Err(ApiError::internal("the page did not take the request"));
        }
        let until = Instant::now() + ANSWER;
        let read = format!("(() => {{ const all = window.kickflex, answer = all[{id}] ?? null; if (answer) delete all[{id}]; return answer; }})()");
        while Instant::now() < until {
            tokio::time::sleep(POLL).await;
            let Some(answer) = eval(&window, read.clone()).await else { break };
            if let Ok(Some((status, body))) = serde_json::from_str::<Option<(u16, String)>>(&answer) {
                self.touch();
                return if status == 0 { Err(ApiError::network("no answer from Kick")) } else { Ok((status, body)) };
            }
        }
        Err(ApiError::network("no answer from Kick"))
    }
}

fn request_script(id: u64, method: &str, url: &str, bearer: Option<&str>) -> String {
    let mut headers = json!({ "accept": "application/json" });
    if let Some(token) = bearer {
        headers["authorization"] = format!("Bearer {token}").into();
        headers["x-app-platform"] = "web".into();
    }
    let options = json!({ "method": method, "headers": headers, "credentials": "include" });
    format!(
        r#"(() => {{
  if (location.origin !== "https://kick.com") return false;
  const all = (window.kickflex ??= {{}});
  fetch({url}, {{ ...{options}, signal: AbortSignal.timeout({timeout}) }})
    .then(async (r) => {{ all[{id}] = [r.status, await r.text()]; }})
    .catch(() => {{ all[{id}] = [0, ""]; }});
  return true;
}})()"#,
        url = json!(url),
        timeout = ANSWER.as_millis(),
    )
}

/// What the script returned, as JSON; `None` when the page is gone or stuck.
pub(crate) async fn eval(window: &WebviewWindow, script: String) -> Option<String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    let tx = Mutex::new(Some(tx));
    window
        .eval_with_callback(script, move |answer| {
            if let Some(tx) = tx.lock().unwrap_or_else(PoisonError::into_inner).take() {
                let _ = tx.send(answer);
            }
        })
        .ok()?;
    tokio::time::timeout(Duration::from_secs(5), rx).await.ok()?.ok()
}
