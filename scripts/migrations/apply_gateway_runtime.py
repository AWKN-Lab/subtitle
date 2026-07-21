"""一次性集成 Gateway 会话到 Tauri Runtime Supervisor。"""

from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TARGET = ROOT / "subtitle-tool-v2" / "src-tauri" / "src" / "runtime.rs"


def replace_once(source: str, old: str, new: str, label: str) -> str:
    if new in source:
        return source
    if old not in source:
        raise RuntimeError(f"missing marker: {label}")
    return source.replace(old, new, 1)


def main() -> None:
    source = TARGET.read_text(encoding="utf-8")

    source = replace_once(
        source,
        "use reqwest::blocking::Client;\n",
        "use rand::{rngs::OsRng, RngCore};\nuse reqwest::blocking::Client;\n",
        "rand import",
    )

    source = replace_once(
        source,
        '''        ServiceSpec {
            id: "speaker",
            display_name: "Speaker Diarization",
            script: "speaker_diarization.py",
            port: 19006,
            health_path: "/health",
            required: false,
        },
    ]''',
        '''        ServiceSpec {
            id: "speaker",
            display_name: "Speaker Diarization",
            script: "speaker_diarization.py",
            port: 19006,
            health_path: "/health",
            required: false,
        },
        ServiceSpec {
            id: "gateway",
            display_name: "Local Gateway",
            script: "gateway_api.py",
            port: 19001,
            health_path: "/v1/health",
            required: true,
        },
    ]''',
        "gateway service spec",
    )

    source = replace_once(
        source,
        '''struct RuntimeInner {
    runtime_root: Option<PathBuf>,
    python_executable: Option<PathBuf>,
    processes: BTreeMap<String, ManagedProcess>,
    last_errors: BTreeMap<String, String>,
}''',
        '''struct RuntimeInner {
    runtime_root: Option<PathBuf>,
    python_executable: Option<PathBuf>,
    session_token: Option<String>,
    runtime_id: Option<String>,
    processes: BTreeMap<String, ManagedProcess>,
    last_errors: BTreeMap<String, String>,
}''',
        "runtime session fields",
    )

    source = replace_once(
        source,
        '''pub struct RuntimeReport {
    pub runtime_root: Option<String>,
    pub python_executable: Option<String>,
    pub log_directory: String,
    pub required_ready: bool,
    pub services: Vec<ServiceRuntimeStatus>,
}''',
        '''pub struct RuntimeReport {
    pub runtime_root: Option<String>,
    pub python_executable: Option<String>,
    pub log_directory: String,
    pub required_ready: bool,
    pub gateway_url: Option<String>,
    pub session_token: Option<String>,
    pub runtime_id: Option<String>,
    pub services: Vec<ServiceRuntimeStatus>,
}''',
        "runtime report gateway fields",
    )

    source = replace_once(
        source,
        '''            inner.runtime_root = Some(runtime_root.clone());
            inner.python_executable = Some(python.clone());
        }''',
        '''            inner.runtime_root = Some(runtime_root.clone());
            inner.python_executable = Some(python.clone());
            if inner.session_token.is_none() {
                inner.session_token = Some(
                    env::var("SUBTITLE_TOOL_SESSION_TOKEN")
                        .ok()
                        .filter(|value| !value.trim().is_empty())
                        .unwrap_or_else(|| generate_secure_hex(32)),
                );
            }
            if inner.runtime_id.is_none() {
                inner.runtime_id = Some(generate_secure_hex(16));
            }
        }''',
        "initialize gateway session",
    )

    source = replace_once(
        source,
        '''        let existing_probe = probe_service(spec);
        if existing_probe.reachable {
            self.clear_error(spec.id);
            return Ok(());
        }''',
        '''        let existing_probe = probe_service(spec);
        let already_managed = {
            let inner = self
                .inner
                .lock()
                .map_err(|_| "运行时进程状态锁已损坏".to_string())?;
            inner.processes.contains_key(spec.id)
        };
        if existing_probe.reachable {
            if spec.id == "gateway" && !already_managed {
                return Err(format!(
                    "Gateway 端口 {} 已被外部进程占用，拒绝接管未知会话",
                    spec.port
                ));
            }
            self.clear_error(spec.id);
            return Ok(());
        }''',
        "gateway external conflict",
    )

    source = replace_once(
        source,
        '''        let mut command = Command::new(python);
        command
            .arg(&script)
            .current_dir(&canonical_root)
            .env("PYTHONUTF8", "1")
            .env("PYTHONUNBUFFERED", "1")
            .stdin(Stdio::null())''',
        '''        let (session_token, runtime_id) = {
            let inner = self
                .inner
                .lock()
                .map_err(|_| "运行时进程状态锁已损坏".to_string())?;
            (
                inner
                    .session_token
                    .clone()
                    .ok_or_else(|| "Gateway 会话令牌尚未初始化".to_string())?,
                inner
                    .runtime_id
                    .clone()
                    .ok_or_else(|| "运行时实例 ID 尚未初始化".to_string())?,
            )
        };

        let mut command = Command::new(python);
        command
            .arg(&script)
            .current_dir(&canonical_root)
            .env("PYTHONUTF8", "1")
            .env("PYTHONUNBUFFERED", "1")
            .env("SUBTITLE_TOOL_SESSION_TOKEN", &session_token)
            .env("SUBTITLE_TOOL_RUNTIME_ID", &runtime_id)
            .env("SUBTITLE_TOOL_GATEWAY_PORT", "19001")
            .env("SUBTITLE_TOOL_WHISPER_URL", "http://127.0.0.1:19002")
            .env("SUBTITLE_TOOL_BACKEND_URL", "http://127.0.0.1:19003")
            .env("SUBTITLE_TOOL_TRANSLATE_URL", "http://127.0.0.1:19004")
            .env("SUBTITLE_TOOL_TTS_URL", "http://127.0.0.1:19005")
            .env("SUBTITLE_TOOL_SPEAKER_URL", "http://127.0.0.1:19006")
            .stdin(Stdio::null())''',
        "gateway child environment",
    )

    source = replace_once(
        source,
        '''        let (runtime_root, python_executable) = {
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
        };''',
        '''        let (runtime_root, python_executable, session_token, runtime_id) = {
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
                inner.session_token.clone(),
                inner.runtime_id.clone(),
            )
        };''',
        "status session tuple",
    )

    source = replace_once(
        source,
        '''        Ok(RuntimeReport {
            runtime_root,
            python_executable,
            log_directory: runtime_log_dir().to_string_lossy().to_string(),
            required_ready,
            services,
        })''',
        '''        let gateway_ready = services
            .iter()
            .any(|service| service.id == "gateway" && service.reachable);
        Ok(RuntimeReport {
            runtime_root,
            python_executable,
            log_directory: runtime_log_dir().to_string_lossy().to_string(),
            required_ready,
            gateway_url: gateway_ready.then(|| "http://127.0.0.1:19001".to_string()),
            session_token: gateway_ready.then_some(session_token).flatten(),
            runtime_id,
            services,
        })''',
        "runtime report construction",
    )

    source = replace_once(
        source,
        '''fn is_runtime_root(path: &Path) -> bool {
    path.is_dir() && path.join("whisper_api.py").is_file() && path.join("backend_api.py").is_file()
}''',
        '''fn is_runtime_root(path: &Path) -> bool {
    path.is_dir()
        && path.join("gateway_api.py").is_file()
        && path.join("whisper_api.py").is_file()
        && path.join("backend_api.py").is_file()
}''',
        "runtime root gateway requirement",
    )

    source = replace_once(
        source,
        '''fn epoch_seconds() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}''',
        '''fn generate_secure_hex(byte_count: usize) -> String {
    let mut bytes = vec![0_u8; byte_count];
    OsRng.fill_bytes(&mut bytes);
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn epoch_seconds() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}''',
        "secure token generator",
    )

    source = replace_once(
        source,
        '''        assert!(specs.iter().any(|spec| spec.id == "backend" && spec.required));''',
        '''        assert!(specs.iter().any(|spec| spec.id == "backend" && spec.required));
        assert!(specs.iter().any(|spec| spec.id == "gateway" && spec.required));''',
        "gateway required test",
    )

    source = replace_once(
        source,
        '''        fs::write(root.join("backend_api.py"), "").expect("write backend script");
        assert!(is_runtime_root(&root));''',
        '''        fs::write(root.join("backend_api.py"), "").expect("write backend script");
        assert!(!is_runtime_root(&root));
        fs::write(root.join("gateway_api.py"), "").expect("write gateway script");
        assert!(is_runtime_root(&root));''',
        "runtime root test",
    )

    if "fn secure_tokens_have_expected_entropy" not in source:
        marker = '''    #[test]
    fn health_urls_are_loopback_only() {'''
        addition = '''    #[test]
    fn secure_tokens_have_expected_entropy() {
        let first = generate_secure_hex(32);
        let second = generate_secure_hex(32);
        assert_eq!(first.len(), 64);
        assert_ne!(first, second);
    }

'''
        if marker not in source:
            raise RuntimeError("missing marker: token test insertion")
        source = source.replace(marker, addition + marker, 1)

    TARGET.write_text(source, encoding="utf-8")
    print("gateway runtime integration applied")


if __name__ == "__main__":
    main()
