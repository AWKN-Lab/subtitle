import json
import subprocess
import os

JS_BASE = r"C:\Users\10919\AppData\Local\Temp\jianyin_agent_extract\src\nodeapi\drafts\data"
OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "src", "jianyin_draft", "data")


def convert_text_animations():
    result = {"ruchang": [], "chuchang": [], "xunhuan": []}
    for name in ("ruchang", "chuchang", "xunhuan"):
        js_file = os.path.join(JS_BASE, "text", f"{name}.js").replace("\\", "/")
        node_code = f"""
        const mod = require('{js_file}');
        let effects = [];
        try {{
            const fns = Object.keys(mod);
            for (const fn of fns) {{
                if (fn.startsWith('get_all')) {{
                    effects = mod[fn](2);
                    break;
                }}
            }}
        }} catch(e) {{ effects = []; }}
        console.log(JSON.stringify(effects));
        """
        try:
            proc = subprocess.run(
                ["node", "-e", node_code],
                capture_output=True, text=True, timeout=30
            )
            if proc.returncode == 0 and proc.stdout.strip():
                result[name] = json.loads(proc.stdout.strip())
        except Exception as e:
            print(f"Warning: Failed to convert {name}: {e}")

    with open(os.path.join(OUT_DIR, "text_animations.json"), "w", encoding="utf-8") as f:
        json.dump([result], f, ensure_ascii=False, indent=2)


def convert_video_animations():
    result = {"ins": [], "out": [], "group": []}
    for name, js_name in [("ins", "ins"), ("out", "out"), ("group", "group")]:
        js_file = os.path.join(JS_BASE, "video", f"{js_name}.js").replace("\\", "/")
        node_code = f"""
        const mod = require('{js_file}');
        let effects = [];
        try {{
            const fns = Object.keys(mod);
            for (const fn of fns) {{
                if (fn.startsWith('get_all')) {{
                    effects = mod[fn](2);
                    break;
                }}
            }}
        }} catch(e) {{ effects = []; }}
        console.log(JSON.stringify(effects));
        """
        try:
            proc = subprocess.run(
                ["node", "-e", node_code],
                capture_output=True, text=True, timeout=30
            )
            if proc.returncode == 0 and proc.stdout.strip():
                result[name] = json.loads(proc.stdout.strip())
        except Exception as e:
            print(f"Warning: Failed to convert {name}: {e}")

    with open(os.path.join(OUT_DIR, "video_animations.json"), "w", encoding="utf-8") as f:
        json.dump([result], f, ensure_ascii=False, indent=2)


def convert_video_effects():
    js_file = os.path.join(JS_BASE, "texiao", "texiao.js").replace("\\", "/")
    node_code = f"""
    const mod = require('{js_file}');
    let effects = [];
    try {{
        const fns = Object.keys(mod);
        for (const fn of fns) {{
            if (fn.startsWith('get_all')) {{
                const result = mod[fn](2);
                if (result && typeof result.then === 'function') {{
                    result.then(e => console.log(JSON.stringify(e))).catch(() => console.log('[]'));
                }} else {{
                    console.log(JSON.stringify(result));
                }}
                break;
            }}
        }}
    }} catch(e) {{ console.log('[]'); }}
    """
    try:
        proc = subprocess.run(
            ["node", "-e", node_code],
            capture_output=True, text=True, timeout=30
        )
        if proc.returncode == 0 and proc.stdout.strip():
            effects = json.loads(proc.stdout.strip())
            with open(os.path.join(OUT_DIR, "video_effects.json"), "w", encoding="utf-8") as f:
                json.dump(effects, f, ensure_ascii=False, indent=2)
    except Exception as e:
        print(f"Warning: Failed to convert effects: {e}")


if __name__ == "__main__":
    os.makedirs(OUT_DIR, exist_ok=True)
    convert_text_animations()
    convert_video_animations()
    convert_video_effects()
    print("Done.")
