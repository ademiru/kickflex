//! What a streamer changes on their own channel page: the pictures, the bio with its social accounts
//! and the About panels. The same resources as kick.com's settings and About page, so the ordinary
//! session is enough. A picture goes to Kick's file store first; only then is it put to use.
//! No write is ever repeated.

use std::sync::PoisonError;
use std::time::Duration;

use percent_encoding::percent_decode_str;
use reqwest::{Method, Url, multipart};
use serde_json::{Map, Value, json};

use crate::channel::check_segment;
use crate::client::Kick;
use crate::error::{ApiError, ErrorKind, Result};
use crate::http::{Http, KICK};
use crate::parse::{at, image_at, u64_at};
use crate::types::{PanelDraft, PanelPicture, Profile};

const MAX_BIO: usize = 500;
const MAX_TITLE: usize = 100;
const MAX_TEXT: usize = 1000;
const MAX_PANELS: usize = 30;
const MAX_HANDLE: usize = 200;
/// Kick's own limit for every picture.
const MAX_PICTURE: usize = 4 * 1024 * 1024;
/// A picture on a slow line takes longer than an ordinary answer.
const UPLOAD_TIME: Duration = Duration::from_secs(90);
/// The accounts as Kick names them. It takes all of them at once and forgets the ones left out.
const SOCIALS: [&str; 7] = ["instagram", "twitter", "youtube", "discord", "tiktok", "facebook", "club"];

fn map_profile(v: &Value) -> Profile {
    let raw = |key: &str| at(v, &format!("/{key}")).as_str().unwrap_or_default().to_owned();
    Profile { bio: raw("bio"), socials: SOCIALS.iter().map(|key| ((*key).to_owned(), raw(key))).collect() }
}

/// One line without spaces around it; Kick keeps handles and addresses as they are typed.
fn profile_body(p: &Profile) -> Result<Value> {
    if p.bio.chars().count() > MAX_BIO {
        return Err(ApiError::invalid("bio is longer than 500 characters"));
    }
    let mut body = Map::new();
    body.insert("bio".into(), p.bio.trim().into());
    for key in SOCIALS {
        let value = p.socials.get(key).map(|v| v.trim()).unwrap_or_default();
        if value.len() > MAX_HANDLE || value.contains(|c: char| c.is_control() || c.is_whitespace()) {
            return Err(ApiError::invalid("invalid social account"));
        }
        body.insert(key.into(), value.into());
    }
    Ok(Value::Object(body))
}

/// The picture's kind as its first bytes tell it, whatever it was called.
fn picture_type(bytes: &[u8], moving: bool) -> Result<(&'static str, &'static str)> {
    if bytes.len() > MAX_PICTURE {
        return Err(ApiError::invalid("picture is larger than 4 MB"));
    }
    match bytes {
        [0x89, b'P', b'N', b'G', ..] => Ok(("image/png", "png")),
        [0xff, 0xd8, 0xff, ..] => Ok(("image/jpeg", "jpg")),
        [b'G', b'I', b'F', b'8', ..] if moving => Ok(("image/gif", "gif")),
        _ => Err(ApiError::invalid("not a supported picture")),
    }
}

/// Where Kick wants the file. Only its own store: the address comes from an answer, not from us.
fn store_of(form: &Value) -> Result<(Url, &Map<String, Value>, &str)> {
    let unexpected = || ApiError::internal("unexpected upload form");
    let action = Url::parse(at(form, "/formAttributes/action").as_str().ok_or_else(unexpected)?).map_err(|_| unexpected())?;
    let ours = action.scheme() == "https" && action.host_str().is_some_and(|h| h.ends_with(".amazonaws.com") || h.ends_with(".kick.com"));
    let inputs = at(form, "/formInputs").as_object().ok_or_else(unexpected)?;
    let key = inputs.get("key").and_then(Value::as_str).filter(|k| k.contains('/')).ok_or_else(unexpected)?;
    if ours { Ok((action, inputs, key)) } else { Err(unexpected()) }
}

fn text_of(v: &Value) -> String {
    v.as_str().map(str::to_owned).unwrap_or_else(|| v.to_string())
}

/// What Kick's page sends to say which stored file it means.
fn stored_file(inputs: &Map<String, Value>, key: &str, mime: &str, extension: &str) -> Result<Value> {
    let mut url = Url::parse("https://kick-files-prod.s3.us-west-2.amazonaws.com/").map_err(|_| ApiError::internal("upload address"))?;
    url.set_path(key);
    for (name, value) in inputs.iter().filter(|(name, v)| *name != "key" && !v.is_null()) {
        let value = text_of(value);
        url.query_pairs_mut().append_pair(name, &percent_decode_str(&value).decode_utf8_lossy());
    }
    Ok(json!({
        "bucket": "kick-files-prod",
        "extension": extension,
        "key": key,
        "uuid": key.split('/').nth(1).unwrap_or_default(),
        "url": url.as_str(),
        "headers": { "Content-Type": mime },
    }))
}

fn panel_body(draft: &PanelDraft, old: Option<&Value>, upload: Option<Value>) -> Result<Value> {
    let (title, text, link) = (draft.title.trim(), draft.description.trim(), draft.link.trim());
    if title.chars().count() > MAX_TITLE || text.chars().count() > MAX_TEXT {
        return Err(ApiError::invalid("panel text is too long"));
    }
    if !link.is_empty() && !Url::parse(link).is_ok_and(|u| matches!(u.scheme(), "http" | "https") && u.host_str().is_some()) {
        return Err(ApiError::invalid("panel link is not a web address"));
    }
    let image = old.map(|p| at(p, "/image").clone()).unwrap_or(Value::Null);
    let keeps = matches!(draft.picture, PanelPicture::Keep) && !image.is_null();
    if title.is_empty() && text.is_empty() && link.is_empty() && !keeps && upload.is_none() {
        return Err(ApiError::invalid("empty panel"));
    }
    let mut body = json!({ "title": title, "link": link, "description": text });
    if old.is_none() {
        body["image"] = upload.unwrap_or(Value::Null);
    } else {
        body["image"] = image;
        if !matches!(draft.picture, PanelPicture::Keep) {
            body["newImage"] = upload.unwrap_or(Value::Null);
        }
    }
    Ok(body)
}

impl Kick {
    async fn write(&self, method: Method, url: &str, body: Option<&Value>) -> Result<Value> {
        let token = self.require_session()?;
        let mut request = Http::single_attempt(method, url)?;
        if let Some(body) = body {
            request = request.json(body);
        }
        self.http.run_request(request, Some(&token)).await
    }

    /// The signed-in person's bio and social accounts, exactly as Kick keeps them.
    pub async fn profile(&self) -> Result<Profile> {
        let token = self.require_session()?;
        let v = self.http.get(&format!("{KICK}/api/v1/user"), &[], Some(&token)).await?;
        u64_at(&v, "/id").ok_or_else(|| ApiError::internal("unexpected profile"))?;
        Ok(map_profile(&v))
    }

    pub async fn set_profile(&self, profile: &Profile) -> Result<()> {
        let body = profile_body(profile)?;
        self.write(Method::POST, &format!("{KICK}/api/v2/update_profile"), Some(&body)).await.map(drop)
    }

    /// Puts a picture into Kick's store and returns a name for [`Self::set_picture`] or a panel.
    pub async fn upload_picture(&self, bytes: Vec<u8>, moving: bool) -> Result<String> {
        let (mime, extension) = picture_type(&bytes, moving)?;
        let token = self.require_session()?;
        let form = self.http.get(&format!("{KICK}/api/v2/presigned-post"), &[], Some(&token)).await?;
        let (action, inputs, key) = store_of(&form)?;
        let mut parts = multipart::Form::new();
        for (name, value) in inputs {
            parts = parts.text(name.clone(), text_of(value));
        }
        let file = multipart::Part::bytes(bytes).file_name(format!("picture.{extension}")).mime_str(mime).map_err(ApiError::from)?;
        parts = parts.text("Content-Type", mime).part("file", file);
        // The store gets Kick's signature for this one file, never the session.
        let answer = Http::single_attempt(Method::POST, action.as_str())?.timeout(UPLOAD_TIME).multipart(parts).send().await?;
        if !answer.status().is_success() {
            return Err(ApiError::new(ErrorKind::Network, format!("upload refused ({})", answer.status().as_u16())));
        }
        let stored = stored_file(inputs, key, mime, extension)?;
        self.uploads.lock().unwrap_or_else(PoisonError::into_inner).insert(key.to_owned(), stored);
        Ok(key.to_owned())
    }

    fn take_upload(&self, name: &str) -> Result<Value> {
        self.uploads.lock().unwrap_or_else(PoisonError::into_inner).remove(name).ok_or_else(|| ApiError::invalid("unknown upload"))
    }

    /// `place`: `avatar`, `banner` or `offline`. Returns the picture's address when Kick tells it.
    pub async fn set_picture(&self, place: &str, upload: &str) -> Result<Option<String>> {
        let (method, path, answer) = match place {
            "avatar" => (Method::POST, "update-profile-picture", "/profile_image"),
            "banner" => (Method::POST, "update-profile-banner", "/banner_image"),
            "offline" => (Method::PATCH, "update-offline-banner-picture", "/offline_banner"),
            _ => return Err(ApiError::invalid("unknown picture")),
        };
        let body = json!({ "awsResponse": self.take_upload(upload)? });
        let v = self.write(method, &format!("{KICK}/profile/{path}"), Some(&body)).await?;
        Ok(image_at(&v, answer))
    }

    /// Creates a panel, or changes the one with `draft.id`.
    pub async fn save_panel(&self, slug: &str, draft: &PanelDraft) -> Result<()> {
        let upload = match &draft.picture {
            PanelPicture::New { upload } => Some(self.take_upload(upload)?),
            _ => None,
        };
        let Some(id) = draft.id else {
            let body = panel_body(draft, None, upload)?;
            return self.write(Method::POST, &format!("{KICK}/api/v1/channel-links"), Some(&body)).await.map(drop);
        };
        // Kick wants the old picture's own record back when a panel changes.
        let token = self.require_session()?;
        let url = format!("{KICK}/api/v1/channels/{}/links", check_segment("slug", slug)?);
        let panels = self.http.get(&url, &[], Some(&token)).await?;
        let old = panels.as_array().into_iter().flatten().find(|p| u64_at(p, "/id") == Some(id))
            .ok_or_else(|| ApiError::new(ErrorKind::NotFound, "panel is gone"))?;
        let body = panel_body(draft, Some(old), upload)?;
        self.write(Method::PUT, &format!("{KICK}/api/v1/channel-links/{id}"), Some(&body)).await.map(drop)
    }

    pub async fn delete_panel(&self, id: u64) -> Result<()> {
        self.write(Method::DELETE, &format!("{KICK}/api/v1/channel-links/{id}"), None).await.map(drop)
    }

    pub async fn order_panels(&self, ids: &[u64]) -> Result<()> {
        if ids.is_empty() || ids.len() > MAX_PANELS {
            return Err(ApiError::invalid("1 to 30 panels"));
        }
        let orders: Vec<_> = ids.iter().enumerate().map(|(order, id)| json!({ "id": id, "order": order })).collect();
        self.write(Method::POST, &format!("{KICK}/api/v1/channel-links/reorder"), Some(&json!({ "orders": orders }))).await.map(drop)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn draft(picture: PanelPicture) -> PanelDraft {
        PanelDraft { id: None, title: " Rules ".into(), description: "Be kind".into(), link: String::new(), picture }
    }

    #[test]
    fn profile_keeps_every_account_and_refuses_what_kick_would() {
        let mut p = map_profile(&json!({ "id": 1, "bio": "hi", "instagram": "ada", "twitter": null, "club": "x" }));
        assert_eq!((p.bio.as_str(), p.socials["instagram"].as_str(), p.socials["twitter"].as_str()), ("hi", "ada", ""));
        p.socials.insert("discord".into(), " abc ".into());
        let body = profile_body(&p).unwrap();
        assert_eq!(body, json!({ "bio": "hi", "instagram": "ada", "twitter": "", "youtube": "", "discord": "abc", "tiktok": "", "facebook": "", "club": "x" }));
        p.bio = "a".repeat(501);
        assert!(profile_body(&p).is_err());
        p.bio.clear();
        p.socials.insert("tiktok".into(), "a b".into());
        assert!(profile_body(&p).is_err());
    }

    #[test]
    fn upload_goes_to_kicks_store_only() {
        let form = |action: &str| json!({ "formAttributes": { "action": action }, "formInputs": { "key": "tmp/u-1", "X-Amz-Credential": "a%2Fb", "acl": "private" } });
        let good = form("https://kick-files-prod.s3.us-west-2.amazonaws.com");
        let (_, inputs, key) = store_of(&good).unwrap();
        let file = stored_file(inputs, key, "image/png", "png").unwrap();
        assert_eq!((file["uuid"].as_str(), file["key"].as_str(), file["extension"].as_str()), (Some("u-1"), Some("tmp/u-1"), Some("png")));
        assert!(file["url"].as_str().unwrap().starts_with("https://kick-files-prod.s3.us-west-2.amazonaws.com/tmp/u-1?"));
        assert!(file["url"].as_str().unwrap().contains("X-Amz-Credential=a%2Fb"));
        for bad in ["https://evil.example/", "http://kick-files-prod.s3.us-west-2.amazonaws.com", "https://amazonaws.com.evil.example"] {
            assert!(store_of(&form(bad)).is_err(), "{bad}");
        }
    }

    #[test]
    fn pictures_are_known_by_their_bytes() {
        assert_eq!(picture_type(b"\x89PNG....", false).unwrap().0, "image/png");
        assert_eq!(picture_type(b"\xff\xd8\xff\xe0", false).unwrap().1, "jpg");
        assert!(picture_type(b"GIF89a", false).is_err());
        assert!(picture_type(b"GIF89a", true).is_ok());
        assert!(picture_type(b"<svg>", true).is_err());
        assert!(picture_type(&vec![0xff; MAX_PICTURE + 1], true).is_err());
    }

    #[test]
    fn panel_says_what_happens_to_its_picture() {
        let old = json!({ "id": 7, "image": { "url": "https://files.kick.com/a.png" } });
        let kept = panel_body(&draft(PanelPicture::Keep), Some(&old), None).unwrap();
        assert_eq!((kept["title"].as_str(), kept["image"]["url"].as_str(), kept.get("newImage")), (Some("Rules"), Some("https://files.kick.com/a.png"), None));
        let gone = panel_body(&draft(PanelPicture::Remove), Some(&old), None).unwrap();
        assert_eq!(gone.get("newImage"), Some(&Value::Null));
        let new = panel_body(&draft(PanelPicture::New { upload: "k".into() }), Some(&old), Some(json!({ "key": "k" }))).unwrap();
        assert_eq!(new["newImage"]["key"], "k");
        assert_eq!(panel_body(&draft(PanelPicture::Keep), None, None).unwrap()["image"], Value::Null);
        let mut bad = draft(PanelPicture::Keep);
        bad.link = "javascript:alert(1)".into();
        assert!(panel_body(&bad, None, None).is_err());
        let empty = PanelDraft { id: None, title: String::new(), description: " ".into(), link: String::new(), picture: PanelPicture::Keep };
        assert!(panel_body(&empty, None, None).is_err());
    }
}
