use reqwest::blocking::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};
use std::env;
use std::fs::{self, OpenOptions};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager, State};

const DEFAULT_STARTUP_TIMEOUT_SECONDS: u64 = 60;
const MAX_STARTUP_TIMEOUT_SECONDS: u64 = 300;
const HEALTH_POLL_INTERVAL_MS: u64 = 250;
const HEALTH_REQUEST_TIMEOUT_MS: u64 = 1_500;
const RUNTIME_MANIFEST_FILE: &str = "runtime-manifest.json";

#[derive(Clone, Debug)]
struct ServiceSpec {
    id: &'static str,
    display_name: &'static str,
    script: &'static str,
    port: u16,
    health_path: &'static str,
    required: bool,
}

fn service_specs() -> Vec<ServiceSpec> {
    vec![
        ServiceSpec {
            id: "whisper",
            display_name: "Whisper ASR",
            script: "whisper_api.py",
            port: 19002,
            health_path: "/health",
            required: true,
        },
        ServiceSpec {
            id: "backend",
            display_name: "Local Backend",
            script: "backend_api.py",
            port: 19003,
            health_path: "/",
            required: true,
        },
        ServiceSpec {
            id: "translate",
            display_name: "Translation",
            script: "translate_api.py",
            port: 19004,
            health_path: "/health",
            required: false,
        },
        ServiceSpec {
            id: "tts",
            display_name: "TTS",
            script: "tts_api.py",
            port: 19005,
            health_path: "/health",
            required: false,
        },
        ServiceSpec {
            id: "speaker",
            display_name: "Speaker Diarization",
            script: "speaker_diarization.py",
            port: 19006,
            health_path: "/health",
            required: false,
        },
    ]
}

impl ServiceSpec {
    fn health_url(&self) -> String {
        format!("http://127.0.0.1:{}{}", self.port, self.health_path)
    }
}

#[derive(Debug)]
struct ManagedProcess {
    child: Child,
    started_at_epoch_seconds: u64,
}

#[derive(Default, Debug)]
struct RuntimeInner {
    runtime_root: Option<PathBuf>,
    python_executable: Option<PathBuf>,
    processes: BTreeMap<String, ManagedProcess>,
    last_errors: BTreeMap<String, String>,
}

#[derive(Default, Debug)]
pub struct RuntimeSupervisor {
    inner: Mutex<RuntimeInner>,
}

impl Drop for RuntimeSupervisor {
    fn drop(&mut self) {
        let Ok(inner) = self.inner.get_mut() else {
            return;
        };
        for process in inner.processes.values_mut() {
            let _ = process.child.kill();
            let _ = process.child.wait();
        }
        inner.processes.clear();
    }
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeStartRequest {
    pub service_ids: Option<Vec<String>>,
    pub startup_timeout_seconds: Option<u64>,
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeStopRequest {
    pub service_ids: Option<Vec<String>>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeRestartRequest {
    pub service_id: String,
    pub startup_timeout_seconds: Option<u64>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeReport {
    pub runtime_root: Option<String>,
    pub python_executable: Option<String>,
    pub log_directory: String,
    pub required_ready: bool,
    pub services: Vec<ServiceRuntimeStatus>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServiceRuntimeStatus {
    pub id: String,
    pub display_name: String,
    pub script: String,
    pub port: u16,
    pub health_url: String,
    pub required: bool,
    pub process_state: String,
    pub pid: Option<u32>,
    pub started_at_epoch_seconds: Option<u64>,
    pub reachable: bool,
    pub http_status: Option<u16>,
    pub capability_ready: Option<bool>,
    pub capability_status: Option<String>,
    pub last_error: Option<String>,
}

#[derive(Clone, Debug)]
struct HealthProbe {
    reachable: bool,
    http_status: Option<u16>,
    capability_ready: Option<bool>,
    capability_status: Option<String>,
    error: Option<String>,
}

#[derive(Clone, Debug, Deserialize)]
struct RuntimeBundleManifest {
    schema_version: u32,
    bundle_version: String,
    platform: String,
    python_executable: String,
    ffmpeg_executable: String,
    ffprobe_executable: String,
    model_root: String,
    service_scripts: BTreeMap<String, String>,
    files: Vec<RuntimeManifestFile>,
}

#[derive(Clone, Debug, Deserialize)]
struct RuntimeManifestFile {
    path: String,
    size: u64,
    sha256: String,
}

impl RuntimeSupervisor {
    fn start(
        &self,
        app: &AppHandle,
        request: RuntimeStartRequest,
    ) -> Result<RuntimeReport, String> {
        let specs = selected_specs(request.service_ids.as_deref())?;
        let runtime_root = resolve_runtime_root(app)?;
        let manifest = load_runtime_manifest(&runtime_root)?;
        let python = resolve_python_executable(&runtime_root, manifest.as_ref())?;
        let timeout = Duration::from_secs(
            request
                .startup_timeout_seconds
                .unwrap_or(DEFAULT_STARTUP_TIMEOUT_SECONDS)
                .clamp(1, MAX_STARTUP_TIMEOUT_SECONDS),
        );

        {
            let mut inner = self
                .inner
                .lock()
                .map_err(|_| "运行时进程状态锁已损坏".to_string())?;
            inner.runtime_root = Some(runtime_root.clone());
            inner.python_executable = Some(python.clone());
        }

        for spec in &specs {
            if let Err(error) = self.start_service(&runtime_root, &python, spec, timeout) {
                self.record_error(spec.id, error);
            }
        }

        self.status()
    }

    fn start_service(
        &self,
        runtime_root: &Path,
        python: &Path,
        spec: &ServiceSpec,
        timeout: Duration,
    ) -> Result<(), String> {
        let existing_probe = probe_service(spec);
        if existing_probe.reachable {
            self.clear_error(spec.id);
            return Ok(());
        }

        self.remove_exited_process(spec.id)?;
        {
            let mut inner = self
                .inner
                .lock()
                .map_err(|_| "运行时进程状态锁已损坏".to_string())?;
            if let Some(process) = inner.processes.get_mut(spec.id) {
                if process
                    .child
                    .try_wait()
                    .map_err(|error| format!("读取 {} 进程状态失败: {}", spec.id, error))?
                    .is_none()
                {
                    return Ok(());
                }
            }
        }

        let canonical_root = fs::canonicalize(runtime_root).map_err(|error| {
            format!(
                "解析运行时目录失败 {}: {}",
                runtime_root.display(),
                error
            )
        })?;
        let manifest = load_runtime_manifest(&canonical_root)?;
        let script = resolve_service_script(&canonical_root, spec, manifest.as_ref())?;

        let log_dir = runtime_log_dir();
        fs::create_dir_all(&log_dir)
            .map_err(|error| format!("创建运行时日志目录失败 {}: {}", log_dir.display(), error))?;
        let stdout_path = log_dir.join(format!("{}.stdout.log", spec.id));
        let stderr_path = log_dir.join(format!("{}.stderr.log", spec.id));
        let stdout = OpenOptions::new()
            .create(true)
            .append(true)
            .open(&stdout_path)
            .map_err(|error| format!("打开服务日志失败 {}: {}", stdout_path.display(), error))?;
        let stderr = OpenOptions::new()
            .create(true)
            .append(true)
            .open(&stderr_path)
            .map_err(|error| format!("打开服务日志失败 {}: {}", stderr_path.display(), error))?;

        let mut command = Command::new(python);
        command
            .arg(&script)
            .current_dir(&canonical_root)
            .env("PYTHONUTF8", "1")
            .env("PYTHONUNBUFFERED", "1")
            .stdin(Stdio::null())
            .stdout(Stdio::from(stdout))
            .stderr(Stdio::from(stderr));
        configure_runtime_environment(&mut command, &canonical_root, manifest.as_ref())?;
        configure_background_process(&mut command);

        let child = command.spawn().map_err(|error| {
            format!(
                "启动 {} 失败，Python={}，脚本={}: {}",
                spec.display_name,
                python.display(),
                script.display(),
                error
            )
        })?;
        let pid = child.id();
        {
            let mut inner = self
                .inner
                .lock()
                .map_err(|_| "运行时进程状态锁已损坏".to_string())?;
            inner.processes.insert(
                spec.id.to_string(),
                ManagedProcess {
                    child,
                    started_at_epoch_seconds: epoch_seconds(),
                },
            );
            inner.last_errors.remove(spec.id);
        }

        let deadline = Instant::now() + timeout;
        loop {
            let probe = probe_service(spec);
            if probe.reachable {
                return Ok(());
            }

            if let Some(exit_code) = self.process_exit_code(spec.id)? {
                let error = format!(
                    "{} 进程在探活前退出，PID={}，退出码={}；日志目录={}",
                    spec.display_name,
                    pid,
                    exit_code,
                    runtime_log_dir().display()
                );
                self.remove_process(spec.id)?;
                return Err(error);
            }

            if Instant::now() >= deadline {
                self.kill_process(spec.id)?;
                return Err(format!(
                    "{} 在 {} 秒内未通过 HTTP 探活；地址={}；日志目录={}",
                    spec.display_name,
                    timeout.as_secs(),
                    spec.health_url(),
                    runtime_log_dir().display()
                ));
            }
            thread::sleep(Duration::from_millis(HEALTH_POLL_INTERVAL_MS));
        }
    }

    fn stop(&self, request: RuntimeStopRequest) -> Result<RuntimeReport, String> {
        let specs = selected_specs(request.service_ids.as_deref())?;
        for spec in specs {
            if let Err(error) = self.kill_process(spec.id) {
                self.record_error(spec.id, error);
            }
        }
        self.status()
    }

    fn restart(
        &self,
        app: &AppHandle,
        request: RuntimeRestartRequest,
    ) -> Result<RuntimeReport, String> {
        let spec = service_specs()
            .into_iter()
            .find(|spec| spec.id == request.service_id.trim())
            .ok_or_else(|| format!("未知服务 ID: {}", request.service_id))?;
        self.kill_process(spec.id)?;

        let runtime_root = resolve_runtime_root(app)?;
        let manifest = load_runtime_manifest(&runtime_root)?;
        let python = resolve_python_executable(&runtime_root, manifest.as_ref())?;
        let timeout = Duration::from_secs(
            request
                .startup_timeout_seconds
                .unwrap_or(DEFAULT_STARTUP_TIMEOUT_SECONDS)
                .clamp(1, MAX_STARTUP_TIMEOUT_SECONDS),
        );
        self.start_service(&runtime_root, &python, &spec, timeout)?;
        self.status()
    }

    fn status(&self) -> Result<RuntimeReport, String> {
        let specs = service_specs();
        let mut services = Vec::with_capacity(specs.len());

        for spec in &specs {
            let probe = probe_service(spec);
            let (mut process_state, pid, started_at, last_error) = {
                let mut inner = self
                    .inner
                    .lock()
                    .map_err(|_| "运行时进程状态锁已损坏".to_string())?;
                let last_error = inner.last_errors.get(spec.id).cloned();
                match inner.processes.get_mut(spec.id) {
                    Some(process) => match process.child.try_wait() {
                        Ok(None) => (
                            if probe.reachable {
                                "managed"
                            } else {
                                "starting"
                            }
                            .to_string(),
                            Some(process.child.id()),
                            Some(process.started_at_epoch_seconds),
                            last_error,
                        ),
                        Ok(Some(status)) => (
                            format!("exited:{}", status.code().unwrap_or(-1)),
                            Some(process.child.id()),
                            Some(process.started_at_epoch_seconds),
                            last_error,
                        ),
                        Err(error) => (
                            "unknown".to_string(),
                            Some(process.child.id()),
                            Some(process.started_at_epoch_seconds),
                            Some(format!("读取进程状态失败: {}", error)),
                        ),
                    },
                    None => (
                        if probe.reachable { "external" } else { "stopped" }.to_string(),
                        None,
                        None,
                        last_error,
                    ),
                }
            };

            if process_state.starts_with("exited:") && probe.reachable {
                process_state = "external".to_string();
            }
            let merged_error = probe.error.clone().or(last_error);
            services.push(ServiceRuntimeStatus {
                id: spec.id.to_string(),
                display_name: spec.display_name.to_string(),
                script: spec.script.to_string(),
                port: spec.port,
                health_url: spec.health_url(),
                required: spec.required,
                process_state,
                pid,
                started_at_epoch_seconds: started_at,
                reachable: probe.reachable,
                http_status: probe.http_status,
                capability_ready: probe.capability_ready,
                capability_status: probe.capability_status,
                last_error: merged_error,
            });
        }

        let (runtime_root, python_executable) = {
            let inner = self
                .inner
                .lock()
                .map_err(|_| "运行时进程状态锁已损坏".to_string())?;
            (
                inner
                    .runtime_root
                    .as_ref()
                    .map(|path| path.to_string_lossy().to_string()),
                inner
                    .python_executable
                    .as_ref()
                    .map(|path| path.to_string_lossy().to_string()),
            )
        };
        let required_ready = services
            .iter()
            .filter(|service| service.required)
            .all(|service| service.reachable);

        Ok(RuntimeReport {
            runtime_root,
            python_executable,
            log_directory: runtime_log_dir().to_string_lossy().to_string(),
            required_ready,
            services,
        })
    }

    fn process_exit_code(&self, service_id: &str) -> Result<Option<i32>, String> {
        let mut inner = self
            .inner
            .lock()
            .map_err(|_| "运行时进程状态锁已损坏".to_string())?;
        let Some(process) = inner.processes.get_mut(service_id) else {
            return Ok(None);
        };
        process
            .child
            .try_wait()
            .map(|status| status.map(|status| status.code().unwrap_or(-1)))
            .map_err(|error| format!("读取 {} 进程状态失败: {}", service_id, error))
    }

    fn remove_exited_process(&self, service_id: &str) -> Result<(), String> {
        let should_remove = {
            let mut inner = self
                .inner
                .lock()
                .map_err(|_| "运行时进程状态锁已损坏".to_string())?;
            match inner.processes.get_mut(service_id) {
                Some(process) => process
                    .child
                    .try_wait()
                    .map_err(|error| format!("读取 {} 进程状态失败: {}", service_id, error))?
                    .is_some(),
                None => false,
            }
        };
        if should_remove {
            self.remove_process(service_id)?;
        }
        Ok(())
    }

    fn remove_process(&self, service_id: &str) -> Result<(), String> {
        let mut inner = self
            .inner
            .lock()
            .map_err(|_| "运行时进程状态锁已损坏".to_string())?;
        inner.processes.remove(service_id);
        Ok(())
    }

    fn kill_process(&self, service_id: &str) -> Result<(), String> {
        let process = {
            let mut inner = self
                .inner
                .lock()
                .map_err(|_| "运行时进程状态锁已损坏".to_string())?;
            inner.processes.remove(service_id)
        };
        if let Some(mut process) = process {
            if process
                .child
                .try_wait()
                .map_err(|error| format!("读取 {} 进程状态失败: {}", service_id, error))?
                .is_none()
            {
                process
                    .child
                    .kill()
                    .map_err(|error| format!("停止 {} 进程失败: {}", service_id, error))?;
            }
            let _ = process.child.wait();
        }
        Ok(())
    }

    fn record_error(&self, service_id: &str, error: String) {
        if let Ok(mut inner) = self.inner.lock() {
            inner.last_errors.insert(service_id.to_string(), error);
        }
    }

    fn clear_error(&self, service_id: &str) {
        if let Ok(mut inner) = self.inner.lock() {
            inner.last_errors.remove(service_id);
        }
    }
}

fn default_autostart_service_ids() -> BTreeSet<String> {
    let configured = env::var("SUBTITLE_TOOL_AUTOSTART_OPTIONAL_SERVICES")
        .unwrap_or_else(|_| "translate".to_string());
    configured
        .split(',')
        .map(|value| value.trim().to_ascii_lowercase())
        .filter(|value| !value.is_empty())
        .collect()
}

fn selected_specs(service_ids: Option<&[String]>) -> Result<Vec<ServiceSpec>, String> {
    let specs = service_specs();
    let Some(requested) = service_ids else {
        let optional = default_autostart_service_ids();
        let known_ids: BTreeSet<&str> = specs.iter().map(|spec| spec.id).collect();
        let unknown: Vec<String> = optional
            .iter()
            .filter(|id| !known_ids.contains(id.as_str()))
            .cloned()
            .collect();
        if !unknown.is_empty() {
            return Err(format!(
                "SUBTITLE_TOOL_AUTOSTART_OPTIONAL_SERVICES 包含未知服务: {}",
                unknown.join(", ")
            ));
        }
        return Ok(specs
            .into_iter()
            .filter(|spec| spec.required || optional.contains(spec.id))
            .collect());
    };
    if requested.is_empty() {
        return Err("serviceIds 不能为空数组".to_string());
    }

    let requested_ids: BTreeSet<String> = requested
        .iter()
        .map(|value| value.trim().to_ascii_lowercase())
        .collect();
    let known_ids: BTreeSet<&str> = specs.iter().map(|spec| spec.id).collect();
    let unknown: Vec<String> = requested_ids
        .iter()
        .filter(|id| !known_ids.contains(id.as_str()))
        .cloned()
        .collect();
    if !unknown.is_empty() {
        return Err(format!("未知服务 ID: {}", unknown.join(", ")));
    }

    Ok(specs
        .into_iter()
        .filter(|spec| requested_ids.contains(spec.id))
        .collect())
}

fn probe_service(spec: &ServiceSpec) -> HealthProbe {
    let client = match Client::builder()
        .no_proxy()
        .connect_timeout(Duration::from_millis(HEALTH_REQUEST_TIMEOUT_MS))
        .timeout(Duration::from_millis(HEALTH_REQUEST_TIMEOUT_MS))
        .build()
    {
        Ok(client) => client,
        Err(error) => {
            return HealthProbe {
                reachable: false,
                http_status: None,
                capability_ready: None,
                capability_status: None,
                error: Some(format!("创建探活客户端失败: {}", error)),
            }
        }
    };

    match client.get(spec.health_url()).send() {
        Ok(response) => {
            let status = response.status();
            let body = response.text().unwrap_or_default();
            let json = serde_json::from_str::<Value>(&body).ok();
            let capability_ready = json
                .as_ref()
                .and_then(|value| value.get("ready"))
                .and_then(Value::as_bool);
            let capability_status = json
                .as_ref()
                .and_then(|value| value.get("status"))
                .and_then(Value::as_str)
                .map(str::to_string);
            HealthProbe {
                reachable: status.is_success(),
                http_status: Some(status.as_u16()),
                capability_ready,
                capability_status,
                error: if status.is_success() {
                    None
                } else {
                    Some(format!("HTTP {}", status.as_u16()))
                },
            }
        }
        Err(error) => HealthProbe {
            reachable: false,
            http_status: None,
            capability_ready: None,
            capability_status: None,
            error: Some(error.to_string()),
        },
    }
}

fn resolve_runtime_root(app: &AppHandle) -> Result<PathBuf, String> {
    let mut candidates = Vec::new();
    if let Ok(value) = env::var("SUBTITLE_TOOL_RUNTIME_DIR") {
        if !value.trim().is_empty() {
            candidates.push(PathBuf::from(value.trim()));
        }
    }
    if let Ok(resource_dir) = app.path().resource_dir() {
        candidates.push(resource_dir.join("runtime"));
        candidates.push(resource_dir.join("subtitle-tool-v2"));
        candidates.push(resource_dir);
    }
    if let Ok(current_dir) = env::current_dir() {
        candidates.push(current_dir.join("subtitle-tool-v2"));
        candidates.push(current_dir);
    }
    if let Ok(executable) = env::current_exe() {
        if let Some(parent) = executable.parent() {
            candidates.push(parent.join("subtitle-tool-v2"));
            candidates.push(parent.to_path_buf());
            if let Some(grandparent) = parent.parent() {
                candidates.push(grandparent.join("subtitle-tool-v2"));
            }
        }
    }

    for candidate in candidates {
        if is_runtime_root(&candidate) {
            return fs::canonicalize(&candidate).map_err(|error| {
                format!("解析运行时目录失败 {}: {}", candidate.display(), error)
            });
        }
    }
    Err(
        "未找到 Python 运行时目录；请设置 SUBTITLE_TOOL_RUNTIME_DIR，目录内至少包含 whisper_api.py 和 backend_api.py"
            .to_string(),
    )
}

fn is_runtime_root(path: &Path) -> bool {
    let packaged = path.join(RUNTIME_MANIFEST_FILE).is_file()
        && path.join("scripts/whisper_api.py").is_file()
        && path.join("scripts/backend_api.py").is_file();
    let legacy = path.join("whisper_api.py").is_file()
        && path.join("backend_api.py").is_file();
    path.is_dir() && (packaged || legacy)
}

fn safe_runtime_relative(raw: &str, label: &str) -> Result<PathBuf, String> {
    let relative = PathBuf::from(raw.trim());
    let invalid = raw.trim().is_empty()
        || relative.is_absolute()
        || relative.components().any(|component| {
            matches!(
                component,
                std::path::Component::ParentDir
                    | std::path::Component::RootDir
                    | std::path::Component::Prefix(_)
            )
        });
    if invalid {
        return Err(format!("{} 路径非法: {}", label, raw));
    }
    Ok(relative)
}

fn resolve_runtime_file(runtime_root: &Path, raw: &str, label: &str) -> Result<PathBuf, String> {
    let relative = safe_runtime_relative(raw, label)?;
    let canonical_root = fs::canonicalize(runtime_root).map_err(|error| {
        format!("解析运行时目录失败 {}: {}", runtime_root.display(), error)
    })?;
    let candidate = fs::canonicalize(canonical_root.join(&relative)).map_err(|error| {
        format!("{} 不存在 {}: {}", label, relative.display(), error)
    })?;
    if !candidate.starts_with(&canonical_root) || !candidate.is_file() {
        return Err(format!("{} 路径非法: {}", label, candidate.display()));
    }
    Ok(candidate)
}

fn resolve_runtime_directory(runtime_root: &Path, raw: &str, label: &str) -> Result<PathBuf, String> {
    let relative = safe_runtime_relative(raw, label)?;
    let canonical_root = fs::canonicalize(runtime_root).map_err(|error| {
        format!("解析运行时目录失败 {}: {}", runtime_root.display(), error)
    })?;
    let candidate = fs::canonicalize(canonical_root.join(&relative)).map_err(|error| {
        format!("{} 不存在 {}: {}", label, relative.display(), error)
    })?;
    if !candidate.starts_with(&canonical_root) || !candidate.is_dir() {
        return Err(format!("{} 路径非法: {}", label, candidate.display()));
    }
    Ok(candidate)
}

fn load_runtime_manifest(runtime_root: &Path) -> Result<Option<RuntimeBundleManifest>, String> {
    let manifest_path = runtime_root.join(RUNTIME_MANIFEST_FILE);
    if !manifest_path.is_file() {
        return Ok(None);
    }
    let content = fs::read_to_string(&manifest_path).map_err(|error| {
        format!("读取运行时清单失败 {}: {}", manifest_path.display(), error)
    })?;
    let manifest: RuntimeBundleManifest = serde_json::from_str(&content).map_err(|error| {
        format!("解析运行时清单失败 {}: {}", manifest_path.display(), error)
    })?;
    if manifest.schema_version != 1 {
        return Err(format!("不支持的运行时清单版本: {}", manifest.schema_version));
    }
    if manifest.bundle_version.trim().is_empty() {
        return Err("运行时清单缺少 bundle_version".to_string());
    }
    if manifest.platform != "windows-x86_64" {
        return Err(format!("运行时平台不匹配: {}", manifest.platform));
    }
    resolve_runtime_file(runtime_root, &manifest.python_executable, "Python")?;
    resolve_runtime_file(runtime_root, &manifest.ffmpeg_executable, "FFmpeg")?;
    resolve_runtime_file(runtime_root, &manifest.ffprobe_executable, "FFprobe")?;
    resolve_runtime_directory(runtime_root, &manifest.model_root, "模型目录")?;
    for required_service in ["whisper", "backend", "translate", "tts", "speaker"] {
        let raw = manifest.service_scripts.get(required_service).ok_or_else(|| {
            format!("运行时清单缺少服务脚本: {}", required_service)
        })?;
        resolve_runtime_file(runtime_root, raw, "服务脚本")?;
    }
    for file in &manifest.files {
        let path = resolve_runtime_file(runtime_root, &file.path, "清单文件")?;
        let actual_size = fs::metadata(&path)
            .map_err(|error| format!("读取清单文件失败 {}: {}", path.display(), error))?
            .len();
        if actual_size != file.size {
            return Err(format!("运行时文件大小不匹配: {}", file.path));
        }
        if file.sha256.len() != 64 || !file.sha256.chars().all(|value| value.is_ascii_hexdigit()) {
            return Err(format!("运行时文件哈希格式错误: {}", file.path));
        }
    }
    Ok(Some(manifest))
}

fn resolve_service_script(
    runtime_root: &Path,
    spec: &ServiceSpec,
    manifest: Option<&RuntimeBundleManifest>,
) -> Result<PathBuf, String> {
    if let Some(manifest) = manifest {
        let raw = manifest.service_scripts.get(spec.id).ok_or_else(|| {
            format!("运行时清单缺少 {} 服务脚本", spec.id)
        })?;
        return resolve_runtime_file(runtime_root, raw, "服务脚本");
    }
    for candidate in [runtime_root.join("scripts").join(spec.script), runtime_root.join(spec.script)] {
        if candidate.is_file() {
            let canonical = fs::canonicalize(&candidate).map_err(|error| {
                format!("解析服务脚本失败 {}: {}", candidate.display(), error)
            })?;
            if canonical.starts_with(runtime_root) {
                return Ok(canonical);
            }
        }
    }
    Err(format!("服务脚本不存在: {}", spec.script))
}

fn configure_runtime_environment(
    command: &mut Command,
    runtime_root: &Path,
    manifest: Option<&RuntimeBundleManifest>,
) -> Result<(), String> {
    let Some(manifest) = manifest else {
        return Ok(());
    };
    let ffmpeg = resolve_runtime_file(runtime_root, &manifest.ffmpeg_executable, "FFmpeg")?;
    let ffprobe = resolve_runtime_file(runtime_root, &manifest.ffprobe_executable, "FFprobe")?;
    let model_root = resolve_runtime_directory(runtime_root, &manifest.model_root, "模型目录")?;
    let ffmpeg_dir = ffmpeg
        .parent()
        .ok_or_else(|| "FFmpeg 缺少父目录".to_string())?;
    let existing_path = env::var_os("PATH").unwrap_or_default();
    let combined = env::join_paths(
        std::iter::once(ffmpeg_dir.to_path_buf()).chain(env::split_paths(&existing_path)),
    )
    .map_err(|error| format!("构建运行时 PATH 失败: {}", error))?;
    command
        .env("PATH", combined)
        .env("FFMPEG_PATH", ffmpeg)
        .env("FFPROBE_PATH", ffprobe)
        .env("SUBTITLE_TOOL_MODEL_DIR", &model_root)
        .env("WHISPER_MODEL_DIR", model_root);
    Ok(())
}

fn resolve_python_executable(
    runtime_root: &Path,
    manifest: Option<&RuntimeBundleManifest>,
) -> Result<PathBuf, String> {
    let mut candidates = Vec::new();
    if let Some(manifest) = manifest {
        candidates.push(resolve_runtime_file(
            runtime_root,
            &manifest.python_executable,
            "Python",
        )?);
    }
    if let Ok(value) = env::var("SUBTITLE_TOOL_PYTHON") {
        if !value.trim().is_empty() {
            candidates.push(PathBuf::from(value.trim()));
        }
    }

    #[cfg(windows)]
    {
        candidates.extend([
            runtime_root.join("python/python.exe"),
            runtime_root.join("runtime/python/python.exe"),
            runtime_root.join(".venv/Scripts/python.exe"),
            runtime_root.join("venv/Scripts/python.exe"),
            runtime_root.join("env/Scripts/python.exe"),
            PathBuf::from("python.exe"),
            PathBuf::from("python"),
        ]);
    }
    #[cfg(not(windows))]
    {
        candidates.extend([
            runtime_root.join("runtime/python/bin/python3"),
            runtime_root.join(".venv/bin/python3"),
            runtime_root.join("venv/bin/python3"),
            runtime_root.join("env/bin/python3"),
            PathBuf::from("python3"),
            PathBuf::from("python"),
        ]);
    }

    for candidate in candidates {
        let path_like = candidate.components().count() > 1;
        if path_like && !candidate.is_file() {
            continue;
        }
        let mut command = Command::new(&candidate);
        command
            .arg("--version")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        configure_background_process(&mut command);
        if command.status().is_ok_and(|status| status.success()) {
            return Ok(candidate);
        }
    }

    Err(
        "未找到可用 Python；请设置 SUBTITLE_TOOL_PYTHON，或提供 runtime/python、.venv、venv、env"
            .to_string(),
    )
}

fn runtime_log_dir() -> PathBuf {
    if let Ok(value) = env::var("SUBTITLE_TOOL_RUNTIME_LOG_DIR") {
        if !value.trim().is_empty() {
            return PathBuf::from(value.trim());
        }
    }
    env::temp_dir().join("subtitle-tool-runtime").join("logs")
}

fn autostart_enabled() -> bool {
    env::var("SUBTITLE_TOOL_AUTOSTART")
        .map(|value| !matches!(value.trim().to_ascii_lowercase().as_str(), "0" | "false" | "no" | "off"))
        .unwrap_or(true)
}

fn epoch_seconds() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

fn configure_background_process(command: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
}

#[tauri::command]
pub async fn start_runtime(
    app: AppHandle,
    supervisor: State<'_, Arc<RuntimeSupervisor>>,
    request: Option<RuntimeStartRequest>,
) -> Result<RuntimeReport, String> {
    let supervisor = supervisor.inner().clone();
    let request = request.unwrap_or_default();
    tauri::async_runtime::spawn_blocking(move || supervisor.start(&app, request))
        .await
        .map_err(|error| format!("启动运行时工作线程异常: {}", error))?
}

#[tauri::command]
pub async fn stop_runtime(
    supervisor: State<'_, Arc<RuntimeSupervisor>>,
    request: Option<RuntimeStopRequest>,
) -> Result<RuntimeReport, String> {
    let supervisor = supervisor.inner().clone();
    let request = request.unwrap_or_default();
    tauri::async_runtime::spawn_blocking(move || supervisor.stop(request))
        .await
        .map_err(|error| format!("停止运行时工作线程异常: {}", error))?
}

#[tauri::command]
pub async fn restart_runtime_service(
    app: AppHandle,
    supervisor: State<'_, Arc<RuntimeSupervisor>>,
    request: RuntimeRestartRequest,
) -> Result<RuntimeReport, String> {
    let supervisor = supervisor.inner().clone();
    tauri::async_runtime::spawn_blocking(move || supervisor.restart(&app, request))
        .await
        .map_err(|error| format!("重启服务工作线程异常: {}", error))?
}

#[tauri::command]
pub async fn runtime_status(
    supervisor: State<'_, Arc<RuntimeSupervisor>>,
) -> Result<RuntimeReport, String> {
    let supervisor = supervisor.inner().clone();
    tauri::async_runtime::spawn_blocking(move || supervisor.status())
        .await
        .map_err(|error| format!("读取运行时状态工作线程异常: {}", error))?
}

pub fn start_runtime_background(app: AppHandle, supervisor: Arc<RuntimeSupervisor>) {
    if !autostart_enabled() {
        return;
    }
    tauri::async_runtime::spawn_blocking(move || {
        if let Err(error) = supervisor.start(&app, RuntimeStartRequest::default()) {
            eprintln!("[Runtime] 自动启动失败: {}", error);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn service_contract_has_unique_ids_and_ports() {
        let specs = service_specs();
        let ids: BTreeSet<&str> = specs.iter().map(|spec| spec.id).collect();
        let ports: BTreeSet<u16> = specs.iter().map(|spec| spec.port).collect();
        assert_eq!(ids.len(), specs.len());
        assert_eq!(ports.len(), specs.len());
        assert!(specs.iter().any(|spec| spec.id == "whisper" && spec.required));
        assert!(specs.iter().any(|spec| spec.id == "backend" && spec.required));
    }

    #[test]
    fn selected_specs_rejects_unknown_ids() {
        let request = vec!["whisper".to_string(), "unknown".to_string()];
        assert!(selected_specs(Some(&request)).is_err());
    }

    #[test]
    fn selected_specs_deduplicates_ids() {
        let request = vec!["whisper".to_string(), "WHISPER".to_string()];
        let selected = selected_specs(Some(&request)).expect("selection should succeed");
        assert_eq!(selected.len(), 1);
        assert_eq!(selected[0].id, "whisper");
    }

    #[test]
    fn runtime_root_requires_core_scripts() {
        let root = env::temp_dir().join(format!(
            "subtitle-runtime-test-{}-{}",
            std::process::id(),
            epoch_seconds()
        ));
        fs::create_dir_all(&root).expect("create temp runtime root");
        fs::write(root.join("whisper_api.py"), "").expect("write whisper script");
        assert!(!is_runtime_root(&root));
        fs::write(root.join("backend_api.py"), "").expect("write backend script");
        assert!(is_runtime_root(&root));
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn health_urls_are_loopback_only() {
        for spec in service_specs() {
            assert!(spec.health_url().starts_with("http://127.0.0.1:"));
        }
    }
}
