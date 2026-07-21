"""字幕工具一键启动脚本 v3.0
检查并启动所有后端服务 + 前端
Usage: python launcher.py [web|desktop|check|all]
  web      - 启动网页版 (Vite)
  desktop  - 启动桌面版 (Tauri)
  check    - 仅检查服务状态
  all      - 启动全部服务 + 桌面版 (默认)
"""
import sys
import os
import time
import subprocess
import socket
import json

BASE_DIR = r"C:\Users\10919\Desktop\AI\视频字幕\subtitle-tool-v2"
STATE_FILE = os.path.join(BASE_DIR, ".launcher_state.json")

SERVICES = {
    "whisper":     {"port": 19002, "script": "whisper_api.py",          "health": "/health",             "required": True,  "name": "Whisper 转写"},
    "backend":     {"port": 19003, "script": "backend_api.py",          "health": "/api/health",          "required": True,  "name": "后端 API"},
    "translate":   {"port": 19004, "script": "translate_api.py",        "health": "/health",             "required": True,  "name": "翻译 API"},
    "tts":         {"port": 19005, "script": "tts_api.py",              "health": "/health",             "required": True,  "name": "TTS 配音"},
    "speaker":     {"port": 19006, "script": "speaker_diarization.py",  "health": "/health",             "required": True,  "name": "说话人识别"},
}

def check_port(port):
    """检查端口是否被占用"""
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.settimeout(1)
        result = sock.connect_ex(('localhost', port))
        sock.close()
        return result == 0
    except:
        return False

def get_pid_on_port(port):
    """获取占用端口的 PID"""
    try:
        result = subprocess.run(
            ['netstat', '-ano'],
            shell=False, capture_output=True, text=True, timeout=5
        )
        for line in result.stdout.strip().split('\n'):
            if f':{port}' in line and 'LISTENING' in line:
                parts = line.strip().split()
                if parts:
                    return parts[-1]
    except:
        pass
    return None

def kill_port(port):
    """终止占用端口的进程"""
    pid = get_pid_on_port(port)
    if pid:
        print(f"  终止端口 {port} 上的进程 PID={pid}")
        subprocess.run(['taskkill', '/F', '/PID', pid], shell=False, capture_output=True)
        time.sleep(1)
        return True
    return False

def check_health(name, port, path):
    """检查服务健康状态"""
    try:
        import urllib.request
        url = f"http://localhost:{port}{path}"
        req = urllib.request.Request(url, method='GET')
        resp = urllib.request.urlopen(req, timeout=5)
        data = json.loads(resp.read().decode('utf-8'))
        return True, data
    except:
        return False, None

def start_service(key, svc, retry=2):
    """启动单个服务（含重试）"""
    if check_port(svc["port"]):
        healthy, data = check_health(svc["name"], svc["port"], svc["health"])
        if healthy:
            print(f"  ✅ {svc['name']} ({svc['port']}) — 已运行且健康")
            return True
        else:
            print(f"  ⚠️  {svc['name']} ({svc['port']}) — 端口已占用但健康检查失败，重启...")
            kill_port(svc["port"])

    script_path = os.path.join(BASE_DIR, svc["script"])
    if not os.path.exists(script_path):
        print(f"  ❌ {svc['name']} ({svc['port']}) — 脚本不存在: {svc['script']}")
        return False

    for attempt in range(1, retry + 1):
        print(f"  🚀 启动 {svc['name']} ({svc['port']})... [尝试 {attempt}/{retry}]")

        kill_port(svc["port"])

        proc = subprocess.Popen(
            [sys.executable, script_path],
            cwd=BASE_DIR,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0
        )

        for i in range(20):
            time.sleep(1)
            if check_port(svc["port"]):
                time.sleep(2)
                healthy, data = check_health(svc["name"], svc["port"], svc["health"])
                if healthy:
                    print(f"  ✅ {svc['name']} ({svc['port']}) — 已启动并健康")
                    return True
                else:
                    print(f"  ⚠️  {svc['name']} ({svc['port']}) — 端口已开放，健康检查未就绪（可能加载中）")
                    # 额外等待 5 秒
                    time.sleep(5)
                    healthy, data = check_health(svc["name"], svc["port"], svc["health"])
                    if healthy:
                        print(f"  ✅ {svc['name']} ({svc['port']}) — 健康检查通过")
                        return True
                    break

        print(f"  ❌ {svc['name']} ({svc['port']}) — 第 {attempt} 次启动超时")
        kill_port(svc["port"])

    print(f"  ❌ {svc['name']} ({svc['port']}) — {retry} 次尝试均失败")
    return False

def check_all():
    """检查所有服务状态"""
    print("=" * 60)
    print("📊 字幕工具服务状态")
    print("=" * 60)
    for key, svc in SERVICES.items():
        running = check_port(svc["port"])
        if running:
            healthy, data = check_health(svc["name"], svc["port"], svc["health"])
            status = "✅ 健康" if healthy else "⚠️  端口通但健康检查失败"
        else:
            status = "❌ 未运行"
        req = "必需" if svc["required"] else "可选"
        print(f"  [{req}] {svc['name']:<12} {svc['port']:<8} {status}")
    print("=" * 60)

def start_all(mode="desktop"):
    """启动所有服务 + 前端"""
    print("=" * 60)
    print("🔥 字幕工具一键启动 v3.0")
    print("=" * 60)

    results = {}
    for key, svc in SERVICES.items():
        results[key] = start_service(key, svc)

    print()
    print("=" * 60)
    print("📊 服务状态汇总")
    print("=" * 60)
    all_required_ok = True
    for key, svc in SERVICES.items():
        status = "✅" if results[key] else "❌"
        req = "必需" if svc["required"] else "可选"
        print(f"  [{req}] {svc['name']:<12} {svc['port']:<8} {status}")
        if svc["required"] and not results[key]:
            all_required_ok = False

    if not all_required_ok:
        print("\n⚠️  必需服务未全部启动，前端可能无法正常工作")
        print("   请检查服务日志排查问题")

    print()
    if mode == "web":
        print("🌐 启动 Vite 前端 (网页版)...")
        print("   地址: http://localhost:18080")
        subprocess.Popen(
            ["pnpm", "dev"],
            cwd=BASE_DIR,
            shell=False,
            creationflags=subprocess.CREATE_NEW_CONSOLE if os.name == 'nt' else 0
        )
        print("   请在浏览器打开 http://localhost:18080")
    elif mode == "desktop":
        print("🖥️  启动 Tauri 桌面应用...")
        subprocess.Popen(
            ["pnpm", "tauri", "dev"],
            cwd=BASE_DIR,
            shell=False,
            creationflags=subprocess.CREATE_NEW_CONSOLE if os.name == 'nt' else 0
        )

    print("\n✅ 启动完成!")

if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "all"
    if mode == "check":
        check_all()
    elif mode == "web":
        start_all("web")
    elif mode == "desktop":
        start_all("desktop")
    else:
        start_all("desktop")
