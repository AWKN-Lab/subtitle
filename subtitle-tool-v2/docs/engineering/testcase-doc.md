# 测试用例文档（Test Case Document）

> 文档编号：DOC-TEST-001
> 对应工程文档：user-management-design.md / homepage-upgrade-design.md / ai-assistant-upgrade-design.md / audio-foreign-upgrade-design.md
> 版本：v1.0
> 更新时间：2026-05-27

---

## 一、用户管理测试（DOC-USER）

### 1.1 JWT 认证测试

| 用例ID | 用例名称 | 前置条件 | 测试步骤 | 预期结果 | 优先级 |
|--------|----------|----------|----------|----------|--------|
| AUTH-001 | 用户名密码登录成功 | 用户已注册 | 1. POST /auth/login 正确凭据 | 返回200，包含token/user_id/role/expires_in | P0 |
| AUTH-002 | 用户名密码登录失败 | 用户已注册 | 1. POST /auth/login 错误密码 | 返回401，detail="用户名或密码错误" | P0 |
| AUTH-003 | Token生成与验证 | | 1. create_jwt(1, "admin")<br>2. verify_jwt(token) | payload.sub==1, payload.role=="admin" | P0 |
| AUTH-004 | Token过期验证 | | 1. 生成exp=0的token<br>2. verify_jwt(token) | 返回None | P0 |
| AUTH-005 | 无效Token验证 | | 1. verify_jwt("invalid.token.here") | 返回None | P0 |
| AUTH-006 | 密码哈希一致性 | | 1. hash_password("test123") 两次 | 两次结果相同，长度64 | P0 |
| AUTH-007 | 注册新用户 | | 1. POST /auth/register 新用户 | 返回200，user_id/username/role | P0 |
| AUTH-008 | 注册重复用户名 | 用户已存在 | 1. POST /auth/register 相同用户名 | 返回400，detail="用户名已存在" | P0 |
| AUTH-009 | 获取当前用户信息 | 已登录 | 1. GET /auth/me 带Bearer Token | 返回完整用户信息 | P0 |
| AUTH-010 | 未认证访问 | | 1. GET /auth/me 不带Token | 返回401 | P0 |

### 1.2 手机验证码测试

| 用例ID | 用例名称 | 前置条件 | 测试步骤 | 预期结果 | 优先级 |
|--------|----------|----------|----------|----------|--------|
| SMS-001 | 发送验证码成功 | | 1. POST /auth/send-code | 返回200，code=200 | P1 |
| SMS-002 | 验证码频率限制 | 60秒内已发送 | 1. POST /auth/send-code | 返回429 | P1 |
| SMS-003 | 验证码登录成功 | 验证码有效 | 1. POST /auth/login-phone | 返回200，带token | P1 |
| SMS-004 | 验证码登录失败 | 验证码错误 | 1. POST /auth/login-phone 错误code | 返回401 | P1 |
| SMS-005 | 未注册手机号登录 | | 1. POST /auth/login-phone | 返回404 | P1 |

### 1.3 Admin 管理测试

| 用例ID | 用例名称 | 前置条件 | 测试步骤 | 预期结果 | 优先级 |
|--------|----------|----------|----------|----------|--------|
| ADMIN-001 | 管理员查看用户列表 | admin登录 | 1. GET /admin/users | 返回200，users数组 | P0 |
| ADMIN-002 | 普通用户访问Admin接口 | 普通用户登录 | 1. GET /admin/users | 返回403 | P0 |
| ADMIN-003 | 搜索用户 | admin登录 | 1. GET /admin/users?search=test | 返回匹配用户 | P0 |
| ADMIN-004 | 修改用户角色 | admin登录 | 1. PUT /admin/users/{id}/role | 返回200，角色已更新 | P0 |
| ADMIN-005 | 管理员不能修改自己角色 | admin登录 | 1. PUT /admin/users/自己id/role | 返回400 | P0 |
| ADMIN-006 | 删除用户 | admin登录 | 1. DELETE /admin/users/{id} | 返回200，用户已删除 | P0 |
| ADMIN-007 | 管理员不能删除自己 | admin登录 | 1. DELETE /admin/users/自己id | 返回400 | P0 |
| ADMIN-008 | 批量删除用户 | admin登录 | 1. POST /admin/users/batch-delete | 返回200，deleted_count正确 | P0 |
| ADMIN-009 | 批量删除包含自己 | admin登录 | 1. POST /admin/users/batch-delete 含自己id | 返回400 | P0 |
| ADMIN-010 | 查看统计信息 | admin登录 | 1. GET /admin/stats | 返回total_users/admin_count等 | P0 |

### 1.4 前端组件测试

| 用例ID | 用例名称 | 测试步骤 | 预期结果 | 优先级 |
|--------|----------|----------|----------|--------|
| UI-001 | 登录页三Tab切换 | 1. 打开LoginPage<br>2. 点击手机登录/微信登录 | Tab切换正常，内容对应 | P0 |
| UI-002 | 密码登录流程 | 1. 输入用户名密码<br>2. 点击登录 | 登录成功，localStorage存token | P0 |
| UI-003 | 验证码倒计时 | 1. 输入手机号<br>2. 点击获取验证码 | 按钮显示60s倒计时，禁用 | P1 |
| UI-004 | Admin页面权限控制 | 1. 普通用户访问/admin | 显示"需要管理员权限" | P0 |
| UI-005 | 用户列表分页 | 1. Admin页面翻页 | 数据正确分页显示 | P0 |
| UI-006 | 批量选择用户 | 1. 勾选多个用户<br>2. 点击批量删除 | 弹出确认框，删除成功 | P0 |
| UI-007 | Token过期自动跳转 | 1. 等待token过期<br>2. 操作需要认证的页面 | 自动跳转登录页 | P1 |

---

## 二、首页升级测试（DOC-HOME-001）

| 用例ID | 用例名称 | 前置条件 | 测试步骤 | 预期结果 | 优先级 |
|--------|----------|----------|----------|----------|--------|
| HOME-001 | 单个/批量Tab切换 | | 1. 首页点击"批量处理" | 显示批量导入区域 | P0 |
| HOME-002 | 批量文件选择 | | 1. 选择3+文件 | 文件列表显示，可进入批量任务 | P0 |
| HOME-003 | 用户偏好获取 | 已登录 | 1. GET /users/me/preferences | 返回偏好设置 | P1 |
| HOME-004 | 用户偏好更新 | 已登录 | 1. PUT /users/me/preferences | 更新成功，再次获取确认 | P1 |
| HOME-005 | 历史任务显示 | 有历史任务 | 1. GET /users/me/history | 返回任务列表，含缩略图 | P1 |
| HOME-006 | 引擎推荐 | | 1. GET /engines/recommend?source_lang=zh&target_lang=en | 返回推荐引擎列表 | P1 |
| HOME-007 | 引擎健康度 | | 1. GET /engines/health | 返回引擎状态列表 | P1 |
| HOME-008 | 生成缩略图 | 有视频文件 | 1. POST /tasks/{id}/thumbnail | 生成成功，返回路径 | P2 |
| HOME-009 | 快捷操作-继续上次 | 有未完成任务 | 1. 点击"继续上次任务" | 跳转Workspace，恢复状态 | P1 |
| HOME-010 | 快捷操作-一键中英 | | 1. 点击"一键中英互转" | 跳转OneClick页面，preset=zh-en | P1 |
| HOME-011 | 语言滚动展示 | | 1. 首页加载 | 显示"支持23种语言"滚动条 | P2 |

---

## 三、AI助手测试（DOC-AI-002）

| 用例ID | 用例名称 | 前置条件 | 测试步骤 | 预期结果 | 优先级 |
|--------|----------|----------|----------|----------|--------|
| AI-001 | 新用户开场白 | 清除localStorage | 1. 首次打开AI助手 | 显示新用户欢迎文案 | P0 |
| AI-002 | 老用户开场白 | 有历史记录 | 1. 打开AI助手 | 显示"欢迎回来"+个性化内容 | P0 |
| AI-003 | 有任务用户开场白 | 有进行中任务 | 1. 打开AI助手 | 显示任务进度和继续选项 | P0 |
| AI-004 | 获取对话上下文 | 已登录 | 1. GET /ai/context?session_id=xxx | 返回上下文JSON | P1 |
| AI-005 | 更新对话上下文 | 已登录 | 1. POST /ai/context | 更新成功 | P1 |
| AI-006 | 获取最近任务 | 有未完成任务 | 1. GET /ai/context/last-task | 返回最近任务信息 | P1 |
| AI-007 | 意图识别-翻译 | | 1. POST /ai/parse-intent "翻译成英语" | 返回translate意图，confidence>0.5 | P0 |
| AI-008 | 意图识别-配音 | | 1. POST /ai/parse-intent "生成配音" | 返回dubbing意图 | P0 |
| AI-009 | 意图识别-继续 | | 1. POST /ai/parse-intent "继续上次" | 返回resume_last意图 | P0 |
| AI-010 | 意图识别-批量 | | 1. POST /ai/parse-intent "批量处理" | 返回batch意图 | P0 |
| AI-011 | 意图识别-导出 | | 1. POST /ai/parse-intent "导出视频" | 返回export意图 | P0 |
| AI-012 | 意图识别-帮助 | | 1. POST /ai/parse-intent "怎么使用" | 返回help意图 | P0 |
| AI-013 | 意图识别-无法理解 | | 1. POST /ai/parse-intent "abcdefg" | 返回fallback_suggestions | P0 |
| AI-014 | 快捷选项功能 | | 1. 点击6个快捷选项 | 每个进入对应流程 | P1 |
| AI-015 | 继续上次任务关联 | 有未完成任务 | 1. 点击"继续上次" | 进入Workspace，恢复任务 | P1 |

---

## 四、音频转外语测试（DOC-AUDIO-003）

| 用例ID | 用例名称 | 前置条件 | 测试步骤 | 预期结果 | 优先级 |
|--------|----------|----------|----------|----------|--------|
| AUDIO-001 | MiniMax多语言声音 | | 1. 选择MiniMax+日语 | 显示≥2个声音选项 | P0 |
| AUDIO-002 | MiniMax多语言声音 | | 1. 选择MiniMax+韩语 | 显示≥2个声音选项 | P0 |
| AUDIO-003 | MiniMax多语言声音 | | 1. 选择MiniMax+菲律宾语 | 显示≥2个声音选项 | P0 |
| AUDIO-004 | GPT-SoVITS非中英日 | | 1. 选择GPT-SoVITS+菲律宾语 | 显示narrator+fulina | P0 |
| AUDIO-005 | Piper不支持语言提示 | | 1. 选择Piper+日语 | 显示提示，自动切换Edge | P0 |
| AUDIO-006 | 声音预览播放 | | 1. 点击声音"试听"按钮 | 播放3秒预览音频 | P1 |
| AUDIO-007 | 音量归一化 | 有音频文件 | 1. POST /audio/normalize | 返回processing，输出音量一致 | P1 |
| AUDIO-008 | 音频降噪 | 有音频文件 | 1. POST /audio/denoise | 返回processing，噪音降低 | P1 |
| AUDIO-009 | BGM混音 | 有视频+配音 | 1. POST /audio/mix | 返回processing，混音成功 | P1 |
| AUDIO-010 | 情感标签切换 | | 1. 选择不同情感标签 | TTS输出有差异 | P2 |
| AUDIO-011 | 引擎健康度显示 | | 1. 查看引擎选择器 | 显示健康度badge | P1 |
| AUDIO-012 | 不支持语言自动切换 | | 1. 选择不支持组合 | 自动切换并提示用户 | P1 |

---

## 五、集成测试

### 5.1 端到端流程测试

| 用例ID | 用例名称 | 测试步骤 | 预期结果 |
|--------|----------|----------|----------|
| E2E-001 | 完整注册登录流程 | 1. 注册 → 2. 登录 → 3. 获取用户信息 → 4. 访问Admin(403) | 流程完整，权限控制正确 |
| E2E-002 | 管理员完整流程 | 1. admin登录 → 2. 查看用户列表 → 3. 修改角色 → 4. 批量删除 → 5. 查看统计 | 所有操作成功 |
| E2E-003 | 首页到任务流程 | 1. 登录 → 2. 首页选择语言 → 3. 上传视频 → 4. 查看历史 | 数据流正确 |
| E2E-004 | AI助手引导流程 | 1. 打开AI助手 → 2. 输入"翻译成日语" → 3. 点击建议 → 4. 进入翻译流程 | 意图识别正确，流程跳转正确 |
| E2E-005 | 音频处理完整流程 | 1. 生成配音 → 2. 音量归一化 → 3. BGM混音 → 4. 替换音轨 → 5. 导出视频 | 每个步骤成功 |

### 5.2 性能测试

| 用例ID | 用例名称 | 测试步骤 | 预期结果 |
|--------|----------|----------|----------|
| PERF-001 | 用户列表分页性能 | 1000用户，查询第50页 | 响应<200ms |
| PERF-002 | 引擎推荐响应 | 并发10请求 | 响应<100ms |
| PERF-003 | 意图识别响应 | 并发20请求 | 响应<50ms |
| PERF-004 | 音频后处理并发 | 同时提交5个归一化任务 | 全部进入processing状态 |

### 5.3 安全测试

| 用例ID | 用例名称 | 测试步骤 | 预期结果 |
|--------|----------|----------|----------|
| SEC-001 | SQL注入防护 | 1. 登录用户名输入 "' OR 1=1 --" | 返回401，无SQL错误 |
| SEC-002 | XSS防护 | 1. 注册nickname输入 `<script>alert(1)</script>` | 存储时转义，前端不执行 |
| SEC-003 | 路径遍历防护 | 1. POST /api/burn-subtitles video_path="../../../etc/passwd" | 返回400，非法路径 |
| SEC-004 | 越权访问 | 1. 用户A的Token访问用户B的数据 | 返回403或404 |
| SEC-005 | 验证码暴力破解 | 1. 同一手机号100次错误验证码 | 频率限制生效 |

---

## 六、回归测试清单

### 6.1 现有功能不受影响

- [ ] 视频上传功能正常
- [ ] 音频提取功能正常
- [ ] Whisper转写功能正常
- [ ] 字幕翻译功能正常
- [ ] 字幕烧录功能正常
- [ ] 音轨替换功能正常
- [ ] 视频链接解析功能正常
- [ ] 素材搜索功能正常
- [ ] 剪映草稿导出功能正常
- [ ] 支付功能正常（DOC-3）

### 6.2 数据库兼容性

- [ ] 旧数据迁移后正常读取
- [ ] 新字段默认值正确
- [ ] 索引创建成功
- [ ] 外键约束生效

---

## 七、测试执行计划

| 阶段 | 测试范围 | 执行时间 | 负责人 |
|------|----------|----------|--------|
| Phase 1 | AUTH-001~010, UI-001~007 | 第1周 | |
| Phase 2 | ADMIN-001~010, SMS-001~005 | 第1-2周 | |
| Phase 3 | HOME-001~011 | 第2周 | |
| Phase 4 | AI-001~015 | 第3周 | |
| Phase 5 | AUDIO-001~012 | 第3-4周 | |
| Phase 6 | E2E-001~005, PERF-001~004, SEC-001~005 | 第4周 | |
| Phase 7 | 回归测试 | 第4周末 | |

---

## 八、自动化测试建议

### 8.1 Python后端测试

```python
# tests/test_auth.py
import pytest
from fastapi.testclient import TestClient
from backend_api import app

client = TestClient(app)

def test_login_success():
    # 先注册
    client.post("/api/v1/auth/register", json={
        "username": "testuser",
        "password": "test123456"
    })
    # 再登录
    resp = client.post("/api/v1/auth/login", json={
        "username": "testuser",
        "password": "test123456"
    })
    assert resp.status_code == 200
    assert "token" in resp.json()
```

### 8.2 前端测试

```typescript
// src/hooks/__tests__/useAuthStore.test.ts
import { renderHook, act } from '@testing-library/react';
import { useAuthStore } from '../useAuthStore';

describe('useAuthStore', () => {
  it('should login successfully', async () => {
    const { result } = renderHook(() => useAuthStore());
    
    await act(async () => {
      await result.current.login('testuser', 'test123456');
    });
    
    expect(result.current.isAuthenticated).toBe(true);
  });
});
```

---

*文档版本：v1.0*
*创建时间：2026-05-27*
