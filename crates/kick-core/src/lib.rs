//! Kick data access: website API, realtime chat (Centrifugo), session-authenticated actions. UI-agnostic.
//!
//! Every type that crosses into the app is a contract type from `docs/CONTRACT.md` ([`types`]).
//! Signed playlist URLs and session tokens are never logged.

pub mod grab;
mod browse;
mod channel;
mod chat;
mod client;
pub mod crew;
mod error;
mod http;
mod identity;
mod media;
pub mod mp4;
mod moderation;
pub mod net;
mod parse;
mod presence;
mod profile;
pub mod rewards;
mod realtime;
mod session;
mod sound;
mod studio;
mod titles;
pub mod types;

pub use client::{Kick, session_token_from_cookie};
pub use error::{ApiError, ErrorKind, Result};
pub use http::{Relay, RelayAnswer};
pub use media::Media;
pub use presence::{Presence, PresenceStatus, Watching};
pub use sound::SoundOnly;
pub use session::{ChannelPlans, ChannelStanding, Support, ViewerLevel};
pub use realtime::{ChatState, EventSink, Realtime, RealtimeEvent};
