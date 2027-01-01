//! What is being watched, on the viewer's Discord profile. Only when they ask for it, and only over
//! the pipe of the Discord app on this computer: no account, token or server is involved.
use std::fs::{File, OpenOptions};
use std::io::{self, Read, Write};
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender, channel};
use std::thread;
use std::time::{Duration, Instant};

use anyhow::{Result, bail, ensure};
use serde::Deserialize;
use serde_json::{Value, json};

/// KickFlex's application at Discord. Public; it only gives the activity its name.
const APP_ID: &str = match option_env!("KICKFLEX_DISCORD_APP") {
    Some(id) => id,
    None => "",
};
const ANSWER: Duration = Duration::from_secs(2);
/// Discord may be opened later; it is looked for this often while there is something to show.
const RETRY: Duration = Duration::from_secs(20);

#[derive(Clone, Debug, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Watching {
    channel: String,
    slug: String,
    title: String,
    category: Option<String>,
    picture: Option<String>,
    /// When the broadcast started (ms), for the running time.
    since: Option<u64>,
    button: String,
}

/// Discord takes 2 to 128 characters.
fn text(s: &str) -> String {
    let s: String = s.trim().chars().filter(|c| !c.is_control()).take(128).collect();
    if s.chars().count() < 2 { format!("{s}\u{2800}\u{2800}") } else { s }
}

impl Watching {
    fn activity(&self) -> Value {
        let state = match &self.category {
            Some(category) => format!("{} · {category}", self.channel),
            None => self.channel.clone(),
        };
        let mut activity = json!({
            "type": 3,
            "details": text(if self.title.trim().is_empty() { &self.channel } else { &self.title }),
            "state": text(&state),
        });
        if let Some(since) = self.since {
            activity["timestamps"] = json!({ "start": since / 1000 });
        }
        if let Some(picture) = self.picture.as_ref().filter(|p| p.starts_with("https://") && p.len() <= 256) {
            activity["assets"] = json!({ "large_image": picture, "large_text": text(&self.channel) });
        }
        if !self.slug.is_empty() && self.slug.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-') {
            activity["buttons"] = json!([{ "label": text(&self.button), "url": format!("https://kick.com/{}", self.slug) }]);
        }
        activity
    }
}

fn send(pipe: &mut impl Write, op: u32, body: &[u8]) -> Result<()> {
    let mut frame = Vec::with_capacity(body.len() + 8);
    frame.extend_from_slice(&op.to_le_bytes());
    frame.extend_from_slice(&u32::try_from(body.len())?.to_le_bytes());
    frame.extend_from_slice(body);
    pipe.write_all(&frame)?;
    Ok(())
}

/// Takes one whole frame off the front of `input`, if there is one.
fn frame(input: &mut Vec<u8>) -> Result<Option<(u32, Vec<u8>)>> {
    if input.len() < 8 {
        return Ok(None);
    }
    let op = u32::from_le_bytes(input[..4].try_into()?);
    let len = u32::from_le_bytes(input[4..8].try_into()?) as usize;
    ensure!(len <= 256 * 1024, "Discord's answer is too large");
    if input.len() < len + 8 {
        return Ok(None);
    }
    let body = input[8..8 + len].to_vec();
    input.drain(..len + 8);
    Ok(Some((op, body)))
}

/// Reading a pipe waits for the other side, so it is asked first whether anything is there.
fn read_ready(pipe: &mut File, input: &mut Vec<u8>) -> Result<bool> {
    use std::os::windows::io::AsRawHandle;
    use windows::Win32::{Foundation::HANDLE, System::Pipes::PeekNamedPipe};
    let mut ready = 0;
    // SAFETY: the file owns the handle, and the call writes one u32 to `ready`.
    unsafe { PeekNamedPipe(HANDLE(pipe.as_raw_handle()), None, 0, None, Some(&mut ready), None)? };
    if ready == 0 {
        return Ok(false);
    }
    let mut chunk = vec![0; ready.min(8192) as usize];
    let n = pipe.read(&mut chunk)?;
    ensure!(n > 0, "Discord closed the pipe");
    input.extend_from_slice(&chunk[..n]);
    Ok(true)
}

struct Session {
    pipe: File,
    input: Vec<u8>,
    nonce: u64,
}

impl Session {
    fn open() -> Result<Self> {
        let pipe = (0..10)
            .find_map(|i| OpenOptions::new().read(true).write(true).open(format!(r"\\.\pipe\discord-ipc-{i}")).ok())
            .ok_or_else(|| io::Error::from(io::ErrorKind::NotFound))?;
        let mut session = Self { pipe, input: Vec::new(), nonce: 0 };
        send(&mut session.pipe, 0, &serde_json::to_vec(&json!({ "v": 1, "client_id": APP_ID }))?)?;
        session.wait_for(|v| v["evt"] == "READY")?;
        Ok(session)
    }

    fn show(&mut self, watching: Option<&Watching>) -> Result<()> {
        self.nonce += 1;
        let nonce = self.nonce.to_string();
        let body = json!({
            "cmd": "SET_ACTIVITY", "nonce": nonce,
            "args": { "pid": std::process::id(), "activity": watching.map(Watching::activity) },
        });
        send(&mut self.pipe, 1, &serde_json::to_vec(&body)?)?;
        self.wait_for(|v| v["nonce"] == nonce)
    }

    fn wait_for(&mut self, wanted: impl Fn(&Value) -> bool) -> Result<()> {
        let start = Instant::now();
        while start.elapsed() < ANSWER {
            if self.pump(&wanted)? {
                return Ok(());
            }
            thread::sleep(Duration::from_millis(20));
        }
        bail!("Discord did not answer")
    }

    fn pump(&mut self, wanted: impl Fn(&Value) -> bool) -> Result<bool> {
        let mut found = false;
        while read_ready(&mut self.pipe, &mut self.input)? {}
        while let Some((op, body)) = frame(&mut self.input)? {
            match op {
                1 => {
                    let v: Value = serde_json::from_slice(&body)?;
                    if v["evt"] == "ERROR" {
                        bail!("Discord refused: {}", v["data"]["message"].as_str().unwrap_or("no reason"));
                    }
                    found |= wanted(&v);
                }
                2 => bail!("Discord closed the connection"),
                3 => send(&mut self.pipe, 4, &body)?,
                _ => {}
            }
        }
        Ok(found)
    }
}

fn run(inbox: &Receiver<Option<Watching>>) {
    let mut wanted: Option<Watching> = None;
    let mut session: Option<Session> = None;
    let mut shown: Option<Watching> = None;
    loop {
        // With nothing to show there is nothing to look after either: it sleeps until asked.
        let next = if wanted.is_some() { inbox.recv_timeout(RETRY) } else { inbox.recv().map_err(|_| RecvTimeoutError::Disconnected) };
        match next {
            Ok(w) => wanted = inbox.try_iter().last().unwrap_or(w),
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => return,
        }
        if let Some(s) = &mut session
            && s.pump(|_| false).is_err()
        {
            session = None;
            shown = None;
        }
        if wanted.is_none() {
            if let Some(mut s) = session.take() {
                let _ = s.show(None);
            }
            shown = None;
            continue;
        }
        if session.is_none() {
            session = Session::open().ok();
        }
        if let Some(s) = &mut session
            && shown != wanted
        {
            match s.show(wanted.as_ref()) {
                Ok(()) => shown.clone_from(&wanted),
                Err(e) => {
                    log::warn!("Discord: {e}");
                    session = None;
                    shown = None;
                }
            }
        }
    }
}

pub struct Discord(std::sync::OnceLock<Sender<Option<Watching>>>);

pub fn start() -> Discord {
    Discord(std::sync::OnceLock::new())
}

/// Whether this build can show anything on Discord.
#[tauri::command]
pub fn discord_ready() -> bool {
    !APP_ID.is_empty()
}

#[tauri::command]
pub fn discord_show(discord: tauri::State<'_, Discord>, watching: Option<Watching>) {
    if APP_ID.is_empty() || (watching.is_none() && discord.0.get().is_none()) {
        return;
    }
    let outbox = discord.0.get_or_init(|| {
        let (outbox, inbox) = channel();
        thread::spawn(move || run(&inbox));
        outbox
    });
    let _ = outbox.send(watching);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn watching() -> Watching {
        Watching {
            channel: "Ayberk".into(), slug: "ayberk".into(), title: "Gece\nyayını".into(), category: Some("VALORANT".into()),
            picture: Some("https://files.kick.com/a.webp".into()), since: Some(1_700_000_000_999), button: "Watch on Kick".into(),
        }
    }

    #[test]
    fn describes_the_stream() {
        let a = watching().activity();
        assert_eq!((a["type"].as_u64(), a["details"].as_str(), a["state"].as_str()), (Some(3), Some("Geceyayını"), Some("Ayberk · VALORANT")));
        assert_eq!(a["timestamps"]["start"], 1_700_000_000);
        assert_eq!(a["buttons"][0]["url"], "https://kick.com/ayberk");
    }

    #[test]
    fn leaves_out_what_discord_refuses() {
        let a = Watching { title: "a".into(), slug: "a/../b".into(), picture: Some("http://x".into()), since: None, category: None, ..watching() }.activity();
        assert!(a["details"].as_str().unwrap().chars().count() >= 2);
        assert!(a["buttons"].is_null() && a["assets"].is_null() && a["timestamps"].is_null());
    }

    #[test]
    fn reads_split_frames() {
        let mut bytes = Vec::new();
        send(&mut bytes, 1, b"{}").unwrap();
        let mut input = bytes[..5].to_vec();
        assert!(frame(&mut input).unwrap().is_none());
        input.extend_from_slice(&bytes[5..]);
        assert_eq!(frame(&mut input).unwrap(), Some((1, b"{}".to_vec())));
        assert!(input.is_empty());
    }
}
