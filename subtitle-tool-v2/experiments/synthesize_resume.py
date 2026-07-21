#!/usr/bin/env python3
"""续接合成 - 自动跳过已完成的文件"""
import requests, base64, os, json, time, subprocess

API = "http://localhost:9882"
OUT = r"C:\Users\10919\Desktop\AWKN-Lab\视频字幕\subtitle-tool-v2\output\tts\hutao_full"
REF_H = r"C:\Users\10919\Desktop\AWKN-Lab\视频字幕\subtitle-tool-v2\hutao_ref.wav"
REF_F = r"C:\Users\10919\Desktop\AWKN-Lab\视频字幕\subtitle-tool-v2\fulina_ref.wav"

LINES = [
    ("d06","芙宁娜","所谓审判者，我要告诉你们，中考这道题你们一定能解！"),
    ("d07","胡桃","没错！想想考完后的暑假多爽啊！"),
    ("d08","胡桃","到时候我们请你们吃法国大餐，一起庆祝！"),
    ("d09","芙宁娜","好了好了，中考就在眼前，别想那么多，干就完了！"),
    ("d10","胡桃","没错，把每一道题都当作需要面对的挑战，用你们的智慧将它们一一征服！"),
    ("d11","芙宁娜","等你们胜利的消息！"),
    ("d12","胡桃","我们都在等你们的好消息哦~"),
    ("d13","胡桃","听好了，作为你们的祝福者，我们确信你们一定能创造奇迹！"),
    ("d14","胡桃","臧志轩、陈一诺同学，中考加油，我们看好你们！"),
    ("d15","胡桃","我们外国语海沧见！"),
    ("d16","胡桃","加油！"),
]

def wait(max_s=600):
    for _ in range(max_s//5):
        try:
            r=requests.get(f"{API}/status",timeout=3)
            if not r.json().get("busy"): return True
        except: pass
        time.sleep(5)
    return False

def clone(ref,name):
    with open(ref,"rb") as f: b64=base64.b64encode(f.read()).decode()
    r=requests.post(f"{API}/clone-voice",json={"ref_audio_b64":b64,"voice_name":name,"prompt_text":""},timeout=30)
    d=r.json()
    return d.get("voice_id") if d.get("success") else None

def synth(text,vid,sid):
    print(f"  [{sid}] {text[:25]}...",flush=True)
    try:
        r=requests.post(f"{API}/synthesize",json={"text":text,"voice_id":vid,"job_id":"hutao_full3","segment_id":sid,"speaker_id":sid},timeout=600)
        d=r.json()
    except Exception as e:
        print(f"  [{sid}] 请求异常: {e}",flush=True)
        return None
    if d.get("success"):
        dst=os.path.join(OUT,f"{sid}.wav")
        with open(d["audio_path"],"rb") as fi,open(dst,"wb") as fo: fo.write(fi.read())
        dur=float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","default=noprint_wrappers=1:nokey=1",dst],text=True).strip())
        print(f"  [{sid}] OK {dur:.2f}s",flush=True)
        return dur
    print(f"  [{sid}] FAIL: {d.get('error')}",flush=True)
    return None

print("续接合成 d06~d16",flush=True)
if not wait(): print("API不可用"); exit(1)

hv=clone(REF_H,"胡桃")
fv=clone(REF_F,"芙宁娜")
vm={"胡桃":hv,"芙宁娜":fv}
print(f"voice_ids: 胡桃={hv}, 芙宁娜={fv}",flush=True)

dj=os.path.join(OUT,"durations.json")
with open(dj,encoding="utf-8") as f: durs=json.load(f)

for sid,speaker,text in LINES:
    fpath=os.path.join(OUT,f"{sid}.wav")
    if os.path.exists(fpath):
        print(f"  [{sid}] 已存在，跳过",flush=True)
        durs[sid]=float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","default=noprint_wrappers=1:nokey=1",fpath],text=True).strip())
        continue
    if not wait():
        print("API长时间忙碌，停止"); break
    vid=vm.get(speaker,hv)
    dur=synth(text,vid,sid)
    durs[sid]=dur if dur else 3.0
    with open(dj,"w",encoding="utf-8") as f: json.dump(durs,f,ensure_ascii=False,indent=2)

total=sum(durs.values())
print(f"\n完成! 总时长: {total:.2f}s",flush=True)
