import React, { useEffect, useState, useCallback } from "react";
import { useAuthStore } from "../hooks/useAuthStore";
import { userService, UserInfo, AdminStats } from "../services/userService";

export const AdminPage: React.FC = () => {
  const { isAdmin, logout, user } = useAuthStore();
  const [users, setUsers] = useState<UserInfo[]>([]);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(false);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const result = await userService.adminListUsers(page, 20, search || undefined);
      setUsers(result.users);
      setTotal(result.total);
    } catch (err) {
      console.error("获取用户列表失败:", err);
    } finally {
      setLoading(false);
    }
  }, [page, search]);

  const fetchStats = useCallback(async () => {
    try {
      const s = await userService.adminGetStats();
      setStats(s);
    } catch (err) {
      console.error("获取统计信息失败:", err);
    }
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    fetchUsers();
    fetchStats();
  }, [isAdmin, fetchUsers, fetchStats]);

  const handleDelete = async (userId: number) => {
    if (!confirm("确定删除此用户？此操作不可撤销。")) return;
    try {
      await userService.adminDeleteUser(userId);
      fetchUsers();
      fetchStats();
    } catch (err) {
      alert(err instanceof Error ? err.message : "删除失败");
    }
  };

  const handleBatchDelete = async () => {
    if (selectedIds.size === 0) return;
    if (!confirm(`确定删除 ${selectedIds.size} 个用户？此操作不可撤销。`)) return;
    try {
      await userService.adminBatchDelete(Array.from(selectedIds));
      setSelectedIds(new Set());
      fetchUsers();
      fetchStats();
    } catch (err) {
      alert(err instanceof Error ? err.message : "批量删除失败");
    }
  };

  const handleToggleRole = async (userId: number, currentRole: string) => {
    const newRole = currentRole === "admin" ? "user" : "admin";
    try {
      await userService.adminUpdateRole(userId, newRole);
      fetchUsers();
    } catch (err) {
      alert(err instanceof Error ? err.message : "修改角色失败");
    }
  };

  const toggleSelect = (userId: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  if (!isAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-lg text-red-500">需要管理员权限才能访问此页面</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl p-6">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold">用户管理</h1>
        <div className="flex items-center gap-4">
          <span className="text-sm text-gray-500">当前用户: {user?.nickname || user?.username}</span>
          <button onClick={logout} className="rounded bg-gray-200 px-3 py-1 text-sm hover:bg-gray-300">
            退出
          </button>
        </div>
      </div>

      {stats && (
        <div className="mb-6 grid grid-cols-4 gap-4">
          <div className="rounded-lg bg-blue-50 p-4">
            <div className="text-2xl font-bold text-blue-600">{stats.total_users}</div>
            <div className="text-sm text-gray-600">总用户数</div>
          </div>
          <div className="rounded-lg bg-green-50 p-4">
            <div className="text-2xl font-bold text-green-600">{stats.vip_count}</div>
            <div className="text-sm text-gray-600">VIP 用户</div>
          </div>
          <div className="rounded-lg bg-orange-50 p-4">
            <div className="text-2xl font-bold text-orange-600">{stats.active_weekly}</div>
            <div className="text-sm text-gray-600">近7日活跃</div>
          </div>
          <div className="rounded-lg bg-purple-50 p-4">
            <div className="text-2xl font-bold text-purple-600">{stats.admin_count}</div>
            <div className="text-sm text-gray-600">管理员</div>
          </div>
        </div>
      )}

      <div className="mb-4 flex items-center gap-4">
        <input
          type="text"
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          placeholder="搜索用户名/手机号/昵称"
          className="flex-1 rounded-lg border px-3 py-2"
        />
        {selectedIds.size > 0 && (
          <button
            onClick={handleBatchDelete}
            className="rounded-lg bg-red-500 px-4 py-2 text-sm text-white hover:bg-red-600"
          >
            批量删除 ({selectedIds.size})
          </button>
        )}
      </div>

      {loading ? (
        <div className="py-12 text-center text-gray-400">加载中...</div>
      ) : (
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b bg-gray-50">
              <th className="px-4 py-2 text-left text-sm font-medium text-gray-600">
                <input
                  type="checkbox"
                  onChange={(e) => {
                    if (e.target.checked) {
                      setSelectedIds(new Set(users.map((u) => u.id)));
                    } else {
                      setSelectedIds(new Set());
                    }
                  }}
                  checked={selectedIds.size === users.length && users.length > 0}
                />
              </th>
              <th className="px-4 py-2 text-left text-sm font-medium text-gray-600">ID</th>
              <th className="px-4 py-2 text-left text-sm font-medium text-gray-600">用户名</th>
              <th className="px-4 py-2 text-left text-sm font-medium text-gray-600">昵称</th>
              <th className="px-4 py-2 text-left text-sm font-medium text-gray-600">手机号</th>
              <th className="px-4 py-2 text-left text-sm font-medium text-gray-600">角色</th>
              <th className="px-4 py-2 text-left text-sm font-medium text-gray-600">VIP</th>
              <th className="px-4 py-2 text-left text-sm font-medium text-gray-600">注册时间</th>
              <th className="px-4 py-2 text-left text-sm font-medium text-gray-600">操作</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-b hover:bg-gray-50">
                <td className="px-4 py-2">
                  <input
                    type="checkbox"
                    checked={selectedIds.has(u.id)}
                    onChange={() => toggleSelect(u.id)}
                  />
                </td>
                <td className="px-4 py-2 text-sm">{u.id}</td>
                <td className="px-4 py-2 text-sm">{u.username}</td>
                <td className="px-4 py-2 text-sm">{u.nickname || "-"}</td>
                <td className="px-4 py-2 text-sm">{u.phone || "-"}</td>
                <td className="px-4 py-2">
                  <span
                    className={`inline-block rounded px-2 py-0.5 text-xs ${
                      u.role === "admin" ? "bg-red-100 text-red-700" : "bg-gray-100 text-gray-700"
                    }`}
                  >
                    {u.role}
                  </span>
                </td>
                <td className="px-4 py-2">
                  <span
                    className={`inline-block rounded px-2 py-0.5 text-xs ${
                      u.vip_level !== "free" ? "bg-yellow-100 text-yellow-700" : "bg-gray-100 text-gray-500"
                    }`}
                  >
                    {u.vip_level}
                  </span>
                </td>
                <td className="px-4 py-2 text-xs text-gray-500">{u.created_at}</td>
                <td className="px-4 py-2 space-x-2">
                  <button
                    onClick={() => handleToggleRole(u.id, u.role)}
                    className="text-xs text-blue-600 hover:underline"
                  >
                    {u.role === "admin" ? "降为用户" : "升为管理员"}
                  </button>
                  <button
                    onClick={() => handleDelete(u.id)}
                    className="text-xs text-red-600 hover:underline"
                  >
                    删除
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div className="mt-4 flex items-center justify-between">
        <span className="text-sm text-gray-500">共 {total} 条</span>
        <div className="flex gap-2">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
            className="rounded border px-3 py-1 text-sm disabled:opacity-50"
          >
            上一页
          </button>
          <span className="px-3 py-1 text-sm">{page}</span>
          <button
            onClick={() => setPage((p) => p + 1)}
            disabled={page * 20 >= total}
            className="rounded border px-3 py-1 text-sm disabled:opacity-50"
          >
            下一页
          </button>
        </div>
      </div>
    </div>
  );
};

export default AdminPage;
