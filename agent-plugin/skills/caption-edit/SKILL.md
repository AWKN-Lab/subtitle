# Caption Edit Skill

## 基本规则

1. 每次修改前调用 `read_project(view=captions)`。
2. 使用稳定 segment_id，禁止依赖数组位置。
3. `edit_captions` 必须携带 `expected_revision`。
4. 一次请求只提交一个语义一致的操作组。
5. 返回新 Revision 后重新读取受影响区间。

## 冲突

收到 `REVISION_CONFLICT` 时停止写入，重新读取项目并向用户说明冲突内容；禁止覆盖用户手工修改。
