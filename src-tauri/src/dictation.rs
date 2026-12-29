//! Short voice drafts. Only the model is downloaded; samples never leave this process.
use std::{fs, io::Write, path::Path, time::Duration};

use kick_core::ApiError;
use ring::digest::{SHA256, digest};
use tauri::{AppHandle, Manager, ipc::{InvokeBody, Request}};
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

const MODEL: &str = "ggml-base-q5_1.bin";
const SIZE: usize = 59_707_625;
const SHA: &str = "422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898";
const RATE: usize = 16_000;
static BUSY: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

fn verified(bytes: &[u8]) -> bool {
    bytes.len() == SIZE && hex::encode(digest(&SHA256, bytes)) == SHA
}

async fn model(dir: &Path) -> anyhow::Result<Vec<u8>> {
    let path = dir.join(MODEL);
    if path.metadata().is_ok_and(|m| m.len() == SIZE as u64) {
        let bytes = fs::read(&path)?;
        if verified(&bytes) {
            return Ok(bytes);
        }
    }
    let url = format!("https://huggingface.co/ggerganov/whisper.cpp/resolve/main/{MODEL}");
    let mut response = reqwest::Client::builder().timeout(Duration::from_secs(180)).build()?
        .get(url).send().await?.error_for_status()?;
    let mut bytes = Vec::with_capacity(SIZE);
    while let Some(chunk) = response.chunk().await? {
        anyhow::ensure!(bytes.len() + chunk.len() <= SIZE);
        bytes.extend_from_slice(&chunk);
    }
    anyhow::ensure!(verified(&bytes));
    fs::create_dir_all(dir)?;
    let mut file = tempfile::NamedTempFile::new_in(dir)?;
    file.write_all(&bytes)?;
    file.persist(&path)?;
    Ok(bytes)
}

fn recognize(weights: Vec<u8>, samples: &[f32], language: &str) -> anyhow::Result<String> {
    // Without a logging backend, these hooks discard native logs (including decoded tokens).
    whisper_rs::install_logging_hooks();
    let context = WhisperContext::new_from_buffer_with_params(&weights, WhisperContextParameters::default())?;
    drop(weights);
    let mut state = context.create_state()?;
    let mut options = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
    options.set_n_threads(std::thread::available_parallelism().map_or(2, |n| n.get().min(4)) as i32);
    options.set_language(Some(language));
    options.set_no_context(true);
    options.set_no_timestamps(true);
    options.set_temperature_inc(0.0);
    options.set_suppress_nst(true);
    options.set_print_progress(false);
    options.set_print_realtime(false);
    options.set_print_timestamps(false);
    state.full(options, samples)?;
    let mut text = String::new();
    for segment in state.as_iter() {
        if segment.no_speech_probability() < 0.6 {
            text.push_str(segment.to_str()?);
        }
    }
    Ok(text.trim().to_owned())
}

#[tauri::command]
pub async fn chat_dictate(app: AppHandle, request: Request<'_>) -> Result<String, ApiError> {
    let _guard = BUSY.try_lock().map_err(|_| ApiError::invalid("busy"))?;
    #[cfg(target_arch = "x86_64")]
    if !is_x86_feature_detected!("avx2") || !is_x86_feature_detected!("fma") || !is_x86_feature_detected!("f16c") || !is_x86_feature_detected!("bmi2") {
        return Err(ApiError::invalid("cpu"));
    }
    let language = match request.headers().get("x-language").and_then(|v| v.to_str().ok()) {
        Some("tr") => "tr",
        Some("en") => "en",
        _ => return Err(ApiError::invalid("language")),
    };
    let InvokeBody::Raw(data) = request.body() else { return Err(ApiError::invalid("audio")) };
    if !(RATE..=RATE * 2 * 30).contains(&data.len()) || data.len() % 2 != 0 {
        return Err(ApiError::invalid("audio"));
    }
    let samples: Vec<_> = data.chunks_exact(2).map(|s| i16::from_le_bytes([s[0], s[1]]) as f32 / 32768.0).collect();
    if !samples.iter().any(|x| x.abs() > 0.01) {
        return Ok(String::new());
    }
    let dir = app.path().app_cache_dir().map_err(|_| ApiError::internal("model"))?.join("dictation");
    let weights = model(&dir).await.map_err(|_| ApiError::internal("model"))?;
    tauri::async_runtime::spawn_blocking(move || recognize(weights, &samples, language)).await
        .map_err(|_| ApiError::internal("worker"))?.map_err(|_| ApiError::internal("recognition"))
}
