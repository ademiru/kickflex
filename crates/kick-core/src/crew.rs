//! What a channel's team runs beside the chat: polls, predictions, raids, rewards, bans, banned words,
//! roles, goals and the health of the stream. The same resources as kick.com's own pages; Kick checks the role.

use chrono::{Duration, Utc};
use reqwest::Method;
use serde::Serialize;
use serde_json::{Value, json};

use crate::channel::check_segment;
use crate::client::Kick;
use crate::error::{ApiError, ErrorKind, Result};
use crate::http::{Http, KICK, WEB};
use crate::parse::{at, bool_at, iso, now_iso, parse_time, str_at, str_of, time_at, u64_at};

/// Seconds, as Kick's own forms offer them.
const POLL_SECONDS: [u64; 6] = [30, 60, 120, 180, 240, 300];
const POLL_RESULT_SECONDS: u64 = 60;
const PREDICTION_SECONDS: [u64; 4] = [60, 300, 600, 1800];
const ROLES: [&str; 3] = ["moderator", "vip", "og"];

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Poll {
    pub title: String,
    pub options: Vec<PollOption>,
    /// Seconds it was opened for.
    pub seconds: u64,
    pub ends_at: String,
    /// Kick takes the result off the chat then.
    pub gone_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct PollOption {
    pub id: u64,
    pub label: String,
    pub votes: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Prediction {
    pub id: String,
    pub title: String,
    pub state: PredictionState,
    pub outcomes: Vec<Outcome>,
    pub seconds: u64,
    pub ends_at: String,
    pub winner: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum PredictionState {
    Open,
    /// No more bets; the outcome is still to be named.
    Locked,
    Resolved,
    Cancelled,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Outcome {
    pub id: String,
    pub title: String,
    /// Channel points on it.
    pub points: u64,
    pub voters: Option<u64>,
    /// What one point brings back.
    pub rate: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ManagedReward {
    pub id: String,
    pub title: String,
    pub cost: u64,
    pub color: Option<String>,
    pub enabled: bool,
    pub paused: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct BanRow {
    pub username: String,
    pub by: Option<String>,
    pub reason: Option<String>,
    pub at: Option<String>,
    /// `null` is for good.
    pub until: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Appeal {
    pub id: String,
    pub username: String,
    pub text: Option<String>,
    pub at: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ChannelGoal {
    pub id: String,
    /// `followers`, `subscriptions` or `kicks`.
    pub kind: String,
    pub now: u64,
    pub target: u64,
    pub ends: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct StreamHealth {
    pub state: HealthState,
    pub kbps: Option<u64>,
    pub fps: Option<u64>,
    /// Like `1920x1080`.
    pub resolution: Option<String>,
    pub encoder: Option<String>,
    /// Settings outside Kick's limits: `resolution`, `bitrate`, `framerate`, `keyframe_interval`.
    pub wrong: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum HealthState {
    Offline,
    Healthy,
    Misconfigured,
    Starving,
    Error,
}

/// The list itself, or the one in `data`, or the one under `key` in either.
fn rows<'a>(v: &'a Value, key: &str) -> impl Iterator<Item = &'a Value> {
    let inner = at(v, "/data");
    [v, inner, &v[key], &inner[key]].into_iter().find_map(Value::as_array).into_iter().flatten()
}

fn secs(n: u64) -> Duration {
    Duration::seconds(n.min(31_536_000) as i64)
}

/// Kick counts a poll down in seconds left, so its clock starts when the answer is read.
pub(crate) fn map_poll(p: &Value) -> Option<Poll> {
    let options: Vec<PollOption> = at(p, "/options").as_array()?.iter().enumerate()
        .filter_map(|(i, o)| Some(PollOption { id: u64_at(o, "/id").unwrap_or(i as u64), label: str_at(o, "/label")?, votes: u64_at(o, "/votes").unwrap_or(0) }))
        .collect();
    if options.is_empty() {
        return None;
    }
    let ends = Utc::now() + secs(u64_at(p, "/remaining").unwrap_or(0));
    Some(Poll {
        title: str_at(p, "/title")?,
        options,
        seconds: u64_at(p, "/duration").unwrap_or(0),
        ends_at: iso(ends),
        gone_at: iso(ends + secs(u64_at(p, "/result_display_duration").unwrap_or(0))),
    })
}

pub(crate) fn map_prediction(p: &Value) -> Option<Prediction> {
    let state = match str_at(p, "/state")?.as_str() {
        "ACTIVE" => PredictionState::Open,
        "LOCKED" => PredictionState::Locked,
        "RESOLVED" => PredictionState::Resolved,
        "CANCELLED" => PredictionState::Cancelled,
        _ => return None,
    };
    let seconds = u64_at(p, "/duration").unwrap_or(0);
    let start = str_at(p, "/created_at").as_deref().and_then(parse_time).unwrap_or_else(Utc::now);
    Some(Prediction {
        id: str_at(p, "/id")?,
        title: str_at(p, "/title")?,
        state,
        outcomes: at(p, "/outcomes").as_array()?.iter().filter_map(|o| Some(Outcome {
            id: str_at(o, "/id")?,
            title: str_at(o, "/title")?,
            points: u64_at(o, "/total_vote_amount").unwrap_or(0),
            voters: u64_at(o, "/vote_count"),
            rate: at(o, "/return_rate").as_f64(),
        })).collect(),
        seconds,
        ends_at: iso(start + secs(seconds)),
        winner: str_at(p, "/winning_outcome_id"),
    })
}

fn map_managed(v: &Value) -> Vec<ManagedReward> {
    let mut list: Vec<ManagedReward> = rows(v, "rewards").filter_map(|r| Some(ManagedReward {
        id: str_at(r, "/id")?,
        title: str_at(r, "/title")?,
        cost: u64_at(r, "/cost")?,
        color: str_at(r, "/background_color"),
        enabled: at(r, "/is_enabled").is_null() || bool_at(r, "/is_enabled"),
        paused: bool_at(r, "/is_paused"),
    })).collect();
    list.sort_by(|a, b| b.enabled.cmp(&a.enabled).then(a.cost.cmp(&b.cost)));
    list
}

fn map_bans(v: &Value) -> Vec<BanRow> {
    let mut list: Vec<BanRow> = rows(v, "bans").filter_map(|r| Some(BanRow {
        username: str_at(r, "/banned_user/username")?,
        by: str_at(r, "/banned_by/username"),
        reason: str_at(r, "/ban/reason"),
        at: time_at(r, "/ban/banned_at"),
        until: if bool_at(r, "/ban/permanent") { None } else { time_at(r, "/ban/expires_at") },
    })).collect();
    list.sort_by(|a, b| b.at.cmp(&a.at));
    list
}

fn map_appeals(v: &Value) -> Vec<Appeal> {
    rows(v, "requests").filter_map(|r| Some(Appeal {
        id: str_at(r, "/id")?,
        username: str_at(r, "/user/username")?,
        text: ["/message", "/reason", "/content", "/text"].iter().find_map(|k| str_at(r, k)),
        at: time_at(r, "/created_at"),
    })).collect()
}

fn map_goals(v: &Value) -> Vec<ChannelGoal> {
    rows(v, "goals").filter(|g| at(g, "/status").as_str().is_none_or(|s| s == "active")).filter_map(|g| Some(ChannelGoal {
        id: str_at(g, "/id")?,
        kind: str_at(g, "/type")?,
        now: u64_at(g, "/current_value").unwrap_or(0),
        target: u64_at(g, "/target_value")?,
        ends: time_at(g, "/end_date"),
    })).collect()
}

fn map_people(v: &Value, role: &str) -> Vec<String> {
    rows(v, &format!("{role}s"))
        .filter_map(|p| str_at(p, "/username").or_else(|| str_at(p, "/user/username")).or_else(|| str_of(p)))
        .collect()
}

fn map_health(v: &Value) -> Option<StreamHealth> {
    let data = at(v, "/data");
    let state = match str_at(data, "/status")?.trim_start_matches("STREAM_STATUS_") {
        "HEALTHY" => HealthState::Healthy,
        "MISCONFIGURED" => HealthState::Misconfigured,
        "STARVING" => HealthState::Starving,
        "ERROR" => HealthState::Error,
        _ => HealthState::Offline,
    };
    let setup = at(data, "/configuration");
    let resolution = str_at(setup, "/resolution").or_else(|| {
        let r = at(setup, "/resolution");
        Some(format!("{}x{}", u64_at(r, "/width")?, u64_at(r, "/height")?))
    });
    // Kick reports bits; its pages show kilobits.
    let kbps = ["/target_bitrate", "/bitrate"].iter().find_map(|k| u64_at(setup, k)).map(|n| if n >= 100_000 { n / 1000 } else { n });
    Some(StreamHealth {
        state,
        kbps,
        fps: ["/target_fps", "/target_framerate"].iter().find_map(|k| at(setup, k).as_f64()).map(|n| n.round() as u64),
        resolution,
        encoder: str_at(setup, "/encoder"),
        wrong: ["resolution", "bitrate", "framerate", "keyframe_interval"].into_iter()
            .filter(|k| setup["field_compliance"][k]["status"] == "NON_COMPLIANT").map(str::to_owned).collect(),
    })
}

/// One line of `min` to `max` characters.
fn line(what: &str, text: &str, min: usize, max: usize) -> Result<String> {
    let text = text.trim();
    if !(min..=max).contains(&text.chars().count()) || text.contains(char::is_control) {
        return Err(ApiError::invalid(format!("invalid {what}")));
    }
    Ok(text.to_owned())
}

fn poll_body(title: &str, options: &[String], seconds: u64) -> Result<Value> {
    if !(2..=6).contains(&options.len()) || !POLL_SECONDS.contains(&seconds) {
        return Err(ApiError::invalid("a poll has 2 to 6 options and one of Kick's lengths"));
    }
    let options = options.iter().map(|o| line("poll option", o, 2, 64)).collect::<Result<Vec<_>>>()?;
    Ok(json!({ "title": line("poll title", title, 2, 64)?, "options": options, "duration": seconds, "result_display_duration": POLL_RESULT_SECONDS }))
}

fn prediction_body(title: &str, outcomes: &[String], seconds: u64) -> Result<Value> {
    if outcomes.len() != 2 || !PREDICTION_SECONDS.contains(&seconds) {
        return Err(ApiError::invalid("a prediction has 2 outcomes and one of Kick's lengths"));
    }
    let outcomes = outcomes.iter().map(|o| line("outcome", o, 1, 15)).collect::<Result<Vec<_>>>()?;
    Ok(json!({ "title": line("prediction title", title, 1, 40)?, "outcomes": outcomes, "duration": seconds }))
}

/// `to` is `locked`, `cancelled`, or `resolved` with the winning outcome.
fn settle_body(to: &str, winner: Option<&str>) -> Result<Value> {
    match (to, winner) {
        ("locked", None) => Ok(json!({ "state": "LOCKED" })),
        ("cancelled", None) => Ok(json!({ "state": "CANCELLED" })),
        ("resolved", Some(id)) => Ok(json!({ "state": "RESOLVED", "winning_outcome_id": check_segment("outcome", id)? })),
        _ => Err(ApiError::invalid("invalid prediction change")),
    }
}

/// `None` where Kick has nothing to show.
fn some<T>(answer: Result<Value>, map: impl FnOnce(&Value) -> Option<T>) -> Result<Option<T>> {
    match answer {
        Ok(v) => Ok(map(&v)),
        Err(e) if e.kind == ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e),
    }
}

impl Kick {
    async fn crew_get(&self, url: &str) -> Result<Value> {
        let token = self.require_session()?;
        self.http.get(url, &[], Some(&token)).await
    }

    /// One write, never replayed: a lost answer must not open two polls.
    pub(crate) async fn crew_write(&self, method: Method, url: &str, body: Option<Value>) -> Result<Value> {
        let token = self.require_session()?;
        let mut request = Http::single_attempt(method, url)?;
        if let Some(body) = &body {
            request = request.json(body);
        }
        self.http.run_request(request, Some(&token)).await
    }

    async fn own_channel(&self, slug: &str) -> Result<()> {
        if self.me().await?.slug.eq_ignore_ascii_case(slug.trim()) {
            return Ok(());
        }
        Err(ApiError::new(ErrorKind::Blocked, "only for your own channel"))
    }

    pub async fn poll(&self, slug: &str) -> Result<Option<Poll>> {
        some(self.crew_get(&channel_url(slug, "polls")?).await, |v| map_poll(at(v, "/data/poll")))
    }

    pub async fn poll_start(&self, slug: &str, title: &str, options: &[String], seconds: u64) -> Result<Option<Poll>> {
        let body = poll_body(title, options, seconds)?;
        let answer = self.crew_write(Method::POST, &channel_url(slug, "polls")?, Some(body)).await?;
        match map_poll(at(&answer, "/data/poll")) {
            Some(poll) => Ok(Some(poll)),
            None => self.poll(slug).await,
        }
    }

    pub async fn poll_end(&self, slug: &str) -> Result<()> {
        self.crew_write(Method::DELETE, &channel_url(slug, "polls")?, None).await.map(drop)
    }

    /// The running prediction, or the last one.
    pub async fn prediction(&self, slug: &str) -> Result<Option<Prediction>> {
        some(self.crew_get(&channel_url(slug, "predictions/latest")?).await, |v| map_prediction(at(v, "/data/prediction")))
    }

    pub async fn prediction_start(&self, slug: &str, title: &str, outcomes: &[String], seconds: u64) -> Result<Option<Prediction>> {
        let body = prediction_body(title, outcomes, seconds)?;
        let answer = self.crew_write(Method::POST, &channel_url(slug, "predictions")?, Some(body)).await?;
        match map_prediction(at(&answer, "/data/prediction")) {
            Some(prediction) => Ok(Some(prediction)),
            None => self.prediction(slug).await,
        }
    }

    /// Stops the bets, names the winner, or calls it off, which gives every point back.
    pub async fn prediction_settle(&self, slug: &str, id: &str, to: &str, winner: Option<&str>) -> Result<Option<Prediction>> {
        let url = channel_url(slug, &format!("predictions/{}", check_segment("prediction", id)?))?;
        let answer = self.crew_write(Method::PATCH, &url, Some(settle_body(to, winner)?)).await?;
        match map_prediction(at(&answer, "/data/prediction")) {
            Some(prediction) => Ok(Some(prediction)),
            None => self.prediction(slug).await,
        }
    }

    /// Sends the signed-in owner's viewers to `target`.
    pub async fn raid(&self, slug: &str, target: &str) -> Result<()> {
        let url = channel_url(slug, "chat-commands")?;
        let target = check_segment("channel", target)?;
        self.own_channel(slug).await?;
        self.crew_write(Method::POST, &url, Some(json!({ "command": "host", "parameter": target }))).await.map(drop)
    }

    /// Every reward of the channel, those switched off last.
    pub async fn rewards_managed(&self, slug: &str) -> Result<Vec<ManagedReward>> {
        Ok(map_managed(&self.crew_get(&channel_url(slug, "rewards")?).await?))
    }

    pub async fn reward_pause(&self, slug: &str, id: &str, paused: bool) -> Result<()> {
        let url = channel_url(slug, &format!("rewards/{}", check_segment("reward", id)?))?;
        self.crew_write(Method::PATCH, &url, Some(json!({ "is_paused": paused }))).await.map(drop)
    }

    /// Everyone banned or timed out now, newest first.
    pub async fn bans(&self, slug: &str) -> Result<Vec<BanRow>> {
        let now = now_iso();
        let mut list = map_bans(&self.crew_get(&channel_url(slug, "bans")?).await?);
        list.retain(|b| b.until.as_ref().is_none_or(|t| *t > now));
        Ok(list)
    }

    /// Banned viewers asking to come back.
    pub async fn appeals(&self, channel_id: u64) -> Result<Vec<Appeal>> {
        Ok(map_appeals(&self.crew_get(&format!("{WEB}/api/v1/channels/{channel_id}/unban-requests")).await?))
    }

    pub async fn appeal_settle(&self, channel_id: u64, id: &str, approve: bool) -> Result<()> {
        let url = format!("{WEB}/api/v1/channels/{channel_id}/unban-requests/{}", check_segment("request", id)?);
        self.crew_write(Method::PATCH, &url, Some(json!({ "status": if approve { "approved" } else { "rejected" } }))).await.map(drop)
    }

    pub async fn banned_words(&self, channel_id: u64) -> Result<Vec<String>> {
        let v = self.crew_get(&format!("{WEB}/api/v1/channels/{channel_id}/chat/banned-words")).await?;
        Ok(rows(&v, "words").filter_map(|w| str_at(w, "/word")).collect())
    }

    pub async fn banned_word_set(&self, channel_id: u64, word: &str, on: bool) -> Result<()> {
        let word = line("word", word, 1, 100)?;
        let url = format!("{WEB}/api/v1/channels/{channel_id}/chat/banned-words");
        // Kick removes a word by the entry it lists, not by its text.
        let body = if on {
            json!({ "additions": [{ "word": word, "permission": "PUBLIC" }], "removals": [] })
        } else {
            let listed = self.crew_get(&url).await?;
            let Some(entry) = rows(&listed, "words").find(|w| w["word"] == word.as_str()) else { return Ok(()) };
            json!({ "additions": [], "removals": [entry] })
        };
        self.crew_write(Method::PUT, &url, Some(body)).await.map(drop)
    }

    /// Who holds `role` (`moderator`, `vip` or `og`). Kick tells the owner.
    pub async fn role_people(&self, slug: &str, role: &str) -> Result<Vec<String>> {
        Ok(map_people(&self.crew_get(&role_url(slug, role)?).await?, role))
    }

    pub async fn role_set(&self, slug: &str, role: &str, username: &str, on: bool) -> Result<()> {
        let url = role_url(slug, role)?;
        let username = check_segment("username", username)?;
        if on {
            self.crew_write(Method::POST, &url, Some(json!({ "username": username }))).await.map(drop)
        } else {
            self.crew_write(Method::DELETE, &format!("{url}/{username}"), None).await.map(drop)
        }
    }

    pub async fn goals(&self, slug: &str) -> Result<Vec<ChannelGoal>> {
        Ok(some(self.crew_get(&channel_url(slug, "goals")?).await, |v| Some(map_goals(v)))?.unwrap_or_default())
    }

    /// A goal viewers see on kick.com. Without `days` it counts the channel's total; with them, only what
    /// comes in from now until that day ends.
    pub async fn goal_start(&self, slug: &str, kind: &str, target: u64, days: Option<u64>) -> Result<Vec<ChannelGoal>> {
        if !["followers", "subscriptions", "kicks"].contains(&kind) || !(1..=100_000_000).contains(&target) || days.is_some_and(|d| d > 366) {
            return Err(ApiError::invalid("invalid goal"));
        }
        let url = channel_url(slug, "goals")?;
        let emotes = self.crew_get(&channel_url(slug, "emotes/goals")?).await?;
        let emote = rows(&emotes, "emotes").find_map(|e| str_at(e, "/id")).unwrap_or_else(|| "1".into());
        let ends = days.map(|d| iso(Utc::now() + Duration::days(d as i64)));
        self.crew_write(Method::POST, &url, Some(json!({
            "type": kind, "count_from_creation": ends.is_none(), "target_value": target, "end_date": ends,
            "progress_bar_emoji_id": emote, "celebration_emoji_url": "",
        }))).await?;
        self.goals(slug).await
    }

    pub async fn goal_end(&self, slug: &str, id: &str) -> Result<()> {
        let url = channel_url(slug, &format!("goals/{}", check_segment("goal", id)?))?;
        self.crew_write(Method::DELETE, &url, None).await.map(drop)
    }

    /// How Kick receives the stream.
    pub async fn stream_health(&self, channel_id: u64) -> Result<Option<StreamHealth>> {
        some(self.crew_get(&format!("{WEB}/api/v1/channels/{channel_id}/stream/health/snapshot")).await, map_health)
    }
}

fn channel_url(slug: &str, path: &str) -> Result<String> {
    Ok(format!("{KICK}/api/v2/channels/{}/{path}", check_segment("slug", slug)?))
}

fn role_url(slug: &str, role: &str) -> Result<String> {
    if !ROLES.contains(&role) {
        return Err(ApiError::invalid("invalid role"));
    }
    Ok(format!("{KICK}/api/internal/v1/channels/{}/community/{role}s", check_segment("slug", slug)?))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn strings(list: &[&str]) -> Vec<String> {
        list.iter().map(|s| (*s).to_owned()).collect()
    }

    #[test]
    fn polls_keep_to_kicks_limits() {
        let body = poll_body(" Hangi oyun? ", &strings(&["CS2", " Valorant "]), 60).unwrap();
        assert_eq!(body, json!({"title": "Hangi oyun?", "options": ["CS2", "Valorant"], "duration": 60, "result_display_duration": 60}));
        assert!(poll_body("Ok?", &strings(&["tek"]), 60).is_err());
        assert!(poll_body("Ok?", &strings(&["a", "b"]), 60).is_err());
        assert!(poll_body("Ok?", &strings(&["aa", "bb"]), 45).is_err());
        assert!(poll_body(&"ş".repeat(65), &strings(&["aa", "bb"]), 60).is_err());
    }

    #[test]
    fn predictions_take_two_short_outcomes() {
        assert!(prediction_body("Kazanır mıyız?", &strings(&["Evet", "Hayır"]), 300).is_ok());
        assert!(prediction_body("Kazanır mıyız?", &strings(&["Evet", "Hayır", "Belki"]), 300).is_err());
        assert!(prediction_body("x", &strings(&["on altı karakter", "b"]), 300).is_err());
        assert!(prediction_body("x", &strings(&["a", "b"]), 120).is_err());
        assert_eq!(settle_body("resolved", Some("o-1")).unwrap(), json!({"state": "RESOLVED", "winning_outcome_id": "o-1"}));
        assert!(settle_body("resolved", None).is_err() && settle_body("locked", Some("o-1")).is_err() && settle_body("open", None).is_err());
    }

    #[test]
    fn a_poll_ends_when_its_seconds_run_out() {
        let poll = map_poll(&json!({"title": "Map?", "duration": 60, "remaining": 40, "result_display_duration": 15,
            "options": [{"id": 0, "label": "Dust", "votes": 3}, {"id": 1, "label": "Nuke", "votes": 1}]})).unwrap();
        assert_eq!((poll.options[0].id, poll.options[0].votes), (0, 3));
        let left = (parse_time(&poll.ends_at).unwrap() - Utc::now()).num_seconds();
        assert!((38..=40).contains(&left), "{left}");
        assert!(map_poll(&Value::Null).is_none());
    }

    #[test]
    fn predictions_read_state_points_and_winner() {
        let p = map_prediction(&json!({"id": "p", "title": "Win?", "state": "RESOLVED", "duration": 60, "created_at": "2027-01-01T10:00:00Z",
            "winning_outcome_id": "a", "outcomes": [{"id": "a", "title": "Yes", "total_vote_amount": 900, "vote_count": 4, "return_rate": 1.1}, {"id": "b", "title": "No"}]})).unwrap();
        assert_eq!((p.state, p.winner.as_deref(), p.outcomes[0].points, p.outcomes[1].voters), (PredictionState::Resolved, Some("a"), 900, None));
        assert_eq!(parse_time(&p.ends_at), parse_time("2027-01-01T10:01:00Z"));
        assert!(map_prediction(&json!({"id": "p", "title": "?", "state": "NEW", "outcomes": []})).is_none());
    }

    #[test]
    fn lists_are_found_bare_or_wrapped() {
        let ban = json!([{"banned_user": {"username": "Troll"}, "banned_by": {"username": "Mod"}, "ban": {"permanent": true, "banned_at": "2027-01-01T10:00:00Z", "expires_at": null}}]);
        assert_eq!(map_bans(&ban)[0].until, None);
        assert_eq!(map_bans(&json!({"data": ban})).len(), 1);
        for v in [json!([{"username": "Ada"}]), json!({"data": {"moderators": [{"user": {"username": "Ada"}}]}}), json!({"moderators": ["Ada"]})] {
            assert_eq!(map_people(&v, "moderator"), ["Ada"]);
        }
        assert!(map_people(&json!({"message": "OK"}), "moderator").is_empty());
        let appeals = map_appeals(&json!({"data": {"requests": [{"id": "1", "user": {"username": "Ada"}, "message": "sorry"}], "total_open": 1}}));
        assert_eq!(appeals[0].text.as_deref(), Some("sorry"));
        let goals = map_goals(&json!([{"id": "g", "type": "followers", "status": "active", "current_value": 5, "target_value": 10}, {"id": "h", "type": "kicks", "status": "expired", "target_value": 9}]));
        assert_eq!(goals.len(), 1);
    }

    #[test]
    fn health_names_what_is_out_of_bounds() {
        let h = map_health(&json!({"data": {"status": "STREAM_STATUS_MISCONFIGURED", "configuration": {"target_bitrate": 9_000_000, "target_fps": 60,
            "resolution": "1920x1080", "field_compliance": {"bitrate": {"status": "NON_COMPLIANT"}, "framerate": {"status": "COMPLIANT"}}}}})).unwrap();
        assert_eq!((h.state, h.kbps, h.fps, h.wrong), (HealthState::Misconfigured, Some(9000), Some(60), vec!["bitrate".to_owned()]));
        assert!(map_health(&json!({"message": "OK"})).is_none());
    }
}
