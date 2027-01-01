//! What KickFlex borrows from the Windows desktop: voice typing and the blurred ground of the Clear theme.
use std::sync::atomic::{AtomicBool, Ordering};

use tauri::WebviewWindow;
use tauri::window::{Color, Effect, EffectsBuilder};
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    INPUT, INPUT_0, INPUT_KEYBOARD, KEYBD_EVENT_FLAGS, KEYBDINPUT, KEYEVENTF_KEYUP, SendInput, VIRTUAL_KEY, VK_H, VK_LWIN,
};
use windows::Win32::UI::Shell::{DefSubclassProc, SetWindowSubclass};
use windows::Win32::UI::WindowsAndMessaging::{DefWindowProcW, GetForegroundWindow, WM_NCACTIVATE};

static CLEAR: AtomicBool = AtomicBool::new(false);

/// Opens Windows voice typing (Win+H), which writes into the focused field. Pressed again, it stops.
#[tauri::command]
pub fn voice_typing(window: WebviewWindow) -> bool {
    // Not `is_focused`: the keyboard focus belongs to the page inside the window.
    if !window.hwnd().is_ok_and(|hwnd| hwnd == unsafe { GetForegroundWindow() }) {
        return false;
    }
    let key = |vk: VIRTUAL_KEY, flags: KEYBD_EVENT_FLAGS| INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: vk, dwFlags: flags, ..Default::default() } },
    };
    let down = KEYBD_EVENT_FLAGS(0);
    let keys = [key(VK_LWIN, down), key(VK_H, down), key(VK_H, KEYEVENTF_KEYUP), key(VK_LWIN, KEYEVENTF_KEYUP)];
    unsafe { SendInput(&keys, size_of::<INPUT>() as i32) == keys.len() as u32 }
}

/// Shows the desktop, blurred by Windows, wherever the page paints nothing.
#[tauri::command]
pub fn window_clear(window: WebviewWindow, on: bool) -> tauri::Result<()> {
    if CLEAR.swap(on, Ordering::Relaxed) == on {
        return Ok(());
    }
    if on {
        let hwnd = window.hwnd()?;
        // A command that isn't async runs on the window's own thread, as subclassing requires.
        let _ = unsafe { SetWindowSubclass(hwnd, Some(stay_clear), 1, 0) };
        window.set_effects(EffectsBuilder::new().effect(Effect::Acrylic).color(Color(18, 19, 22, 150)).build())?;
        window.set_background_color(Some(Color(0, 0, 0, 0)))
    } else {
        window.set_background_color(Some(Color(0, 0, 0, 255)))?;
        window.set_effects(None)
    }
}

/// Windows drops the blur of a window that loses focus. A stream is often watched beside another window.
unsafe extern "system" fn stay_clear(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM, _: usize, _: usize) -> LRESULT {
    unsafe {
        let result = DefSubclassProc(hwnd, msg, wparam, lparam);
        if msg == WM_NCACTIVATE && wparam.0 == 0 && CLEAR.load(Ordering::Relaxed) {
            DefWindowProcW(hwnd, msg, WPARAM(1), LPARAM(-1));
        }
        result
    }
}
