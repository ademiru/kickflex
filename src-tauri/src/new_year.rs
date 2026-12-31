use chrono::{Datelike, Local, NaiveDateTime, Timelike};
use std::time::Duration;
use tauri::{AppHandle, WebviewUrl, WebviewWindowBuilder};

fn crossed_midnight(previous: NaiveDateTime, now: NaiveDateTime) -> bool {
    previous.year() + 1 == now.year()
        && (previous.month(), previous.day()) == (12, 31)
        && now.ordinal() == 1
        && now.num_seconds_from_midnight() < 60
}

// WebView2 throttles timers when minimized. Follow the local wall clock even after sleep.
pub fn start(app: &AppHandle) {
    let app = app.clone();
    let mut previous = Local::now().naive_local();
    tauri::async_runtime::spawn(async move {
        let mut celebrated = previous.year();
        loop {
            let wait = if (previous.month(), previous.day()) == (12, 31) {
                (86_400_000
                    - previous.time().num_seconds_from_midnight() as u64 * 1000
                    - previous.and_utc().timestamp_subsec_millis() as u64)
                    .min(30_000)
            } else {
                30_000
            };
            tokio::time::sleep(Duration::from_millis(wait)).await;
            let now = Local::now().naive_local();
            if now.year() > celebrated && crossed_midnight(previous, now) {
                celebrated = now.year();
                if let Err(e) = show(&app).await {
                    log::warn!("New Year greeting: {e}");
                }
            }
            previous = now;
        }
    });
}

async fn show(app: &AppHandle) -> tauri::Result<()> {
    let Some(monitor) = app.primary_monitor()? else {
        return Ok(());
    };
    let area = monitor.work_area();
    // An owned window would be hidden along with its minimized parent.
    let window =
        WebviewWindowBuilder::new(app, "new-year", WebviewUrl::App("midnight.html".into()))
            .title("KickFlex")
            .visible(false)
            .focused(false)
            .focusable(false)
            .transparent(true)
            .decorations(false)
            .shadow(false)
            .resizable(false)
            .skip_taskbar(true)
            .always_on_top(true)
            .build()?;
    let result = (|| {
        window.set_ignore_cursor_events(true)?;
        window.set_position(area.position)?;
        window.set_size(area.size)?;
        window.show()
    })();
    if result.is_ok() {
        tokio::time::sleep(Duration::from_secs(10)).await;
    }
    let _ = window.destroy();
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_first_minute_after_rollover() {
        let at = |s: &str| s.parse::<NaiveDateTime>().unwrap();
        let before = at("2026-12-31T23:59:59");
        let midnight = at("2027-01-01T00:00:00");
        assert!(crossed_midnight(before, midnight));
        assert!(crossed_midnight(before, at("2027-01-01T00:00:59")));
        assert!(!crossed_midnight(midnight, midnight));
        assert!(!crossed_midnight(before, at("2027-01-01T00:01:00")));
        assert!(!crossed_midnight(before, before));
        assert!(crossed_midnight(
            at("2028-12-31T23:59:59"),
            at("2029-01-01T00:00:00")
        ));
    }
}
