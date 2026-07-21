use reqwest::blocking::{multipart::Form, Client};
use reqwest::Url;
use serde::Deserialize;
use serde_json::Value;
use std::fs;
use std::net::IpAddr;
use std::path::{Path, PathBuf};
use std::time::Duration;

const DEFAULT_TIMEOUT_SECONDS: u64 = 3_600;
const MIN_TIMEOUT_SECONDS: u64 = 30;
const MAX_TIMEOUT_SECONDS: u64 = 7_200;
const DEFAULT_MAX_AUDIO_BYTES: u64 = 2 * 1_024 * 1_024 * 1_024;
const MAX_AUDIO_BYTES_LIMIT: u64 = 4 * 1_024 * 1_024 * 1_024;
const SESSION_HEADER: &str = "X-Subtitle-Session";

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TranscribeLocalPayload {
    pub audio_path: String,
    pub whisper_url: String,
    pub session_token: Option<String>,
    pub language: Option<String>,
    pub orientation: Option<String>,
    pub timeout_seconds: Option<u64>,
    pub max_audio_bytes: Option<u64>,
}

fn validate_local_whisper_url(raw_url: &str) -> Result<Url, String> {
    let url = Url::parse(raw_url.trim()).map_err(|error| format!("转写服务地址无效: {}", error))?;

    if url.scheme() != "http" {
        return Err("桌面端转写服务仅允许 http 本地地址".to_string());
    }

    let host = url
        .host_str()
        .ok_or_else(|| "转写服务地址缺少主机名".to_string())?;
    let normalized_host = host.trim_matches(['[', ']']);
    let is_loopback = normalized_host.eq_ignore_ascii_case("localhost")
        || normalized_host
            .parse::<IpAddr>()
            .map(|address| address.is_loopback())
            .unwrap_or(false);
    if !is_loopback {
        return Err(format!("拒绝向非本地主机上传音频: {}", host));
    }

    if url.path().is_empty() || url.path() == "/" {
        return Err("转写服务地址必须包含接口路径".to_string());
    }

    Ok(url)
}

fn canonical_audio_file(raw_path: &str, max_audio_bytes: u64) -> Result<PathBuf, String> {
    let candidate = PathBuf::from(raw_path);
    let canonical = fs::canonicalize(&candidate)
        .map_err(|error| format!("解析音频路径失败 {}: {}", candidate.display(), error))?;
    let metadata = fs::metadata(&canonical)
        .map_err(|error| format!("读取音频文件信息失败 {}: {}", canonical.display(), error))?;

    if !metadata.is_file() {
        return Err(format!("音频路径不是文件: {}", canonical.display()));
    }
    if metadata.len() == 0 {
        return Err(format!("音频文件为空: {}", canonical.display()));
    }
    if metadata.len() > max_audio_bytes {
        return Err(format!(
            "音频文件超过限制: {:.1} MB > {:.1} MB",
            metadata.len() as f64 / 1_024.0 / 1_024.0,
            max_audio_bytes as f64 / 1_024.0 / 1_024.0
        ));
    }

    Ok(canonical)
}

fn normalized_optional_field(value: Option<String>) -> Option<String> {
    value.and_then(|item| {
        let trimmed = item.trim();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.to_string())
        }
    })
}

fn response_error_detail(status: u16, body: &str) -> String {
    if let Ok(value) = serde_json::from_str::<Value>(body) {
        if let Some(detail) = value.get("detail") {
            if let Some(message) = detail.as_str() {
                return message.to_string();
            }
            if let Some(message) = detail.get("message").and_then(Value::as_str) {
                return message.to_string();
            }
            return detail.to_string();
        }
    }

    let compact = body.trim();
    if compact.is_empty() {
        format!("HTTP {}", status)
    } else {
        format!(
            "HTTP {}: {}",
            status,
            compact.chars().take(500).collect::<String>()
        )
    }
}

fn transcribe_local_audio_blocking(payload: TranscribeLocalPayload) -> Result<Value, String> {
    let url = validate_local_whisper_url(&payload.whisper_url)?;
    let session_token = normalized_optional_field(payload.session_token);
    let timeout_seconds = payload
        .timeout_seconds
        .unwrap_or(DEFAULT_TIMEOUT_SECONDS)
        .clamp(MIN_TIMEOUT_SECONDS, MAX_TIMEOUT_SECONDS);
    let max_audio_bytes = payload
        .max_audio_bytes
        .unwrap_or(DEFAULT_MAX_AUDIO_BYTES)
        .clamp(1_024, MAX_AUDIO_BYTES_LIMIT);
    let audio_path = canonical_audio_file(&payload.audio_path, max_audio_bytes)?;

    let mut form = Form::new()
        .file("audio", &audio_path)
        .map_err(|error| format!("构建音频上传表单失败: {}", error))?;
    if let Some(language) = normalized_optional_field(payload.language) {
        form = form.text("language", language);
    }
    if let Some(orientation) = normalized_optional_field(payload.orientation) {
        form = form.text("orientation", orientation);
    }

    let client = Client::builder()
        .connect_timeout(Duration::from_secs(5))
        .timeout(Duration::from_secs(timeout_seconds))
        .build()
        .map_err(|error| format!("创建转写 HTTP 客户端失败: {}", error))?;

    let mut request = client.post(url).multipart(form);
    if let Some(token) = session_token {
        request = request.header(SESSION_HEADER, token);
    }
    let response = request
        .send()
        .map_err(|error| format!("连接转写服务失败: {}", error))?;
    let status = response.status();
    let body = response
        .text()
        .map_err(|error| format!("读取转写响应失败: {}", error))?;

    if !status.is_success() {
        return Err(response_error_detail(status.as_u16(), &body));
    }

    let result: Value = serde_json::from_str(&body)
        .map_err(|error| format!("转写服务返回非 JSON 结果: {}", error))?;
    if result.get("success").and_then(Value::as_bool) != Some(true) {
        return Err(response_error_detail(status.as_u16(), &body));
    }
    if !result.get("segments").is_some_and(Value::is_array) {
        return Err("转写服务响应缺少 segments 数组".to_string());
    }

    Ok(result)
}

#[tauri::command]
pub async fn transcribe_local_audio(payload: TranscribeLocalPayload) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || transcribe_local_audio_blocking(payload))
        .await
        .map_err(|error| format!("转写工作线程异常: {}", error))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn local_whisper_url_accepts_loopback_hosts() {
        assert!(validate_local_whisper_url("http://localhost:19001/v1/asr/transcribe").is_ok());
        assert!(validate_local_whisper_url("http://127.0.0.1:19002/transcribe").is_ok());
        assert!(validate_local_whisper_url("http://127.10.20.30:19002/transcribe").is_ok());
        assert!(validate_local_whisper_url("http://[::1]:19002/transcribe").is_ok());
    }

    #[test]
    fn local_whisper_url_rejects_remote_or_root_urls() {
        assert!(validate_local_whisper_url("https://example.com/transcribe").is_err());
        assert!(validate_local_whisper_url("http://192.168.1.20:19002/transcribe").is_err());
        assert!(validate_local_whisper_url("http://localhost:19002/").is_err());
    }

    #[test]
    fn optional_fields_are_trimmed() {
        assert_eq!(
            normalized_optional_field(Some(" zh ".into())),
            Some("zh".into())
        );
        assert_eq!(normalized_optional_field(Some("   ".into())), None);
        assert_eq!(normalized_optional_field(None), None);
    }

    #[test]
    fn response_error_prefers_structured_detail() {
        let body = r#"{"detail":{"error_code":"MODEL_MISSING","message":"模型未加载"}}"#;
        assert_eq!(response_error_detail(503, body), "模型未加载");
    }

    #[test]
    fn canonical_audio_file_rejects_missing_path() {
        let result = canonical_audio_file(
            Path::new("missing-audio.wav").to_string_lossy().as_ref(),
            10,
        );
        assert!(result.is_err());
    }
}
