// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // A web link that belongs to another browser: no window, no app.
    if !rustykick_lib::pass_on() {
        rustykick_lib::run()
    }
}
