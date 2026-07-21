# 明文凭据泄露整改记录

> 日期：2026-07-18  
> 级别：P0  
> 状态：当前工作树代码止血已完成；安全 CI 已通过；凭据撤销与 Git 历史清理待人工执行

## 1. 事件范围

提交 `8bdd04cf632165473eae5893a00eb06fff161e65` 的当前工作树中发现两类明文凭据。

### Hugging Face 访问令牌

- `scripts/download/test_dl2.py`
- `scripts/download/test_pyannote.py`
- `download_pyannote.py`
- `download_models.py`
- `download_internvl.py`
- `download_qwen3_tts.py`

### MiniMax / OpenAI 兼容 API 密钥

- `scripts/bgm/gen_all_bgm.py`
- `scripts/bgm/gen_missing_bgm.py`
- `scripts/bgm/gen_retry_bgm.py`
- `scripts/bgm/gen_bgm.ps1`

私有仓库仍存在泄露风险。凭据可能出现在本地克隆、缓存、备份、日志或第三方索引中。

安全扫描曾命中支付宝支付代码和工程文档中的 PEM 包装字符串。复核后确认它们仅用于把环境变量内容包装成 PEM 格式，没有包含真实私钥主体。扫描器已改为只匹配包含完整主体和结束标记的实际 PEM 块。

## 2. 本次代码整改

### 保留

- 原有模型下载、模型加载诊断与 BGM 生成能力。
- `HF_TOKEN`、`HUGGING_FACE_TOKEN` 两种环境变量兼容方式。
- 用户自定义模型缓存、模型目录和 BGM 输出目录能力。

### 替换

- 删除源码中的 Hugging Face 与 MiniMax 明文凭据。
- 删除固定 Windows 用户目录和项目绝对路径。
- Hugging Face 访问统一从环境变量读取。
- MiniMax 音乐生成统一从 `MINIMAX_API_KEY` 读取。
- 模型与输出路径统一通过环境变量配置，并提供用户目录或项目相对目录默认值。

### 新增

- 当前工作树高置信度密钥扫描脚本：`scripts/security/check_tracked_secrets.py`。
- GitHub Actions 安全门禁：`.github/workflows/security-current-tree.yml`。
- CI 失败时上传脱敏扫描报告，保留可追溯证据。
- `.env.example` 中增加 Hugging Face、MiniMax、模型目录与 BGM 输出目录说明。

## 3. 必须执行的人工动作

1. 在 Hugging Face 设置页立即撤销已泄露令牌。
2. 在 MiniMax 控制台立即撤销已泄露 API 密钥。
3. 分别创建权限最小化的新凭据。
4. 将新凭据写入本机环境变量或安全密钥管理工具。
5. 检查两类凭据的使用记录、费用记录与异常访问。
6. 另开独立工作包清理 Git 历史，并通知所有克隆仓库重新同步。

## 4. Git 历史清理约束

历史改写会改变提交 SHA，并影响现有分支、标签和本地克隆。执行前必须：

- 备份当前仓库引用与标签。
- 冻结合并与发布。
- 使用 `git filter-repo` 删除泄露字符串或受影响文件历史。
- 强制推送后重新运行历史级密钥扫描。
- 通知协作者重新克隆，禁止将旧历史推回远端。

## 5. 验收结果

- [x] 当前工作树中不存在高置信度明文凭据。
- [x] 缺少必要环境变量时，相关脚本明确失败且不输出敏感信息。
- [x] 服务配置键名与默认完整接口地址已统一。
- [x] `Security Current Tree` 工作流通过。
- [ ] 配置 `HF_TOKEN` 后完成模型下载与 pyannote 加载实机验证。
- [ ] 配置 `MINIMAX_API_KEY` 后完成 BGM 生成实机验证。
- [ ] 两个旧凭据均已撤销。
- [ ] Git 历史清理完成后，历史扫描不再命中旧凭据。

## 6. 回滚方式

代码整改可通过关闭 PR 或删除 `fix/recovery-v1.3-p0` 分支回滚。已撤销的旧凭据禁止恢复使用。
