//! Channel moderation through the same resources as Kick's own chat: bans, messages and chat modes.

use std::collections::{HashMap, VecDeque};
use std::sync::PoisonError;

use reqwest::{Method, RequestBuilder};
use serde_json::{Value, json};

use crate::channel::{check_segment, map_chat_settings};
use crate::client::Kick;
use crate::error::{ApiError, ErrorKind, Result};
use crate::http::{Http, KICK, WEB};
use crate::parse::{at, parse_time};
use crate::types::ChatModes;

#[derive(Clone, Copy)]
enum Action<'a> {
    Timeout(i64, &'a str),
    Ban(&'a str),
    Unban,
}

impl<'a> Action<'a> {
    fn parse(action: &str, minutes: Option<i64>, reason: Option<&'a str>) -> Result<Self> {
        let reason = reason.unwrap_or_default().trim();
        if reason.chars().count() > 255 || reason.contains(char::is_control) {
            return Err(ApiError::invalid("invalid moderation reason"));
        }
        match (action, minutes) {
            ("timeout", Some(n @ 1..=10_080)) => Ok(Self::Timeout(n, reason)),
            ("ban", None) => Ok(Self::Ban(reason)),
            ("unban", None) if reason.is_empty() => Ok(Self::Unban),
            _ => Err(ApiError::invalid("invalid moderation action or duration")),
        }
    }

    fn request(self, slug: &str, username: &str) -> Result<RequestBuilder> {
        let url = format!("{KICK}/api/v2/channels/{slug}/bans");
        let body = match self {
            Self::Timeout(duration, reason) => json!({
                "banned_username": username, "permanent": false, "duration": duration, "reason": reason
            }),
            Self::Ban(reason) => json!({"banned_username": username, "permanent": true, "reason": reason}),
            Self::Unban => return Http::single_attempt(Method::DELETE, &format!("{url}/{username}")),
        };
        Ok(Http::single_attempt(Method::POST, &url)?.json(&body))
    }

    fn confirm(self, ban: &Value) -> Result<()> {
        let confirmed = match self {
            Self::Unban => true,
            Self::Ban(_) => ban["permanent"] == true,
            Self::Timeout(minutes, _) => {
                let start = ban["created_at"].as_str().and_then(parse_time);
                let end = ban["expires_at"].as_str().and_then(parse_time);
                ban["permanent"] == false && start.zip(end).is_some_and(|(start, end)| {
                    // The two timestamps can be rounded independently to whole seconds.
                    ((end - start).num_seconds() - minutes * 60).abs() <= 1
                })
            }
        };
        if !confirmed {
            return Err(ApiError::internal("Kick did not confirm the requested moderation change"));
        }
        Ok(())
    }
}

fn check_reply(answer: &Value) -> Result<()> {
    if answer.get("success").is_some_and(|v| v != true)
        || !matches!(at(answer, "/status/error"), Value::Null | Value::Bool(false))
        || !matches!(at(answer, "/error"), Value::Null | Value::Bool(false))
        || !at(answer, "/errors").is_null()
    {
        return Err(ApiError::new(ErrorKind::Blocked, "Kick refused the moderation action"));
    }
    Ok(())
}

/// One chat mode, or turning it off with `None`.
#[derive(Clone, Copy)]
enum Mode {
    /// Seconds between messages.
    Slow(Option<u64>),
    /// Minutes a viewer must have followed; 0 is any follower.
    Followers(Option<u64>),
    Subscribers(bool),
    Emotes(bool),
}

impl Mode {
    fn parse(mode: &str, on: bool, value: Option<u64>) -> Result<Self> {
        match (mode, on, value) {
            ("slow", true, Some(n @ 1..=120)) => Ok(Self::Slow(Some(n))),
            ("slow", false, None) => Ok(Self::Slow(None)),
            ("followers", true, Some(n @ 0..=10_080)) => Ok(Self::Followers(Some(n))),
            ("followers", false, None) => Ok(Self::Followers(None)),
            ("subscribers", _, None) => Ok(Self::Subscribers(on)),
            ("emotes", _, None) => Ok(Self::Emotes(on)),
            _ => Err(ApiError::invalid("invalid chat mode or duration")),
        }
    }

    fn body(self) -> Value {
        match self {
            Self::Slow(Some(n)) => json!({"slow_mode": {"enabled": true, "duration_seconds": n}}),
            Self::Slow(None) => json!({"slow_mode": {"enabled": false}}),
            // Kick's own page writes "any follower" as one second.
            Self::Followers(n) => json!({"followers_only_mode": {
                "enabled": n.is_some(), "duration_seconds": n.map_or(1, |n| (n * 60).max(1))
            }}),
            Self::Subscribers(on) => json!({"subscribers_only_mode": {"enabled": on}}),
            Self::Emotes(on) => json!({"emotes_only_mode": {"enabled": on}}),
        }
    }

    fn matches(self, now: &ChatModes) -> bool {
        match self {
            Self::Slow(n) => now.slow == n,
            Self::Followers(n) => now.followers_only == n,
            Self::Subscribers(on) => now.subscribers_only == on,
            Self::Emotes(on) => now.emotes_only == on,
        }
    }
}

const SETTINGS: [&str; 4] = ["slow_mode", "followers_only_mode", "subscribers_only_mode", "emotes_only_mode"];

/// `None` unless every mode is spelled out, so a partial answer never reads as "off".
fn full_settings(data: &Value) -> Option<ChatModes> {
    SETTINGS.iter().all(|k| data[k]["enabled"].is_boolean()).then(|| map_chat_settings(data))
}

// Kick requires the original message including identity, badges and reply metadata.
// Keep the wire form in memory, never accept replacement content from the webview.
pub(crate) type PinSources = HashMap<u64, VecDeque<(String, String)>>;

impl Kick {
    pub(crate) fn remember_pin_source(&self, channel_id: u64, id: &str, raw: String, staff: bool) {
        let mut sources = self.pin_sources.lock().unwrap_or_else(PoisonError::into_inner);
        let messages = sources.entry(channel_id).or_default();
        // Until standing arrives, retain the visible chat. Staff can also pin from the longer log.
        let limit = if staff || messages.len() > 250 { 8500 } else { 250 };
        if messages.len() >= limit {
            messages.pop_front();
        }
        messages.push_back((id.to_owned(), raw));
    }

    pub fn forget_pin_sources(&self, channel_id: u64) {
        self.pin_sources.lock().unwrap_or_else(PoisonError::into_inner).remove(&channel_id);
    }

    fn pin_request(&self, channel_id: u64, slug: &str, message_id: &str, minutes: Option<u32>) -> Result<RequestBuilder> {
        let slug = check_segment("slug", slug)?;
        let id = check_segment("message id", message_id)?;
        let url = format!("{KICK}/api/v2/channels/{slug}/pinned-message");
        let Some(duration) = minutes else { return Http::single_attempt(Method::DELETE, &url) };
        if !(1..=10_080).contains(&duration) {
            return Err(ApiError::invalid("invalid pin duration"));
        }
        let raw = self.pin_sources.lock().unwrap_or_else(PoisonError::into_inner)
            .get(&channel_id).and_then(|rows| rows.iter().rev().find(|(key, _)| key == id))
            .map(|(_, raw)| raw.clone()).ok_or_else(|| ApiError::not_found("message no longer available"))?;
        let message: Value = serde_json::from_str(&raw)?;
        if message["id"] != id {
            return Err(ApiError::invalid("wrong pin source"));
        }
        Ok(Http::single_attempt(Method::POST, &url)?.json(&json!({ "message": message, "duration": duration })))
    }

    pub async fn chat_pin(&self, channel_id: u64, slug: &str, message_id: &str, minutes: Option<u32>) -> Result<()> {
        let token = self.require_session()?;
        let request = self.pin_request(channel_id, slug, message_id, minutes)?;
        check_reply(&self.http.run_request(request, Some(&token)).await?)
    }

    /// Deletes one chat message. Kick decides whether the session may.
    pub async fn chat_delete(&self, channel_id: u64, message_id: &str) -> Result<()> {
        let id = check_segment("message id", message_id)?;
        let token = self.require_session()?;
        let url = format!("{WEB}/api/v1/channels/{channel_id}/chat/messages/{id}");
        check_reply(&self.http.run_request(Http::single_attempt(Method::DELETE, &url)?, Some(&token)).await?)
    }

    /// Empties the chat for everyone, as `/clear` does on kick.com.
    pub async fn chat_clear(&self, slug: &str) -> Result<()> {
        let slug = check_segment("slug", slug)?;
        let token = self.require_session()?;
        let url = format!("{KICK}/api/v2/channels/{slug}/chat-commands");
        let request = Http::single_attempt(Method::POST, &url)?.json(&json!({"command": "clear"}));
        check_reply(&self.http.run_request(request, Some(&token)).await?)
    }

    /// Switches one chat mode and returns the modes Kick then reports.
    pub async fn chat_mode(&self, channel_id: u64, mode: &str, on: bool, value: Option<u64>) -> Result<ChatModes> {
        let mode = Mode::parse(mode, on, value)?;
        let token = self.require_session()?;
        let url = format!("{WEB}/api/v1/channels/{channel_id}/chat/settings");
        let request = Http::single_attempt(Method::PATCH, &url)?.json(&mode.body());
        let answer = self.http.run_request(request, Some(&token)).await?;
        check_reply(&answer)?;
        let now = match full_settings(at(&answer, "/data")) {
            Some(now) => now,
            None => full_settings(at(&self.http.get(&url, &[], Some(&token)).await?, "/data"))
                .ok_or_else(|| ApiError::internal("chat settings missing"))?,
        };
        if !mode.matches(&now) {
            return Err(ApiError::internal("Kick did not confirm the chat mode"));
        }
        Ok(now)
    }

    /// One write, like kick.com's own buttons: Kick checks the role and the target. It is never
    /// replayed, and an answer that contradicts the request is an error.
    pub async fn moderate(&self, slug: &str, username: &str, action: &str, minutes: Option<i64>, reason: Option<&str>) -> Result<()> {
        let slug = check_segment("slug", slug)?;
        let username = check_segment("username", username)?;
        let action = Action::parse(action, minutes, reason)?;
        let token = self.require_session()?;
        let answer = self.http.run_request(action.request(slug, username)?, Some(&token)).await?;
        check_reply(&answer)?;
        if !matches!(action, Action::Unban) && answer.pointer("/data/permanent").is_some() {
            return action.confirm(&answer["data"]);
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn pins_use_original_channel_message_and_unpin_has_no_body() {
        let kick = Kick::new().unwrap();
        let raw = json!({"id":"m-1","content":"[emote:1:cat]","sender":{"identity":{"badges":[{"type":"moderator"}]}}});
        kick.remember_pin_source(7, "m-1", raw.to_string(), true);
        let pin = |channel, minutes| kick.pin_request(channel, "live", "m-1", minutes);
        let post = pin(7, Some(5)).unwrap().build().unwrap();
        assert_eq!(post.method(), Method::POST);
        assert_eq!(post.url().as_str(), "https://kick.com/api/v2/channels/live/pinned-message");
        let body: Value = serde_json::from_slice(post.body().unwrap().as_bytes().unwrap()).unwrap();
        assert_eq!(body, json!({"message":raw,"duration":5}));
        let delete = pin(7, None).unwrap().build().unwrap();
        assert_eq!(delete.method(), Method::DELETE);
        assert_eq!(delete.url(), post.url());
        assert!(delete.body().is_none());
        assert!(pin(8, Some(5)).is_err());
        assert!(pin(7, Some(0)).is_err());
        assert!(pin(7, Some(10_081)).is_err());
        assert!(kick.pin_request(7, "../other", "m-1", None).is_err());
        assert_eq!(kick.chat_pin(7, "live", "m-1", Some(5)).await.unwrap_err().kind, ErrorKind::Unauthorized);
        kick.forget_pin_sources(7);
        assert!(pin(7, Some(5)).is_err());
    }

    #[test]
    fn timeout_and_ban_have_distinct_bodies_and_unban_uses_the_username() {
        let url = "https://kick.com/api/v2/channels/live/bans";
        for (action, expected) in [
            (Action::parse("timeout", Some(10_080), Some("  spam  ")).unwrap(),
                json!({"banned_username":"Ada_1", "permanent":false, "duration":10080, "reason":"spam"})),
            (Action::parse("ban", None, None).unwrap(),
                json!({"banned_username":"Ada_1", "permanent":true, "reason":""})),
        ] {
            let request = action.request("live", "Ada_1").unwrap().build().unwrap();
            assert_eq!(request.method(), Method::POST);
            assert_eq!(request.url().as_str(), url);
            let bytes = request.body().unwrap().as_bytes().unwrap();
            assert_eq!(serde_json::from_slice::<Value>(bytes).unwrap(), expected);
        }
        let lift = Action::Unban.request("live", "Ada_1").unwrap().build().unwrap();
        assert_eq!(lift.method(), Method::DELETE);
        assert_eq!(lift.url().as_str(), format!("{url}/Ada_1"));
        assert!(lift.body().is_none());
    }

    #[tokio::test]
    async fn rejects_bad_arguments_before_session_lookup_and_requires_sign_in() {
        let kick = Kick::new().unwrap();
        for (name, action, minutes, reason) in [
            ("../me", "ban", None, None),
            ("Ada", "other", None, None),
            ("Ada", "timeout", None, None),
            ("Ada", "timeout", Some(0), None),
            ("Ada", "timeout", Some(10_081), None),
            ("Ada", "ban", Some(1), None),
            ("Ada", "unban", None, Some("wrong")),
            ("Ada", "ban", None, Some("a\nb")),
        ] {
            let err = kick.moderate("live", name, action, minutes, reason).await.unwrap_err();
            assert_eq!(err.kind, ErrorKind::Invalid);
        }
        assert!(Action::parse("ban", None, Some(&"ş".repeat(256))).is_err());
        let err = kick.moderate("live", "Ada", "timeout", Some(1), None).await.unwrap_err();
        assert_eq!(err.kind, ErrorKind::Unauthorized);
    }

    #[test]
    fn chat_modes_send_one_setting_and_need_a_full_answer() {
        for (mode, on, value, body) in [
            ("slow", true, Some(10), json!({"slow_mode":{"enabled":true,"duration_seconds":10}})),
            ("slow", false, None, json!({"slow_mode":{"enabled":false}})),
            ("followers", true, Some(0), json!({"followers_only_mode":{"enabled":true,"duration_seconds":1}})),
            ("followers", true, Some(10), json!({"followers_only_mode":{"enabled":true,"duration_seconds":600}})),
            ("subscribers", true, None, json!({"subscribers_only_mode":{"enabled":true}})),
            ("emotes", false, None, json!({"emotes_only_mode":{"enabled":false}})),
        ] {
            assert_eq!(Mode::parse(mode, on, value).unwrap().body(), body);
        }
        for (mode, on, value) in [("slow", true, None), ("slow", true, Some(0)), ("slow", true, Some(121)),
            ("followers", true, Some(10_081)), ("emotes", true, Some(1)), ("other", true, None)] {
            assert!(Mode::parse(mode, on, value).is_err());
        }
        assert!(full_settings(&json!({"slow_mode":{"enabled":true,"duration_seconds":10}})).is_none());
        let now = full_settings(&json!({"slow_mode":{"enabled":false}, "subscribers_only_mode":{"enabled":false},
            "emotes_only_mode":{"enabled":false}, "followers_only_mode":{"enabled":true,"duration_seconds":1}})).unwrap();
        assert!(Mode::Followers(Some(0)).matches(&now));
        assert!(Mode::Slow(None).matches(&now));
        assert!(!Mode::Emotes(true).matches(&now));
    }

    #[tokio::test]
    async fn chat_delete_rejects_a_path_and_requires_sign_in() {
        let kick = Kick::new().unwrap();
        assert_eq!(kick.chat_delete(1, "../2").await.unwrap_err().kind, ErrorKind::Invalid);
        assert_eq!(kick.chat_delete(1, "ab-1").await.unwrap_err().kind, ErrorKind::Unauthorized);
    }

    #[test]
    fn rejects_refusals_wrong_durations_and_ambiguous_results() {
        for answer in [json!({"success":false}), json!({"status":{"error":true}}), json!({"error":"denied"})] {
            assert!(check_reply(&answer).is_err());
        }
        let timeout = json!({"permanent":false, "created_at":"2026-12-18T23:59:00Z", "expires_at":"2026-12-19T00:04:00Z"});
        assert!(Action::Timeout(5, "").confirm(&timeout).is_ok());
        assert!(Action::Timeout(1, "").confirm(&timeout).is_err());
        assert!(Action::Ban("").confirm(&timeout).is_err());
        assert!(Action::Ban("").confirm(&Value::Null).is_err());
    }
}
