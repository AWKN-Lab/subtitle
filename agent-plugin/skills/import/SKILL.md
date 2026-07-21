# Import Skill

## 目标

将用户授权的本地媒体注册为 Artifact，并创建或更新项目。

## 步骤

1. 调用 `read_project(view=summary)` 判断项目是否存在。
2. 调用 `register_media`，必须传 `user_authorized=true`。
3. 新项目调用 `create_project`；已有项目调用带 Revision 的绑定操作。
4. 读取 `assets` 验证媒体 ID、路径、大小和时长。

## 禁止

- 读取未授权目录。
- 把文件转成 Base64。
- 将本地路径写入对外日志。
