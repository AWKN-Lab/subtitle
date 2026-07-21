# IndexTTS2 服务故障诊断报告

**项目**: 中考50天倒计时对话合成
**日期**: 2026-05-04
**状态**: ❌ 服务不可用

---

## 1. 任务目标

合成 11 段对话音频 (d01-d11)，角色为芙宁娜和胡桃交替，最终合并为 `dialogue_merged.wav`

| 段落 | 角色 | 状态 | 文件大小 |
|------|------|------|----------|
| d01 | 芙宁娜 | ✅ 成功 | 191KB |
| d02 | 胡桃 | ❌ 失败 | - |
| d03 | 芙宁娜 | ❌ 失败 | - |
| d04 | 胡桃 | ❌ 失败 | - |
| d05 | 芙宁娜 | ❌ 失败 | - |
| d06 | 胡桃 | ❌ 失败 | - |
| d07 | 芙宁娜 | ❌ 失败 | - |
| d08 | 胡桃 | ❌ 失败 | - |
| d09 | 芙宁娜 | ❌ 失败 | - |
| d10 | 胡桃 | ❌ 失败 | - |
| d11 | 芙宁娜 | ❌ 失败 | - |

---

## 2. 服务架构

```
客户端请求                    服务端 (PID 27292)
    │                              │
    ├─ POST /clone-voice ──────► 监听 :9882
    │                              │
    │◄── JSON {voice_id} ──────── 处理完成
    │                              │
    ├─ POST /synthesize ────────► 处理中...
    │                              │  (音频文件写入成功)
    │                              │  ⚠️ StreamingResponse 挂死
    │                              │
    │◄── Timeout 600s ─────────── 无响应
```

**关键组件**:
- `indextts_api.py` - FastAPI 服务端 (端口 9882)
- `synthesize_by_clone.py` - 客户端合成脚本
- `infer_v2.py` - IndexTTS2 推理引擎

---

## 3. 错误日志

### 3.1 clone-voice 阶段

```
HTTPConnectionPool(host='localhost', port=9882): Read timed out. (read timeout=60)
```

### 3.2 synthesize 阶段

```
HTTPConnectionPool(host='localhost', port=9882): Read timed out. (read timeout=600)

# 服务端日志显示文件已保存成功:
# >> wav file saved to: output\tts\tts_*.wav
# 但客户端从未收到响应
```

### 3.3 服务崩溃后

```
ConnectionResetError(10054, '远程主机强迫关闭了一个现有的连接。')
WinError 10061: 由于目标计算机积极拒绝，无法连接。
```

---

## 4. 根因分析

### 4.1 问题现象

1. 合成请求正常进入服务
2. IndexTTS2 引擎处理完成（日志显示 `100% complete`）
3. 音频文件成功写入磁盘
4. `StreamingResponse` 开始发送时**挂死**
5. 客户端超时（600s）

### 4.2 服务端代码分析

```python
# indextts_api.py:175-212
@app.post("/synthesize")
async def synthesize(req: SynthesizeRequest):
    tts_engine.infer(**kwargs)  # 文件保存成功

    def iterfile():
        with open(output_path, "rb") as f:
            yield from f

    return StreamingResponse(iterfile(), media_type="audio/wav")
```

`infer_v2.py:577-578` 确认文件保存成功：
```python
torchaudio.save(output_path, wav.type(torch.int16), sampling_rate)
print(">> wav file saved to:", output_path)
```

### 4.3 根因

**StreamingResponse 挂死 bug**：
- 文件 I/O 密集操作后，生成器未能正常 flush
- HTTP 连接未正确关闭（netstat 显示 FIN_WAIT_1 / CLOSE_WAIT）
- FastAPI/uvicorn 静默吞掉异常

---

## 5. 服务状态

### 5.1 进程状态

| PID | 进程名 | 状态 | 说明 |
|-----|--------|------|------|
| 27292 | indextts_api.py | ❌ 已终止 | 服务主进程 |
| 28160 | synthesize_remaining.py | ⚠️ 残留 | 客户端未退出 |

### 5.2 端口状态

```
TCP  0.0.0.0:9882  ──── LISTENING ──── ❌ 无（已终止）
TCP  [::1]:6614   ──── SYN_SENT ────── 客户端尝试连接
```

---

## 6. 修复方案

### 6.1 临时方案 - 重启服务

需要手动执行以下步骤：

```batch
:: 1. 杀掉残留进程
taskkill //F //PID 28160

:: 2. 确认端口释放
netstat -ano | grep 9882

:: 3. 重启服务
cd C:\Users\10919\Desktop\AWKN-Lab\视频字幕\subtitle-tool-v2
python indextts_api.py
```

### 6.2 根本修复 - StreamingResponse 改造

**问题代码** (`indextts_api.py:207-212`):
```python
def iterfile():
    with open(output_path, "rb") as f:
        yield from f
return StreamingResponse(iterfile(), media_type="audio/wav")
```

**修复方案 - 使用 FileResponse**:
```python
from fastapi.responses import FileResponse

@app.post("/synthesize")
async def synthesize(req: SynthesizeRequest):
    tts_engine.infer(**kwargs)

    # 使用 FileResponse 替代 StreamingResponse
    return FileResponse(
        output_path,
        media_type="audio/wav",
        filename=os.path.basename(output_path)
    )
```

**修复方案 - 分块读取**:
```python
import aiofiles

async def iterfile_blocking(path: str, chunk_size: int = 8192):
    async with aiofiles.open(path, "rb") as f:
        while chunk := await f.read(chunk_size):
            yield chunk

@app.post("/synthesize")
async def synthesize(req: SynthesizeRequest):
    tts_engine.infer(**kwargs)
    return StreamingResponse(
        iterfile_blocking(str(output_path)),
        media_type="audio/wav",
        headers={"Content-Disposition": f"attachment; filename={output_path.name}"}
    )
```

---

## 7. 验证清单

服务重启后，执行以下验证：

- [ ] `curl http://localhost:9882/status` 返回 JSON
- [ ] `curl http://localhost:9882/voices` 返回 `{"voices": []}`
- [ ] 单段合成测试（使用参考音频）
- [ ] 确认响应时间 < 60s

---

## 8. 相关文件

| 文件 | 路径 | 说明 |
|------|------|------|
| indextts_api.py | `subtitle-tool-v2/indextts_api.py` | FastAPI 服务 |
| synthesize_by_clone.py | `subtitle-tool-v2/synthesize_by_clone.py` | 克隆合成脚本 |
| infer_v2.py | `index-tts-250908/index-tts/indextts/infer_v2.py` | 推理引擎 |
| ref_947c045b.wav | `output/tts/ref_947c045b.wav` | 芙宁娜参考音频 |
| ref_984ad926.wav | `output/tts/ref_984ad926.wav` | 胡桃参考音频 |
| d01_芙宁娜.wav | `output/tts/d01_芙宁娜.wav` | ✅ 唯一成功输出 |

---

## 9. 结论

IndexTTS2 服务存在 **StreamingResponse 挂死 bug**，导致合成完成后无法正常返回音频。文件已成功保存，但客户端无法接收。

**需要用户操作**:
1. 重启 IndexTTS2 服务
2. 应用上述修复方案（可选）
3. 重新执行合成任务

---

*诊断时间: 2026-05-04 15:45*