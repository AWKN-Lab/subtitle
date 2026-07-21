import { servicesConfig } from "../config/services";

const BASE = servicesConfig.backendUrl;

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem("auth_token") || "";
  const resp = await fetch(`${BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({ detail: resp.statusText }));
    throw new Error(err.detail || `请求失败: ${resp.status}`);
  }
  return resp.json();
}

export interface LoginResult {
  token: string;
  user_id: number;
  role: string;
  expires_in: number;
}

export interface UserInfo {
  id: number;
  username: string;
  phone: string | null;
  nickname: string | null;
  avatar_url: string | null;
  role: string;
  vip_level: string;
  balance: number;
  created_at: string;
  last_login_at: string | null;
}

export interface AdminUserListResult {
  total: number;
  page: number;
  page_size: number;
  users: UserInfo[];
}

export interface AdminStats {
  total_users: number;
  admin_count: number;
  vip_count: number;
  active_weekly: number;
}

export const userService = {
  login: (username: string, password: string) =>
    request<LoginResult>("/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),

  register: (username: string, password: string, phone?: string, nickname?: string) =>
    request<LoginResult>("/v1/auth/register", {
      method: "POST",
      body: JSON.stringify({ username, password, phone, nickname }),
    }),

  loginByPhone: (phone: string, code: string) =>
    request<LoginResult>("/v1/auth/login-phone", {
      method: "POST",
      body: JSON.stringify({ phone, code }),
    }),

  sendCode: (phone: string, codeType: number = 1) =>
    request<{ message: string }>("/v1/auth/send-code", {
      method: "POST",
      body: JSON.stringify({ phone, code_type: codeType }),
    }),

  getWechatQrcode: () =>
    request<{ url: string; state: string }>("/v1/auth/wechat-qrcode"),

  wechatCallback: (code: string, state: string) =>
    request<LoginResult>("/v1/auth/wechat-callback", {
      method: "POST",
      body: JSON.stringify({ code, state }),
    }),

  getCurrentUser: () => request<UserInfo>("/v1/auth/me"),

  adminListUsers: (page: number = 1, pageSize: number = 20, search?: string) => {
    const params = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
    if (search) params.set("search", search);
    return request<AdminUserListResult>(`/v1/admin/users?${params}`);
  },

  adminDeleteUser: (userId: number) =>
    request<{ code: number; message: string }>(`/v1/admin/users/${userId}`, { method: "DELETE" }),

  adminBatchDelete: (userIds: number[]) =>
    request<{ code: number; message: string; deleted_count: number }>("/v1/admin/users/batch-delete", {
      method: "POST",
      body: JSON.stringify({ user_ids: userIds }),
    }),

  adminUpdateRole: (userId: number, role: string) =>
    request<{ code: number; message: string }>(`/v1/admin/users/${userId}/role`, {
      method: "PUT",
      body: JSON.stringify({ role }),
    }),

  adminGetStats: () => request<AdminStats>("/v1/admin/stats"),
};
