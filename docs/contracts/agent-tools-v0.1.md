# 智影字幕通 Agent Tools v0.1

## 统一返回结构

```json
{
  "ok": true,
  "request_id": "req_xxx",
  "data": {},
  "error": null
}
```

失败结构：

```json
{
  "ok": false,
  "request_id": "req_xxx",
  "data": null,
  "error": {
    "code": "REVISION_CONFLICT",
    "message": "项目已被修改",
    "retryable": true,
    "details": {}
  }
}
```

## 工具清单

| 工具 | 读写 | 核心输入 | 核心输出 |
|---|---|---|---|
| `list_projects` | 读 | filter, cursor | project summaries |
| `create_project` | 写 | title, source_artifact_id | project, revision |
| `duplicate_project` | 写 | project_id, expected_revision | new project |
| `read_project` | 读 | project_id, view | project snapshot |
| `register_media` | 写 | path, kind, user_authorized | artifact |
| `transcribe_media` | 写 | project_id, artifact_id, language, expected_revision | job_id |
| `read_transcript` | 读 | project_id, revision, range | caption segments |
| `edit_captions` | 写 | operations[], expected_revision | new revision |
| `translate_captions` | 写 | target_language, segment_ids, expected_revision | job_id |
| `export_subtitles` | 写 | format, output_path, expected_revision | job_id |
| `export_video` | 写 | mode, output_path, expected_revision | job_id |
| `track_job` | 读 | job_id | job state |
| `cancel_job` | 写 | job_id | cancelling/cancelled state |
| `verify_result` | 读 | artifact_id, checks[] | verification report |

## `read_project.view`

- `summary`
- `assets`
- `captions`
- `jobs`
- `artifacts`
- `capabilities`
- `revisions`

## Caption Operation

```json
{
  "op": "replace_text",
  "segment_id": "seg_123",
  "text": "修订后的字幕"
}
```

支持操作：`replace_text`、`replace_translation`、`split`、`merge`、`retime`、`delete`、`restore`、`set_speaker`。

## 写入前置条件

- `expected_revision` 必填。
- 项目必须存在。
- Capability 必须为 ready。
- 用户必须授权目标输出目录。
- 在线 Provider 任务必须确认数据离机提示。

## Job 状态

`queued → preparing → running → succeeded`

异常分支：`cancelling → cancelled`、`failed`、`interrupted`。

## 验证原则

`verify_result` 至少返回：

- 结构证据：Artifact 存在、大小、格式、时长、字幕数量、Revision。
- 媒体证据：ffprobe、指定时间点截图或音频检测。
- 差异证据：导出字幕与项目 Revision 的文本/时间轴差异。
