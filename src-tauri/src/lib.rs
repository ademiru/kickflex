mod auth;
mod browser;
mod commands;
mod discord;
mod desktop;
mod grabs;
mod links;
mod media;
mod network;
mod relay;
mod updates;

use std::sync::{Arc, Mutex};
use std::time::Duration;

use kick_core::types::Me;
use kick_core::{ApiError, Kick, Presence, Realtime};
use tauri::webview::PageLoadEvent;
use tauri::{Emitter, Manager};

pub use browser::pass_on;

/// Shared by every command.
pub struct AppState {
    pub kick: Arc<Kick>,
    pub realtime: Realtime,
    /// Reports watch time to Kick while the player plays a live stream.
    pub presence: Presence,
    pub media: media::Downloads,
    pub grabs: grabs::Grabs,
    /// Serialize changes to the native credential and its in-memory copy.
    pub session_lock: tokio::sync::Mutex<()>,
    pub login_epoch: std::sync::atomic::AtomicU64,
    /// Pending `auth_login` calls, resolved together when the sign-in window finishes.
    pub login_waiters: Mutex<Vec<tokio::sync::oneshot::Sender<Result<Me, ApiError>>>>,
}

fn main_only(
    dispatch: impl Fn(tauri::ipc::Invoke<tauri::Wry>) -> bool,
) -> impl Fn(tauri::ipc::Invoke<tauri::Wry>) -> bool {
    move |invoke| {
        if invoke.message.webview_ref().label() != "main" {
            invoke.resolver.reject("untrusted window");
            return true;
        }
        dispatch(invoke)
    }
}

/// The window starts hidden; the frontend shows it after its first render. This is the fallback.
const SHOW_FALLBACK: Duration = Duration::from_secs(3);

/// Minimized for a while: WebView2 hands back the memory it only keeps to be quick. Sound goes on.
#[tauri::command]
fn memory_saver(window: tauri::WebviewWindow, on: bool) -> Result<(), String> {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL, ICoreWebView2_19,
    };
    use windows::core::Interface;
    window
        .with_webview(move |view| {
            let level = if on { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW } else { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL };
            // SAFETY: runs on the thread that owns the webview; an older runtime only lacks the interface.
            let set = unsafe {
                view.controller()
                    .CoreWebView2()
                    .and_then(|core| core.cast::<ICoreWebView2_19>())
                    .and_then(|core| core.SetMemoryUsageTargetLevel(level))
            };
            if let Err(e) = set {
                log::debug!("memory level: {e}");
            }
        })
        .map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();
    // A development build runs beside the installed app and leaves its links alone.
    if !cfg!(debug_assertions) {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, _| links::from_second_start(app, args)));
    }
    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(log::LevelFilter::Info)
                // `targets` replaces the plugin's own pair; adding to them wrote every line twice.
                .targets([
                    tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::Stdout),
                    tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::LogDir { file_name: None }),
                ])
                .build(),
        )
        .setup(|app| {
            network::start(app.handle());
            let kick = Arc::new(Kick::new()?);
            kick.set_relay(relay::start(app.handle()));
            let handle = app.handle().clone();
            let (realtime, task) = Realtime::new(
                kick.clone(),
                Arc::new(move |event| {
                    if let Err(err) = handle.emit_to("main", event.name(), event.payload()) {
                        log::warn!("{} not delivered: {err}", event.name());
                    }
                }),
            );
            tauri::async_runtime::spawn(task);
            let handle = app.handle().clone();
            let (presence, task) = Presence::new(kick.clone(), move |status| {
                let _ = handle.emit_to("main", "presence", status);
            });
            tauri::async_runtime::spawn(task);
            let state = AppState {
                kick,
                realtime,
                presence,
                media: media::Downloads::default(),
                grabs: grabs::Grabs::default(),
                session_lock: tokio::sync::Mutex::new(()),
                login_epoch: std::sync::atomic::AtomicU64::new(0),
                login_waiters: Mutex::new(Vec::new()),
            };
            auth::restore(&state, &app.config().identifier);
            app.manage(state);
            app.manage(updates::Updates::default());
            app.manage(discord::start());
            app.manage(links::from_start());
            // The voice model of 0.3.2–0.3.7; voice typing is Windows' own now.
            if let Ok(dir) = app.path().app_cache_dir() {
                let _ = std::fs::remove_dir_all(dir.join("dictation"));
            }
            if let Err(e) = browser::start() {
                log::warn!("web links are not registered: {e}");
            }
            if !cfg!(debug_assertions) {
                if let Err(e) = links::register() {
                    log::warn!("kickflex: links are not registered: {e}");
                }
                updates::start(app.handle());
            }

            if let Some(main) = app.get_webview_window("main") {
                tauri::async_runtime::spawn(async move {
                    tokio::time::sleep(SHOW_FALLBACK).await;
                    if !main.is_visible().unwrap_or(true) {
                        log::info!("showing the window after the {SHOW_FALLBACK:?} fallback");
                        let _ = main.show();
                    }
                });
            }
            Ok(())
        })
        .on_page_load(|webview, payload| {
            // A (re)loading page has no chat views yet: drop the joins and downloads of the page that was there.
            if webview.label() == "main"
                && payload.event() == PageLoadEvent::Started
                && let Some(state) = webview.try_state::<AppState>()
            {
                state.realtime.leave_all();
                state.presence.stop();
                state.media.abort_all();
            }
        })
        .invoke_handler(main_only(tauri::generate_handler![
            commands::channel_get,
            commands::live_playback,
            commands::link_title,
            commands::channel_about,
            commands::channel_videos,
            commands::live_recording,
            commands::vod_source,
            commands::channel_clips,
            commands::clips_page,
            commands::clip_delete,
            commands::vod_set,
            commands::vod_delete,
            commands::vod_pin,
            commands::vod_pin_room,
            commands::clip_source,
            commands::clip_get,
            commands::vod_get,
            links::link_take,
            browser::web_links,
            browser::web_links_set,
            browser::web_links_browser,
            browser::web_links_choose,
            browser::open_in_browser,
            commands::livestreams,
            commands::categories_top,
            commands::search,
            commands::chat_history,
            commands::vod_chat,
            network::network_check,
            network::network_dns,
            network::network_status,
            commands::channel_emotes,
            commands::channel_user,
            commands::chat_rules,
            commands::font_families,
            commands::auth_status,
            commands::auth_login,
            commands::auth_logout,
            commands::followed_list,
            commands::follow_set,
            commands::follow_ready,
            commands::follow_confirm,
            commands::channel_plans,
            commands::subscribe_open,
            commands::watch_presence,
            commands::channel_standing,
            commands::rewards_challenges,
            commands::rewards_claim_challenge,
            commands::rewards_streak,
            commands::rewards_drops,
            commands::rewards_claim_drop,
            commands::rewards_inventory,
            commands::rewards_mark_seen,
            commands::channel_rewards,
            commands::redeem_reward,
            commands::stream_info,
            commands::stream_info_set,
            commands::profile,
            commands::profile_set,
            commands::picture_upload,
            commands::picture_set,
            commands::panel_save,
            commands::panel_delete,
            commands::panels_order,
            commands::redemptions,
            commands::redemptions_decide,
            commands::poll,
            commands::poll_start,
            commands::poll_end,
            commands::poll_vote,
            commands::prediction_bet,
            commands::prediction,
            commands::prediction_start,
            commands::prediction_settle,
            commands::raid,
            commands::rewards_managed,
            commands::reward_pause,
            commands::reward_save,
            commands::reward_delete,
            commands::points_on,
            commands::points_set,
            commands::bans,
            commands::appeals,
            commands::appeal_settle,
            commands::banned_words,
            commands::banned_word_set,
            commands::role_people,
            commands::role_set,
            commands::goals,
            commands::goal_start,
            commands::goal_end,
            commands::stream_health,
            commands::subscriber_count,
            commands::ad_status,
            commands::ad_break,
            commands::viewer_level,
            commands::channel_points,
            updates::update_ready,
            updates::update_now,
            desktop::voice_typing,
            desktop::window_clear,
            commands::chat_send,
            commands::moderate,
            commands::chat_identity,
            commands::chat_identity_set,
            commands::chat_delete,
            commands::chat_pin,
            commands::chat_clear,
            commands::chat_mode,
            commands::chat_join,
            commands::chat_leave,
            media::media_stream,
            media::media_abort,
            memory_saver,
            discord::discord_ready,
            discord::discord_show,
            grabs::grab_start,
            grabs::grab_control,
            grabs::screenshot_save,
        ]))
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            if matches!(event, tauri::RunEvent::Exit)
                && let Err(e) = updates::install(app)
            {
                log::error!("Update on exit failed: {e:#}");
            }
        });
}
