#![cfg_attr(
    all(not(debug_assertions), target_os = "windows"),
    windows_subsystem = "windows"
)]

mod asr;

use serde::{Deserialize, Serialize};
use std::fs::{self, OpenOptions};
use std::path::{Component, Path, PathBuf};
use std::process::Command;

// ============ Base64 编解码（纯标准库实现，零外部依赖） ============

/// Base64 字符集
const BASE64_CHARS: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/// Base64 解码 — 将 Base64 字符串转为字节数组
fn decode_base64(input: &str) -> Result<Vec<u8>, String> {
    // 移除空白字符和 padding '='
    let cleaned: String = input
        .chars()
        .filter(|c| !c.is_whitespace() && *c != '=')
        .collect();

    let mut result = Vec::with_capacity(cleaned.len() * 3 / 4);
    let mut buf: u32 = 0;
    let mut bits: u32 = 0;

    for ch in cleaned.chars() {
        let val = match ch {
            'A'..='Z' => (ch as u32) - ('A' as u32),
            'a'..='z' => (ch as u32) - ('a' as u32) + 26,
            '0'..='9' => (ch as u32) - ('0' as u32) + 52,
            '+' => 62,
            '/' => 63,
            _ => return Err(format!("非法 Base64 字符: {}", ch)),
        };

        buf = (buf << 6) | val;
        bits += 6;

        if bits >= 8 {
            bits -= 8;
            result.push(((buf >> bits) & 0xFF) as u8);
        }
    }

    Ok(result)
}

/// Base64 编码 — 将字节数组转为 Base64 字符串
fn encode_base64(input: &[u8]) -> String {
    if input.is_empty() {
        return String::new();
    }

    let mut result = String::with_capacity((input.len() + 2) / 3 * 4);
    let mut i = 0;

    while i < input.len() {
        let b0 = input[i] as usize;
        let b1 = if i + 1 < input.len() {
            input[i + 1] as usize
        } else {
            0
        };
        let b2 = if i + 2 < input.len() {
            input[i + 2] as usize
        } else {
            0
        };

        // 取出 24 位，分成 4 组各 6 位
        result.push(BASE64_CHARS[(b0 >> 2) & 0x3F] as char); // 前 6 位
        result.push(BASE64_CHARS[((b0 << 4) | (b1 >> 4)) & 0x3F] as char);

        if i + 1 < input.len() {
            result.push(BASE64_CHARS[((b1 << 2) | (b2 >> 6)) & 0x3F] as char);
        } else {
            result.push('=');
        }

        if i + 2 < input.len() {
            result.push(BASE64_CHARS[b2 & 0x3F] as char);
        } else {
            result.push('=');
        }

        i += 3;
    }

    result
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ExportResult {
    pub success: bool,
    pub output_path: String,
    pub output_filename: String,
    pub message: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportPayload {
    /// 视频文件本地路径（替代之前的 Base64）
    pub video_path: String,
    pub subtitle_content: String,
    pub output_path: String,
    pub output_filename: String,
    pub format: String,
    pub mode: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct VideoInfoResult {
    pub duration: f64,
    pub width: Option<u32>,
    pub height: Option<u32>,
    /// 视频编码名称（如 h264, hevc, vp9 等）
    pub codec_name: Option<String>,
}

#[tauri::command]
fn check_ffmpeg() -> Result<String, String> {
    let result = Command::new("ffmpeg")
        .arg("-version")
        .output()
        .map_err(|e| format!("FFmpeg 未找到或无法执行: {}", e))?;

    if result.status.success() {
        let version = String::from_utf8_lossy(&result.stdout);
        let first_line = version.lines().next().unwrap_or("unknown").to_string();
        Ok(first_line)
    } else {
        Err("FFmpeg 执行失败".to_string())
    }
}

#[tauri::command]
fn get_temp_dir() -> Result<String, String> {
    std::env::temp_dir()
        .to_str()
        .map(|s| s.to_string())
        .ok_or_else(|| "无法获取临时目录".to_string())
}

/// 将前端通过 Tauri FS 写入的临时文件记录到日志
/// 前端使用 @tauri-apps/plugin-fs 的 writeFile 直接写二进制到临时目录
#[tauri::command]
fn get_temp_file_path(filename: &str) -> Result<String, String> {
    let temp_dir = std::env::temp_dir();
    let file_path = temp_dir.join(format!("subtitle-tool-{}", filename));
    file_path
        .to_str()
        .map(|s| s.to_string())
        .ok_or_else(|| "路径转换失败".to_string())
}

/// Rust 原生写入临时文件 — 接收 Base64 编码的字节数组，直接写入磁盘
/// 绕过 Tauri FS 插件权限系统，确保 100% 写入成功
#[tauri::command]
fn write_temp_file(file_path: String, data_base64: String) -> Result<String, String> {
    // 使用标准库解码 base64
    let bytes = decode_base64(&data_base64).map_err(|e| format!("Base64 解码失败: {}", e))?;

    let path = PathBuf::from(&file_path);

    // 确保父目录存在
    if let Some(parent) = path.parent() {
        if !parent.exists() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("创建目录失败 {}: {}", parent.display(), e))?;
        }
    }

    // 写入文件
    fs::write(&path, &bytes).map_err(|e| format!("写入文件失败 {}: {}", file_path, e))?;

    Ok(format!("{} bytes written to {}", bytes.len(), file_path))
}

/// Rust 原生读取文件 — 读取文件内容并返回 Base64
/// 绕过 Tauri FS 插件权限系统
#[tauri::command]
fn read_temp_file(file_path: String) -> Result<String, String> {
    let path = PathBuf::from(&file_path);
    if !path.exists() {
        return Err(format!("文件不存在: {}", file_path));
    }

    let bytes = fs::read(&path).map_err(|e| format!("读取文件失败 {}: {}", file_path, e))?;

    // 编码为 base64 返回（使用标准库实现）
    Ok(encode_base64(&bytes))
}

#[tauri::command]
fn cleanup_temp_file(path: &str) -> Result<(), String> {
    let path = PathBuf::from(path);
    if path.exists() {
        fs::remove_file(&path).map_err(|e| format!("删除临时文件失败: {}", e))?;
    }
    Ok(())
}

/// 检查文件是否存在（原路径模式核心命令）
#[tauri::command]
fn check_file_exists(path: String) -> bool {
    PathBuf::from(&path).exists()
}

/// 使用 ffprobe 获取视频信息（时长、分辨率），纯本地执行
#[tauri::command]
fn get_video_info(video_path: String) -> Result<VideoInfoResult, String> {
    let path = PathBuf::from(&video_path);
    if !path.exists() {
        return Err(format!("视频文件不存在: {}", video_path));
    }

    // 使用 ffprobe 获取时长
    let duration_result = Command::new("ffprobe")
        .args(&[
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            &video_path,
        ])
        .output()
        .map_err(|e| format!("执行 ffprobe 失败（请确保 ffprobe 在 PATH 中）: {}", e))?;

    let duration_str = String::from_utf8_lossy(&duration_result.stdout)
        .trim()
        .to_string();
    let duration: f64 = duration_str
        .parse()
        .map_err(|e| format!("解析视频时长失败 '{}': {}", duration_str, e))?;

    // 获取分辨率和编码（可选，失败不阻塞）
    let resolution_result = Command::new("ffprobe")
        .args(&[
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=width,height",
            "-of",
            "csv=s=x:p=0",
            &video_path,
        ])
        .output();

    let (width, height) = match resolution_result {
        Ok(output) if output.status.success() => {
            let res_str = String::from_utf8_lossy(&output.stdout).trim().to_string();
            // ffprobe 输出格式: "1920x1080" 或可能有多行
            let first_line = res_str.lines().next().unwrap_or("");
            let parts: Vec<&str> = first_line.split('x').collect();
            if parts.len() >= 2 {
                (parts[0].parse().ok(), parts[1].parse().ok())
            } else {
                (None, None)
            }
        }
        _ => (None, None),
    };

    // 获取视频编码名称（单独查询，避免 CSV 格式混淆）
    let codec_result = Command::new("ffprobe")
        .args(&[
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=codec_name",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            &video_path,
        ])
        .output();

    let codec_name = match codec_result {
        Ok(output) if output.status.success() => {
            let codec = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if codec.is_empty() {
                None
            } else {
                Some(codec)
            }
        }
        _ => None,
    };

    Ok(VideoInfoResult {
        duration,
        width,
        height,
        codec_name,
    })
}

fn canonical_input_file(path: &str, label: &str) -> Result<PathBuf, String> {
    let candidate = PathBuf::from(path);
    if !candidate.exists() {
        return Err(format!("{}不存在: {}", label, path));
    }
    let canonical = fs::canonicalize(&candidate)
        .map_err(|e| format!("解析{}路径失败 {}: {}", label, path, e))?;
    if !canonical.is_file() {
        return Err(format!("{}不是文件: {}", label, canonical.display()));
    }
    Ok(canonical)
}

fn validate_output_filename(filename: &str) -> Result<String, String> {
    let trimmed = filename.trim();
    if trimmed.is_empty() {
        return Err("输出文件名不能为空".to_string());
    }

    let path = Path::new(trimmed);
    let mut components = path.components();
    let valid_single_component =
        matches!(components.next(), Some(Component::Normal(_))) && components.next().is_none();
    if !valid_single_component || path.file_name().is_none() {
        return Err(format!("输出文件名非法，禁止目录穿越: {}", filename));
    }

    Ok(trimmed.to_string())
}

fn verify_directory_writable(directory: &Path) -> Result<(), String> {
    let probe = directory.join(format!(".subtitle-tool-write-test-{}", rand_id()));
    let file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&probe)
        .map_err(|e| format!("输出目录不可写 {}: {}", directory.display(), e))?;
    drop(file);
    fs::remove_file(&probe)
        .map_err(|e| format!("清理输出目录写入测试文件失败 {}: {}", probe.display(), e))?;
    Ok(())
}

fn prepare_output_path(output_dir: &str, output_filename: &str) -> Result<PathBuf, String> {
    let filename = validate_output_filename(output_filename)?;
    let requested_dir = if output_dir.trim().is_empty() {
        std::env::temp_dir()
    } else {
        let path = PathBuf::from(output_dir.trim());
        if !path.is_absolute() {
            return Err(format!("输出目录必须是绝对路径: {}", output_dir));
        }
        path
    };

    fs::create_dir_all(&requested_dir)
        .map_err(|e| format!("创建输出目录失败 {}: {}", requested_dir.display(), e))?;
    let canonical_dir = fs::canonicalize(&requested_dir)
        .map_err(|e| format!("解析输出目录失败 {}: {}", requested_dir.display(), e))?;
    if !canonical_dir.is_dir() {
        return Err(format!("输出路径不是目录: {}", canonical_dir.display()));
    }
    verify_directory_writable(&canonical_dir)?;

    let output = canonical_dir.join(filename);
    if let Ok(metadata) = fs::symlink_metadata(&output) {
        if metadata.file_type().is_symlink() {
            return Err(format!("拒绝覆盖符号链接输出文件: {}", output.display()));
        }
    }
    Ok(output)
}

fn prepare_full_output_path(output_path: &str) -> Result<PathBuf, String> {
    let requested = PathBuf::from(output_path.trim());
    if output_path.trim().is_empty() {
        return Err("输出路径不能为空".to_string());
    }
    if !requested.is_absolute() {
        return Err(format!("输出路径必须是绝对路径: {}", output_path));
    }
    let filename = requested
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or_else(|| format!("无法解析输出文件名: {}", output_path))?;
    let parent = requested
        .parent()
        .ok_or_else(|| format!("无法解析输出目录: {}", output_path))?;
    prepare_output_path(&parent.to_string_lossy(), filename)
}

fn normalize_path_with_existing_parent(path: &Path) -> PathBuf {
    if let Ok(canonical) = fs::canonicalize(path) {
        return canonical;
    }

    match (path.parent(), path.file_name()) {
        (Some(parent), Some(file_name)) => fs::canonicalize(parent)
            .map(|canonical_parent| canonical_parent.join(file_name))
            .unwrap_or_else(|_| path.to_path_buf()),
        _ => path.to_path_buf(),
    }
}

fn is_managed_temp_file(path: &Path) -> bool {
    let temp_dir = normalize_path_with_existing_parent(&std::env::temp_dir());
    let candidate = normalize_path_with_existing_parent(path);
    let managed_name = candidate
        .file_name()
        .and_then(|name| name.to_str())
        .map(|name| name.starts_with("subtitle-tool-") || name.starts_with("st_"))
        .unwrap_or(false);
    candidate.starts_with(&temp_dir) && managed_name
}

fn cleanup_managed_temp_file(path: &Path) {
    if is_managed_temp_file(path) && path.exists() {
        if let Err(error) = fs::remove_file(path) {
            eprintln!("[Tauri] 清理应用临时文件失败 {}: {}", path.display(), error);
        }
    }
}

fn remove_partial_output(path: &Path) {
    if path.exists() {
        if let Err(error) = fs::remove_file(path) {
            eprintln!("[Tauri] 清理不完整输出失败 {}: {}", path.display(), error);
        }
    }
}

fn verify_nonempty_output(path: &Path) -> Result<u64, String> {
    let metadata = fs::metadata(path)
        .map_err(|e| format!("FFmpeg 未生成输出文件 {}: {}", path.display(), e))?;
    if !metadata.is_file() || metadata.len() == 0 {
        return Err(format!("FFmpeg 输出文件为空: {}", path.display()));
    }
    Ok(metadata.len())
}

fn format_command_for_log(args: &[String]) -> String {
    args.iter()
        .map(|arg| {
            if arg.chars().any(char::is_whitespace) {
                format!("{:?}", arg)
            } else {
                arg.clone()
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

fn escape_subtitle_filter_path(path: &Path) -> String {
    let escaped = path
        .to_string_lossy()
        .replace('\\', "/")
        .replace(':', "\\:")
        .replace('\'', "\\'")
        .replace(',', "\\,")
        .replace('[', "\\[")
        .replace(']', "\\]")
        .replace(';', "\\;");
    format!("subtitles=filename='{}':charenc=UTF-8", escaped)
}

#[tauri::command]
fn export_video(payload: ExportPayload) -> Result<ExportResult, String> {
    let mode = payload.mode.trim().to_ascii_lowercase();
    let format = payload.format.trim().to_ascii_lowercase();
    if !matches!(mode.as_str(), "burn" | "embed" | "soft") {
        return Err(format!("不支持的导出模式: {}", payload.mode));
    }
    if !matches!(format.as_str(), "mp4" | "mkv") {
        return Err(format!("不支持的导出格式: {}", payload.format));
    }

    let video_path = canonical_input_file(&payload.video_path, "视频文件")?;
    let output_full_path = prepare_output_path(&payload.output_path, &payload.output_filename)?;
    if output_full_path == video_path {
        return Err("输出文件不能覆盖输入视频".to_string());
    }

    let srt_temp_path = std::env::temp_dir().join(format!("st_subtitles_{}.srt", rand_id()));
    fs::write(&srt_temp_path, payload.subtitle_content.as_bytes())
        .map_err(|e| format!("写入字幕临时文件失败 {}: {}", srt_temp_path.display(), e))?;

    let video_codec = detect_video_codec(&video_path);
    let ffmpeg_args = build_ffmpeg_args(
        &video_path,
        &srt_temp_path,
        &output_full_path,
        &mode,
        &format,
        video_codec.as_deref(),
    );
    println!(
        "[Tauri] 执行 FFmpeg: ffmpeg {}",
        format_command_for_log(&ffmpeg_args)
    );

    let result = Command::new("ffmpeg")
        .args(&ffmpeg_args)
        .output()
        .map_err(|e| format!("执行 FFmpeg 失败: {}", e));

    cleanup_managed_temp_file(&srt_temp_path);

    let result = match result {
        Ok(value) => value,
        Err(error) => {
            remove_partial_output(&output_full_path);
            return Err(error);
        }
    };

    if !result.status.success() {
        remove_partial_output(&output_full_path);
        let stderr = String::from_utf8_lossy(&result.stderr);
        return Err(format!(
            "FFmpeg 执行失败 (退出码 {}): {}",
            result.status.code().unwrap_or(-1),
            extract_ffmpeg_error(&stderr)
        ));
    }

    let output_size = verify_nonempty_output(&output_full_path)?;
    cleanup_managed_temp_file(&video_path);

    Ok(ExportResult {
        success: true,
        output_path: output_full_path.to_string_lossy().to_string(),
        output_filename: payload.output_filename,
        message: format!(
            "{} 导出成功 ({}, {:.1} MB)",
            if mode == "burn" { "烧录" } else { "封装" },
            format.to_uppercase(),
            output_size as f64 / 1024.0 / 1024.0
        ),
    })
}

fn build_ffmpeg_args(
    video_path: &PathBuf,
    subtitle_path: &PathBuf,
    output_path: &PathBuf,
    mode: &str,
    format: &str,
    video_codec: Option<&str>,
) -> Vec<String> {
    let video = video_path.to_string_lossy().to_string();
    let subtitle = subtitle_path.to_string_lossy().to_string();
    let output = output_path.to_string_lossy().to_string();
    let is_mp4 = format.eq_ignore_ascii_case("mp4");

    if mode == "burn" {
        let mut args = vec![
            "-y".into(),
            "-i".into(),
            video,
            "-map".into(),
            "0:v:0".into(),
            "-map".into(),
            "0:a?".into(),
            "-vf".into(),
            escape_subtitle_filter_path(subtitle_path),
            "-c:v".into(),
            "libx264".into(),
            "-crf".into(),
            "18".into(),
            "-preset".into(),
            "medium".into(),
            "-pix_fmt".into(),
            "yuv420p".into(),
        ];
        if is_mp4 {
            args.extend([
                "-c:a".into(),
                "aac".into(),
                "-b:a".into(),
                "192k".into(),
                "-movflags".into(),
                "+faststart".into(),
            ]);
        } else {
            args.extend(["-c:a".into(), "copy".into()]);
        }
        args.push(output);
        return args;
    }

    let subtitle_codec = if is_mp4 { "mov_text" } else { "srt" };
    let is_hevc = video_codec
        .map(|codec| {
            codec.eq_ignore_ascii_case("hevc")
                || codec.eq_ignore_ascii_case("h265")
                || codec.eq_ignore_ascii_case("libx265")
        })
        .unwrap_or(false);

    let mut args = vec![
        "-y".into(),
        "-i".into(),
        video,
        "-i".into(),
        subtitle,
        "-map".into(),
        "0:v:0".into(),
        "-map".into(),
        "0:a?".into(),
        "-map".into(),
        "1:0".into(),
    ];

    if is_hevc && is_mp4 {
        args.extend([
            "-c:v".into(),
            "libx264".into(),
            "-preset".into(),
            "fast".into(),
            "-crf".into(),
            "20".into(),
            "-pix_fmt".into(),
            "yuv420p".into(),
        ]);
    } else {
        args.extend(["-c:v".into(), "copy".into()]);
    }

    if is_mp4 {
        args.extend(["-c:a".into(), "aac".into(), "-b:a".into(), "192k".into()]);
    } else {
        args.extend(["-c:a".into(), "copy".into()]);
    }

    args.extend([
        "-c:s".into(),
        subtitle_codec.into(),
        "-metadata:s:s:0".into(),
        "language=chi".into(),
    ]);
    if is_mp4 {
        args.extend(["-movflags".into(), "+faststart".into()]);
    }
    args.push(output);
    args
}

fn rand_id() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let duration = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default();
    format!("{}", duration.as_millis())
}

fn extract_ffmpeg_error(stderr: &str) -> String {
    for line in stderr.lines().rev() {
        let trimmed = line.trim();
        if trimmed.starts_with("Error")
            || trimmed.contains("Invalid")
            || trimmed.contains("No such file")
            || trimmed.contains("Permission denied")
        {
            return trimmed.to_string();
        }
    }
    if stderr.len() > 500 {
        format!("{}...(截取前500字符)", &stderr[..500])
    } else {
        stderr.to_string()
    }
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TranscodeResult {
    pub success: bool,
    pub output_path: String,
    pub message: String,
}

/// 预览专用转码：将 HEVC/H.265 视频快速转为 H.264（低质量，仅用于浏览器预览）
/// 输入：视频路径 → 输出：H.264 MP4 临时文件路径
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxyVideoResult {
    pub success: bool,
    pub proxy_path: String,
    /// 是否实际执行了转码（false 表示源视频已是 H.264 可直接使用）
    pub was_transcoded: bool,
    pub video_codec: String,
    pub message: String,
}

/// 生成编辑用代理片（原路径模式核心命令）
///
/// 流程：
/// 1. ffprobe 检测源视频编码
/// 2. 若是 H.264 + yuv420p → 直接返回原路径（无需转码）
/// 3. 若是 HEVC / VP9 / 其他不兼容编码 → 转为 H.264 代理片
/// 4. 返回 proxy_path 供前端 <video> 播放
///
/// 代理片参数：
/// - libx264 + yuv420p（WebView2 兼容性最佳）
/// - -g 30 密关键帧（拖动/定位更顺）
/// - preset veryfast + crf 18（质量优先但速度可接受）
/// - aac 128k 音频
#[tauri::command]
fn generate_proxy_video(source_video_path: String) -> Result<ProxyVideoResult, String> {
    let source = PathBuf::from(&source_video_path);
    if !source.exists() {
        return Err(format!("源视频文件不存在: {}", source_video_path));
    }

    // 1. 检测编码
    let codec = detect_video_codec(&source).unwrap_or_else(|| "unknown".to_string());
    let codec_lower = codec.to_lowercase();

    let is_native_compatible = codec_lower == "h264" || codec_lower == "avc";

    // 如果已经是 H.264，直接返回原路径（零成本）
    if is_native_compatible {
        println!(
            "[Tauri] 代理片检测: {} 编码={} ✓ 无需转码",
            source_video_path, codec
        );
        return Ok(ProxyVideoResult {
            success: true,
            proxy_path: source_video_path.clone(),
            was_transcoded: false,
            video_codec: codec,
            message: "H.264 原生兼容，直接使用原文件".to_string(),
        });
    }

    // 2. 需要转码 → 生成代理片到临时目录
    let temp_dir = std::env::temp_dir();
    let id = rand_id();
    let proxy_filename = format!("st_proxy_{}.mp4", id);
    let proxy_path = temp_dir.join(&proxy_filename);

    println!(
        "[Tauri] 生成代理片: {} -> {} (codec={}, 转码中...)",
        source_video_path,
        proxy_path.display(),
        codec
    );

    // 编辑优化型代理片参数：
    // - map 0:v:0 + map 0:a? — 只取第一视频流 + 可选音频流
    // - libx264 + yuv420p — WebView2 100% 兼容
    // - preset veryfast + crf 18 — 质量优先，速度可接受
    // - g 30 — 每30帧一个关键帧，拖动顺滑
    // - movflags +faststart — 支持边下边播
    // - aac -b:a 128k — 标准音频
    let result = Command::new("ffmpeg")
        .args(&[
            "-y",
            "-i",
            &source_video_path,
            "-map",
            "0:v:0",
            "-map",
            "0:a?",
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "18",
            "-pix_fmt",
            "yuv420p",
            "-g",
            "30",
            "-keyint_min",
            "30",
            "-sc_threshold",
            "0",
            "-movflags",
            "+faststart",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            proxy_path.to_str().unwrap_or(""),
        ])
        .output()
        .map_err(|e| format!("执行 FFmpeg 代理片转码失败: {}", e))?;

    if result.status.success() {
        let file_size = fs::metadata(&proxy_path).map(|m| m.len()).unwrap_or(0);
        println!(
            "[Tauri] 代理片生成成功: {} ({:.1}MB)",
            proxy_path.display(),
            file_size as f64 / 1024.0 / 1024.0
        );
        Ok(ProxyVideoResult {
            success: true,
            proxy_path: proxy_path.to_str().unwrap_or("").to_string(),
            was_transcoded: true,
            video_codec: codec.clone(),
            message: format!(
                "{} → H.264 代理片生成完成 ({:.1}MB)",
                codec.to_uppercase(),
                file_size as f64 / 1024.0 / 1024.0
            ),
        })
    } else {
        let stderr = String::from_utf8_lossy(&result.stderr);
        Err(format!("代理片转码失败: {}", extract_ffmpeg_error(&stderr)))
    }
}

#[tauri::command]
fn transcode_for_preview(video_path: String) -> Result<TranscodeResult, String> {
    let path = PathBuf::from(&video_path);
    if !path.exists() {
        return Err(format!("视频文件不存在: {}", video_path));
    }

    // 先检测编码，非 HEVC 直接返回原路径
    let codec = detect_video_codec(&path);
    let is_hevc = codec.as_ref().map_or(false, |c| {
        c.eq_ignore_ascii_case("hevc")
            || c.eq_ignore_ascii_case("h265")
            || c.eq_ignore_ascii_case("libx265")
    });

    if !is_hevc {
        return Ok(TranscodeResult {
            success: true,
            output_path: video_path.clone(),
            message: "无需转码，非 HEVC 编码".to_string(),
        });
    }

    let temp_dir = std::env::temp_dir();
    let id = rand_id();
    let preview_filename = format!("st_preview_{}.mp4", id);
    let preview_path = temp_dir.join(&preview_filename);

    println!(
        "[Tauri] 预览转码 HEVC→H.264: {} -> {}",
        video_path,
        preview_path.display()
    );

    // 低质量快速转码：720p / ultrafast / crf=28，目标 3-5 秒完成
    let result = Command::new("ffmpeg")
        .args(&[
            "-y",
            "-i",
            &video_path,
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast", // 最快速度
            "-crf",
            "28", // 低质量够预览就行
            "-vf",
            "scale=min(1280\\,iw):-2", // 最大 720p
            "-c:a",
            "aac",
            "-b:a",
            "96k", // 低码率音频
            "-movflags",
            "+faststart",
            preview_path.to_str().unwrap_or(""),
        ])
        .output()
        .map_err(|e| format!("执行 FFmpeg 预览转码失败: {}", e))?;

    if result.status.success() {
        println!("[Tauri] 预览转码成功: {}", preview_path.display());
        Ok(TranscodeResult {
            success: true,
            output_path: preview_path.to_str().unwrap_or("").to_string(),
            message: "HEVC 预览转码成功".to_string(),
        })
    } else {
        let stderr = String::from_utf8_lossy(&result.stderr);
        Err(format!("预览转码失败: {}", extract_ffmpeg_error(&stderr)))
    }
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ExtractAudioLocalResult {
    pub audio_path: String,
    pub audio_filename: String,
    pub duration: f64,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ReplaceAudioLocalResult {
    pub success: bool,
    pub output_path: String,
    pub output_filename: String,
    pub message: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct TrimAudioLocalResult {
    pub success: bool,
    pub output_path: String,
    pub output_filename: String,
    pub message: String,
}

/// 本地提取音频：从视频中提取音频流为 AAC
/// 输入：视频本地路径 → 输出：音频临时文件路径
#[tauri::command]
fn extract_audio_local(video_path: String) -> Result<ExtractAudioLocalResult, String> {
    let path = PathBuf::from(&video_path);
    if !path.exists() {
        return Err(format!("视频文件不存在: {}", video_path));
    }

    let temp_dir = std::env::temp_dir();
    let id = rand_id();
    let audio_filename = format!("st_audio_{}.aac", id);
    let audio_temp_path = temp_dir.join(&audio_filename);

    println!(
        "[Tauri] 本地提取音频: {} -> {}",
        video_path,
        audio_temp_path.display()
    );

    let result = Command::new("ffmpeg")
        .args(&[
            "-y",
            "-i",
            &video_path,
            "-vn", // 不处理视频
            "-acodec",
            "aac",
            "-q:a",
            "2", // 高质量 AAC
            audio_temp_path.to_str().unwrap_or(""),
        ])
        .output()
        .map_err(|e| format!("执行 FFmpeg 提取音频失败: {}", e))?;

    if !result.status.success() {
        let stderr = String::from_utf8_lossy(&result.stderr);
        return Err(format!("提取音频失败: {}", extract_ffmpeg_error(&stderr)));
    }

    // 用 ffprobe 获取音频时长
    let duration = get_media_duration(audio_temp_path.to_str().unwrap_or(""));

    Ok(ExtractAudioLocalResult {
        audio_path: audio_temp_path.to_str().unwrap_or("").to_string(),
        audio_filename,
        duration,
    })
}

/// 本地替换音轨：将新音频替换到视频中
/// 输入：视频路径 + 音频路径 → 输出：合成后的视频路径
#[tauri::command]
fn replace_audio_local(
    video_path: String,
    audio_path: String,
    output_path: String,
    output_filename: String,
) -> Result<ReplaceAudioLocalResult, String> {
    let video = canonical_input_file(&video_path, "视频文件")?;
    let audio = canonical_input_file(&audio_path, "音频文件")?;
    let output = prepare_output_path(&output_path, &output_filename)?;
    if output == video || output == audio {
        return Err("输出文件不能覆盖输入视频或音频".to_string());
    }

    println!(
        "[Tauri] 本地替换音轨: {} + {} -> {}",
        video.display(),
        audio.display(),
        output.display()
    );

    let args = vec![
        "-y".to_string(),
        "-i".to_string(),
        video.to_string_lossy().to_string(),
        "-i".to_string(),
        audio.to_string_lossy().to_string(),
        "-map".to_string(),
        "0:v:0".to_string(),
        "-map".to_string(),
        "1:a:0".to_string(),
        "-c:v".to_string(),
        "copy".to_string(),
        "-c:a".to_string(),
        "aac".to_string(),
        "-b:a".to_string(),
        "192k".to_string(),
        "-shortest".to_string(),
        output.to_string_lossy().to_string(),
    ];
    println!(
        "[Tauri] 执行 FFmpeg: ffmpeg {}",
        format_command_for_log(&args)
    );

    let result = Command::new("ffmpeg")
        .args(&args)
        .output()
        .map_err(|e| format!("执行 FFmpeg 替换音轨失败: {}", e))?;

    if !result.status.success() {
        remove_partial_output(&output);
        let stderr = String::from_utf8_lossy(&result.stderr);
        return Err(format!("替换音轨失败: {}", extract_ffmpeg_error(&stderr)));
    }
    verify_nonempty_output(&output)?;

    Ok(ReplaceAudioLocalResult {
        success: true,
        output_path: output.to_string_lossy().to_string(),
        output_filename,
        message: "音轨替换成功".to_string(),
    })
}

/// 从视频中提取指定时间段的音频片段（用于声音克隆参考音频提取）
#[tauri::command]
fn extract_audio_segment(
    video_path: String,
    start_time: f64,
    end_time: f64,
) -> Result<ExtractAudioLocalResult, String> {
    let path = PathBuf::from(&video_path);
    if !path.exists() {
        return Err(format!("视频文件不存在: {}", video_path));
    }

    let duration = end_time - start_time;
    if duration <= 0.0 {
        return Err(format!("无效的时间范围: {} - {}", start_time, end_time));
    }

    let temp_dir = std::env::temp_dir();
    let id = rand_id();
    let audio_filename = format!("st_segment_{}.aac", id);
    let audio_temp_path = temp_dir.join(&audio_filename);

    println!(
        "[Tauri] 提取音频片段: {} [{}s - {}s] -> {}",
        video_path,
        start_time,
        end_time,
        audio_temp_path.display()
    );

    let start_str = format!("{:.3}", start_time);
    let dur_str = format!("{:.3}", duration);

    let result = Command::new("ffmpeg")
        .args(&[
            "-y",
            "-ss",
            &start_str,
            "-i",
            &video_path,
            "-t",
            &dur_str,
            "-vn",
            "-acodec",
            "aac",
            "-q:a",
            "2",
            audio_temp_path.to_str().unwrap_or(""),
        ])
        .output()
        .map_err(|e| format!("执行 FFmpeg 提取音频段失败: {}", e))?;

    if !result.status.success() {
        let stderr = String::from_utf8_lossy(&result.stderr);
        return Err(format!("提取音频段失败: {}", extract_ffmpeg_error(&stderr)));
    }

    let actual_duration = get_media_duration(audio_temp_path.to_str().unwrap_or(""));

    Ok(ExtractAudioLocalResult {
        audio_path: audio_temp_path.to_str().unwrap_or("").to_string(),
        audio_filename,
        duration: actual_duration,
    })
}

/// 本地裁剪音频：截取指定时间段的音频
/// 输入：音频路径 + 起止时间 → 输出：裁剪后的音频路径
#[tauri::command]
fn trim_audio_local(
    audio_path: String,
    start_time: f64,
    end_time: f64,
) -> Result<TrimAudioLocalResult, String> {
    let audio = PathBuf::from(&audio_path);
    if !audio.exists() {
        return Err(format!("音频文件不存在: {}", audio_path));
    }

    let temp_dir = std::env::temp_dir();
    let id = rand_id();
    let ext = audio.extension().and_then(|e| e.to_str()).unwrap_or("aac");
    let output_filename = format!("st_trimmed_{}.{}", id, ext);
    let output_full = temp_dir.join(&output_filename);

    let start_str = format!("{:.3}", start_time);

    println!(
        "[Tauri] 本地裁剪音频: {} [{}s - {}s]",
        audio_path, start_time, end_time
    );

    let mut args = vec![
        "-y".to_string(),
        "-i".to_string(),
        audio_path.clone(),
        "-ss".to_string(),
        start_str,
    ];

    // end_time > 0 时添加 -to 参数
    if end_time > 0.0 {
        args.push("-to".to_string());
        args.push(format!("{:.3}", end_time));
    }

    args.push("-c".to_string());
    args.push("copy".to_string());
    args.push(output_full.to_str().unwrap_or("").to_string());

    let result = Command::new("ffmpeg")
        .args(&args)
        .output()
        .map_err(|e| format!("执行 FFmpeg 裁剪音频失败: {}", e))?;

    if !result.status.success() {
        let stderr = String::from_utf8_lossy(&result.stderr);
        return Err(format!("裁剪音频失败: {}", extract_ffmpeg_error(&stderr)));
    }

    Ok(TrimAudioLocalResult {
        success: true,
        output_path: output_full.to_str().unwrap_or("").to_string(),
        output_filename,
        message: "音频裁剪成功".to_string(),
    })
}

/// 辅助函数：用 ffprobe 获取媒体时长
fn get_media_duration(path: &str) -> f64 {
    let result = Command::new("ffprobe")
        .args(&[
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            path,
        ])
        .output();

    match result {
        Ok(output) if output.status.success() => {
            let s = String::from_utf8_lossy(&output.stdout).trim().to_string();
            s.parse().unwrap_or(0.0)
        }
        _ => 0.0,
    }
}

/// 辅助函数：用 ffprobe 检测视频编码格式
fn detect_video_codec(video_path: &PathBuf) -> Option<String> {
    let result = Command::new("ffprobe")
        .args(&[
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=codec_name",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            video_path.to_str().unwrap_or(""),
        ])
        .output();

    match result {
        Ok(output) if output.status.success() => {
            let codec = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if codec.is_empty() {
                None
            } else {
                Some(codec)
            }
        }
        _ => None,
    }
}

#[tauri::command]
fn transcode_video(input_path: String, output_path: String) -> Result<TranscodeResult, String> {
    let input = canonical_input_file(&input_path, "输入视频")?;
    let output = prepare_full_output_path(&output_path)?;
    if input == output {
        return Err("输出文件不能覆盖输入视频".to_string());
    }

    println!(
        "[Tauri] 开始转码视频: {} -> {}",
        input.display(),
        output.display()
    );
    let args = vec![
        "-y".to_string(),
        "-i".to_string(),
        input.to_string_lossy().to_string(),
        "-map".to_string(),
        "0:v:0".to_string(),
        "-map".to_string(),
        "0:a?".to_string(),
        "-c:v".to_string(),
        "libx264".to_string(),
        "-preset".to_string(),
        "fast".to_string(),
        "-crf".to_string(),
        "23".to_string(),
        "-pix_fmt".to_string(),
        "yuv420p".to_string(),
        "-c:a".to_string(),
        "aac".to_string(),
        "-b:a".to_string(),
        "192k".to_string(),
        "-movflags".to_string(),
        "+faststart".to_string(),
        output.to_string_lossy().to_string(),
    ];

    let result = Command::new("ffmpeg")
        .args(&args)
        .output()
        .map_err(|e| format!("执行 FFmpeg 转码失败: {}", e))?;

    if !result.status.success() {
        remove_partial_output(&output);
        let stderr = String::from_utf8_lossy(&result.stderr);
        return Err(format!("视频转码失败: {}", extract_ffmpeg_error(&stderr)));
    }
    verify_nonempty_output(&output)?;

    Ok(TranscodeResult {
        success: true,
        output_path: output.to_string_lossy().to_string(),
        message: "视频转码成功".to_string(),
    })
}

/// 保存 SRT 字幕文件到用户选择的目录
#[tauri::command]
fn save_srt_file(target_dir: String, filename: String, content: String) -> Result<String, String> {
    let file_path = prepare_output_path(&target_dir, &filename)?;
    fs::write(&file_path, content.as_bytes())
        .map_err(|e| format!("写入字幕文件失败 {}: {}", file_path.display(), e))?;
    verify_nonempty_output(&file_path)?;
    Ok(file_path.to_string_lossy().to_string())
}

// ============ 项目文件持久化 ============

/// 项目数据结构（用于文件系统持久化）
#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ProjectFileData {
    pub project_id: String,
    pub video_name: String,
    pub video_url: String,
    pub source_video_path: Option<String>,
    pub audio_path: Option<String>,
    pub subtitles: serde_json::Value,
    pub transcript_status: String,
    pub translation_status: String,
    pub target_language: String,
    pub subtitle_style: serde_json::Value,
    pub logo_overlay: serde_json::Value,
    pub saved_at: String,
}

/// 保存项目数据到文件系统（视频同目录的 .subtitle-tool 文件夹）
#[tauri::command]
fn save_project_to_file(
    project_id: String,
    video_path: String,
    project_data: String,
) -> Result<String, String> {
    use chrono::Local;
    use std::io::Write;

    // 确定存储目录：视频同目录的 .subtitle-tool 文件夹
    let video_dir = PathBuf::from(&video_path);
    let base_dir = match video_dir.parent() {
        Some(parent) if !parent.as_os_str().is_empty() => parent.to_path_buf(),
        _ => std::env::current_dir().map_err(|e| format!("获取当前目录失败: {}", e))?,
    };
    let tool_dir = base_dir.join(".subtitle-tool");

    // 创建目录（如果不存在）
    if !tool_dir.exists() {
        std::fs::create_dir_all(&tool_dir).map_err(|e| format!("创建项目目录失败: {}", e))?;
    }

    // 生成文件名：{project_id}.json
    let file_path = tool_dir.join(format!("{}.json", project_id));

    // 写入文件
    let mut file =
        std::fs::File::create(&file_path).map_err(|e| format!("创建项目文件失败: {}", e))?;
    file.write_all(project_data.as_bytes())
        .map_err(|e| format!("写入项目文件失败: {}", e))?;

    // 同时保存一份 SRT 字幕文件（方便直接使用）
    if let Ok(data) = serde_json::from_str::<ProjectFileData>(&project_data) {
        if let Some(subtitles) = data.subtitles.as_array() {
            let srt_content = generate_srt_from_json(subtitles);
            let srt_path = tool_dir.join(format!("{}.srt", project_id));
            let srt_file = std::fs::File::create(&srt_path).ok();
            if let Some(mut f) = srt_file {
                let _ = f.write_all(srt_content.as_bytes());
            }
        }
    }

    let timestamp = Local::now().format("%Y-%m-%d %H:%M:%S").to_string();
    println!(
        "[项目保存] 项目已保存到文件系统: {} ({})",
        file_path.display(),
        timestamp
    );

    Ok(file_path.to_string_lossy().to_string())
}

/// 从文件系统加载项目数据
#[tauri::command]
fn load_project_from_file(project_id: String, video_path: String) -> Result<String, String> {
    // 确定文件路径
    let video_dir = PathBuf::from(&video_path);
    let base_dir = match video_dir.parent() {
        Some(parent) if !parent.as_os_str().is_empty() => parent.to_path_buf(),
        _ => std::env::current_dir().map_err(|e| format!("获取当前目录失败: {}", e))?,
    };
    let file_path = base_dir
        .join(".subtitle-tool")
        .join(format!("{}.json", project_id));

    if !file_path.exists() {
        return Err(format!("项目文件不存在: {}", file_path.display()));
    }

    let content =
        std::fs::read_to_string(&file_path).map_err(|e| format!("读取项目文件失败: {}", e))?;
    println!("[项目加载] 项目已从文件系统加载: {}", file_path.display());

    Ok(content)
}

/// 列出指定目录下所有保存的项目
#[tauri::command]
fn list_saved_projects(video_path: String) -> Result<Vec<String>, String> {
    let video_dir = PathBuf::from(&video_path);
    let base_dir = match video_dir.parent() {
        Some(parent) if !parent.as_os_str().is_empty() => parent.to_path_buf(),
        _ => std::env::current_dir().map_err(|e| format!("获取当前目录失败: {}", e))?,
    };
    let tool_dir = base_dir.join(".subtitle-tool");

    if !tool_dir.exists() {
        return Ok(vec![]);
    }

    let mut projects = vec![];
    for entry in std::fs::read_dir(&tool_dir).map_err(|e| format!("读取目录失败: {}", e))? {
        let entry = entry.map_err(|e| format!("读取条目失败: {}", e))?;
        let path = entry.path();
        if path.extension().and_then(|s| s.to_str()) == Some("json") {
            if let Some(filename) = path.file_stem().and_then(|s| s.to_str()) {
                projects.push(filename.to_string());
            }
        }
    }

    Ok(projects)
}

/// 从字幕 JSON 数组生成 SRT 内容
fn generate_srt_from_json(subtitles: &[serde_json::Value]) -> String {
    let mut srt = String::new();
    for (i, sub) in subtitles.iter().enumerate() {
        let start = sub.get("startTime").and_then(|v| v.as_f64()).unwrap_or(0.0);
        let end = sub.get("endTime").and_then(|v| v.as_f64()).unwrap_or(0.0);
        let text = sub
            .get("translatedText")
            .and_then(|v| v.as_str())
            .or_else(|| sub.get("sourceText").and_then(|v| v.as_str()))
            .unwrap_or("");

        let start_time = format_time_srt(start);
        let end_time = format_time_srt(end);

        srt.push_str(&format!(
            "{}\n{} --> {}\n{}\n\n",
            i + 1,
            start_time,
            end_time,
            text
        ));
    }
    srt
}

/// 将秒数转换为 SRT 时间格式 (HH:MM:SS,mmm)
fn format_time_srt(seconds: f64) -> String {
    let hours = (seconds / 3600.0).floor() as i64;
    let minutes = ((seconds % 3600.0) / 60.0).floor() as i64;
    let secs = (seconds % 60.0).floor() as i64;
    let millis = ((seconds % 1.0) * 1000.0).round() as i64;
    format!("{:02}:{:02}:{:02},{:03}", hours, minutes, secs, millis)
}

/// 用系统文件管理器打开文件夹
#[tauri::command]
fn open_folder(path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        Command::new("explorer")
            .args(["/select,", &path])
            .spawn()
            .map_err(|e| format!("打开文件夹失败: {}", e))?;
    }
    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .args(["-R", &path])
            .spawn()
            .map_err(|e| format!("打开文件夹失败: {}", e))?;
    }
    #[cfg(target_os = "linux")]
    {
        Command::new("xdg-open")
            .args([&path])
            .spawn()
            .map_err(|e| format!("打开文件夹失败: {}", e))?;
    }
    Ok(())
}

/// 合成最终视频：烧录字幕 + 替换音轨 → 输出到视频同目录
/// audio_path: TTS 合成的完整音频文件路径（可为空，为空则不替换音轨）
#[tauri::command]
fn compose_video(
    source_video_path: String,
    srt_content: String,
    audio_path: String,
    output_filename: String,
) -> Result<ExportResult, String> {
    let source = PathBuf::from(&source_video_path);
    if !source.exists() {
        return Err(format!("视频文件不存在: {}", source_video_path));
    }

    // 输出到视频同目录
    let output_dir = source.parent().unwrap_or(&source).to_path_buf();
    let output_full = output_dir.join(&output_filename);

    // 保存 SRT 到临时文件
    let temp_dir = std::env::temp_dir();
    let srt_temp = temp_dir.join(format!("st_compose_{}.srt", rand_id()));
    fs::write(&srt_temp, &srt_content).map_err(|e| format!("写入字幕文件失败: {}", e))?;

    println!(
        "[Tauri] 合成视频: {} -> {}",
        source_video_path,
        output_full.display()
    );
    println!("[Tauri] 字幕临时文件: {}", srt_temp.display());
    println!(
        "[Tauri] 音频文件: {}",
        if audio_path.is_empty() {
            "无（保留原音轨）".to_string()
        } else {
            audio_path.clone()
        }
    );

    let result = if !audio_path.is_empty() {
        let audio = PathBuf::from(&audio_path);
        if !audio.exists() {
            fs::remove_file(&srt_temp).ok();
            return Err(format!("音频文件不存在: {}", audio_path));
        }
        // 烧录字幕 + 替换音轨
        // FFmpeg: -i video -i audio -vf subtitles=srt -c:v libx264 -c:a aac -map 0:v -map 1:a
        let srt_str = srt_temp.to_str().unwrap_or("").to_string();
        // FFmpeg subtitles 滤镜路径转义规则（Windows）：
        // 1. 反斜杠 → 正斜杠
        // 2. 冒号必须双重转义 C: → C\\: （FFmpeg filtergraph 两层解析，需要 \\\\ 传递 \\ 给 libass）
        // 3. 不能用单引号包裹（Command::new 列表模式单引号是字面量）
        let srt_escaped = if cfg!(windows) {
            srt_str.replace('\\', "/").replace(':', "\\\\:")
        } else {
            srt_str.clone()
        };

        eprintln!("[Tauri FFmpeg] SRT 原始路径: {}", srt_str);
        eprintln!("[Tauri FFmpeg] SRT 转义路径: {}", srt_escaped);
        eprintln!("[Tauri FFmpeg] FFmpeg 字幕滤镜: subtitles={}", srt_escaped);
        eprintln!("[Tauri FFmpeg] SRT 文件是否存在: {}", srt_temp.exists());

        Command::new("ffmpeg")
            .args(&[
                "-y",
                "-i",
                &source_video_path,
                "-i",
                &audio_path,
                "-vf",
                &format!("subtitles={}", srt_escaped),
                "-c:v",
                "libx264",
                "-preset",
                "medium",
                "-crf",
                "23",
                "-c:a",
                "aac",
                "-b:a",
                "128k",
                "-map",
                "0:v:0",
                "-map",
                "1:a:0",
                "-shortest",
                output_full.to_str().unwrap_or(""),
            ])
            .output()
            .map_err(|e| format!("执行 FFmpeg 失败: {}", e))?
    } else {
        // 只烧录字幕，保留原音轨
        let srt_str = srt_temp.to_str().unwrap_or("").to_string();
        // FFmpeg subtitles 滤镜路径转义规则（Windows）：
        // 1. 反斜杠 → 正斜杠
        // 2. 冒号必须双重转义 C: → C\\: （FFmpeg filtergraph 两层解析，需要 \\\\ 传递 \\ 给 libass）
        // 3. 不能用单引号包裹（Command::new 列表模式单引号是字面量）
        let srt_escaped = if cfg!(windows) {
            srt_str.replace('\\', "/").replace(':', "\\\\:")
        } else {
            srt_str.clone()
        };

        eprintln!("[Tauri FFmpeg] SRT 原始路径: {}", srt_str);
        eprintln!("[Tauri FFmpeg] SRT 转义路径: {}", srt_escaped);
        eprintln!("[Tauri FFmpeg] FFmpeg 字幕滤镜: subtitles={}", srt_escaped);
        eprintln!("[Tauri FFmpeg] SRT 文件是否存在: {}", srt_temp.exists());

        Command::new("ffmpeg")
            .args(&[
                "-y",
                "-i",
                &source_video_path,
                "-vf",
                &format!("subtitles={}", srt_escaped),
                "-c:v",
                "libx264",
                "-preset",
                "medium",
                "-crf",
                "23",
                "-c:a",
                "copy",
                output_full.to_str().unwrap_or(""),
            ])
            .output()
            .map_err(|e| format!("执行 FFmpeg 失败: {}", e))?
    };

    // 清理临时 SRT
    fs::remove_file(&srt_temp).ok();

    if result.status.success() {
        Ok(ExportResult {
            success: true,
            output_path: output_full.to_str().unwrap_or("").to_string(),
            output_filename,
            message: "视频合成成功".to_string(),
        })
    } else {
        let stderr = String::from_utf8_lossy(&result.stderr);
        Err(format!("视频合成失败: {}", extract_ffmpeg_error(&stderr)))
    }
}

#[derive(Serialize)]
struct DouyinImportResult {
    file_path: String,
    title: String,
    video_id: String,
}

#[tauri::command]
fn import_douyin_video(url: String) -> Result<DouyinImportResult, String> {
    let temp_dir = std::env::temp_dir().join("subtitle-tool-douyin");
    fs::create_dir_all(&temp_dir).map_err(|e| format!("创建临时目录失败: {}", e))?;

    let video_id = format!("dy_{}", chrono::Utc::now().timestamp());
    let output_path = temp_dir.join(format!("{}.mp4", video_id));

    let result = Command::new("ffmpeg")
        .args(&[
            "-y",
            "-user_agent",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
            "-i",
            &url,
            "-c",
            "copy",
            output_path.to_str().unwrap_or(""),
        ])
        .output()
        .map_err(|e| format!("FFmpeg 执行失败: {}", e))?;

    if !result.status.success() {
        let stderr = String::from_utf8_lossy(&result.stderr);
        return Err(format!(
            "抖音视频下载失败: {}",
            extract_ffmpeg_error(&stderr)
        ));
    }

    Ok(DouyinImportResult {
        file_path: output_path.to_str().unwrap_or("").to_string(),
        title: video_id.clone(),
        video_id,
    })
}

#[derive(Serialize, Deserialize)]
struct PexelsVideoFile {
    id: i64,
    quality: String,
    file_type: String,
    width: i64,
    height: i64,
    link: String,
}

#[derive(Serialize, Deserialize)]
struct PexelsMediaItem {
    id: i64,
    #[serde(rename = "type")]
    media_type: String,
    url: String,
    image: String,
    duration: f64,
    width: i64,
    height: i64,
    user: PexelsUser,
    video_files: Option<Vec<PexelsVideoFile>>,
    #[serde(rename = "image_small")]
    image_small: Option<String>,
    #[serde(rename = "image_medium")]
    image_medium: Option<String>,
    #[serde(rename = "image_large")]
    image_large: Option<String>,
    #[serde(rename = "image_original")]
    image_original: Option<String>,
}

#[derive(Serialize, Deserialize)]
struct PexelsUser {
    name: String,
}

#[derive(Serialize)]
struct PexelsSearchResult {
    success: bool,
    data: Vec<serde_json::Value>,
    total_results: i64,
    page: i64,
    per_page: i64,
    has_next: bool,
}

#[tauri::command]
fn search_pexels(
    query: String,
    search_type: String,
    page: i64,
    per_page: i64,
) -> Result<PexelsSearchResult, String> {
    let api_key = std::env::var("PEXELS_API_KEY").unwrap_or_default();
    if api_key.is_empty() {
        return Err("未配置 PEXELS_API_KEY 环境变量".to_string());
    }

    let base_url = if search_type == "video" {
        "https://api.pexels.com/videos/search"
    } else {
        "https://api.pexels.com/v1/search"
    };

    let url = format!(
        "{}?query={}&per_page={}&page={}&orientation=landscape",
        base_url,
        urlencoding::encode(&query),
        per_page,
        page
    );

    let output = Command::new("curl")
        .args(&["-s", "-H", &format!("Authorization: {}", api_key), &url])
        .output()
        .map_err(|e| format!("curl 执行失败: {}", e))?;

    if !output.status.success() {
        return Err("Pexels API 请求失败".to_string());
    }

    let body = String::from_utf8_lossy(&output.stdout);
    let json: serde_json::Value =
        serde_json::from_str(&body).map_err(|e| format!("解析 Pexels 响应失败: {}", e))?;

    let total_results = json
        .get("total_results")
        .and_then(|v| v.as_i64())
        .unwrap_or(0);
    let items = if search_type == "video" {
        json.get("videos")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default()
    } else {
        json.get("photos")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default()
    };

    let mapped: Vec<serde_json::Value> = items.iter().map(|item| {
        if search_type == "video" {
            let video_files: Vec<serde_json::Value> = item.get("video_files")
                .and_then(|v| v.as_array())
                .map(|arr| arr.iter().map(|vf| {
                    serde_json::json!({
                        "id": vf.get("id").and_then(|v| v.as_i64()).unwrap_or(0),
                        "quality": vf.get("quality").and_then(|v| v.as_str()).unwrap_or("sd"),
                        "file_type": vf.get("file_type").and_then(|v| v.as_str()).unwrap_or(""),
                        "width": vf.get("width").and_then(|v| v.as_i64()).unwrap_or(0),
                        "height": vf.get("height").and_then(|v| v.as_i64()).unwrap_or(0),
                        "link": vf.get("link").and_then(|v| v.as_str()).unwrap_or(""),
                    })
                }).collect()).unwrap_or_default();

            serde_json::json!({
                "id": item.get("id").and_then(|v| v.as_i64()).unwrap_or(0),
                "type": "video",
                "url": item.get("url").and_then(|v| v.as_str()).unwrap_or(""),
                "image": item.get("image").and_then(|v| v.as_str()).unwrap_or(""),
                "duration": item.get("duration").and_then(|v| v.as_f64()).unwrap_or(0.0),
                "width": item.get("width").and_then(|v| v.as_i64()).unwrap_or(0),
                "height": item.get("height").and_then(|v| v.as_i64()).unwrap_or(0),
                "user": item.get("user").and_then(|v| v.get("name")).and_then(|v| v.as_str()).unwrap_or(""),
                "video_files": video_files,
            })
        } else {
            serde_json::json!({
                "id": item.get("id").and_then(|v| v.as_i64()).unwrap_or(0),
                "type": "photo",
                "url": item.get("url").and_then(|v| v.as_str()).unwrap_or(""),
                "image": item.get("src").and_then(|v| v.get("medium")).and_then(|v| v.as_str()).unwrap_or(""),
                "duration": 0,
                "width": item.get("width").and_then(|v| v.as_i64()).unwrap_or(0),
                "height": item.get("height").and_then(|v| v.as_i64()).unwrap_or(0),
                "user": item.get("photographer").and_then(|v| v.as_str()).unwrap_or(""),
                "image_small": item.get("src").and_then(|v| v.get("tiny")).and_then(|v| v.as_str()),
                "image_medium": item.get("src").and_then(|v| v.get("medium")).and_then(|v| v.as_str()),
                "image_large": item.get("src").and_then(|v| v.get("large")).and_then(|v| v.as_str()),
                "image_original": item.get("src").and_then(|v| v.get("original")).and_then(|v| v.as_str()),
            })
        }
    }).collect();

    Ok(PexelsSearchResult {
        success: true,
        data: mapped,
        total_results,
        page,
        per_page,
        has_next: (page * per_page) < total_results,
    })
}

#[cfg(test)]
mod ffmpeg_export_tests {
    use super::*;

    #[test]
    fn ffmpeg_arguments_keep_paths_unquoted() {
        let video = PathBuf::from("C:/Media Files/source video.mp4");
        let subtitle = PathBuf::from("C:/Temp Files/sub title.srt");
        let output = PathBuf::from("C:/Output Files/final video.mp4");
        let args = build_ffmpeg_args(&video, &subtitle, &output, "soft", "mp4", Some("h264"));

        assert!(args.contains(&video.to_string_lossy().to_string()));
        assert!(args.contains(&subtitle.to_string_lossy().to_string()));
        assert!(args.contains(&output.to_string_lossy().to_string()));
        assert!(!args
            .iter()
            .any(|arg| arg.starts_with('"') || arg.ends_with('"')));
    }

    #[test]
    fn output_filename_rejects_directory_traversal() {
        assert!(validate_output_filename("../escape.mp4").is_err());
        assert!(validate_output_filename("nested/output.mp4").is_err());
        assert!(validate_output_filename("safe-output.mp4").is_ok());
    }

    #[test]
    fn source_cleanup_requires_managed_temp_prefix() {
        let temp = std::env::temp_dir();
        assert!(is_managed_temp_file(&temp.join("st_video_test.mp4")));
        assert!(is_managed_temp_file(&temp.join("subtitle-tool-video.mp4")));
        assert!(!is_managed_temp_file(&temp.join("customer-original.mp4")));
    }

    #[test]
    fn subtitle_filter_escapes_windows_drive_and_preserves_spaces() {
        let filter = escape_subtitle_filter_path(Path::new("C:\\Users\\Test User\\caption.srt"));
        assert!(filter.contains("C\\:/Users/Test User/caption.srt"));
        assert!(filter.starts_with("subtitles=filename='"));
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_os::init())
        .invoke_handler(tauri::generate_handler![
            asr::transcribe_local_audio,
            check_ffmpeg,
            check_file_exists,
            get_temp_dir,
            get_temp_file_path,
            write_temp_file,
            read_temp_file,
            cleanup_temp_file,
            export_video,
            get_video_info,
            extract_audio_local,
            extract_audio_segment,
            replace_audio_local,
            trim_audio_local,
            transcode_video,
            transcode_for_preview,
            generate_proxy_video,
            save_srt_file,
            open_folder,
            compose_video,
            save_project_to_file,
            load_project_from_file,
            list_saved_projects,
            import_douyin_video,
            search_pexels,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
