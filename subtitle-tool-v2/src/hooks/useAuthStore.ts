import { create } from "zustand";
import { userService, LoginResult, UserInfo } from "../services/userService";
import { homeService, UserPreference, RecentTask } from "../services/homeService";

interface AuthState {
  token: string;
  user: UserInfo | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  preferences: UserPreference | null;
  recentTasks: RecentTask[];

  login: (username: string, password: string) => Promise<void>;
  loginByPhone: (phone: string, code: string) => Promise<void>;
  loginByWechat: (code: string, state: string) => Promise<void>;
  register: (username: string, password: string, phone?: string, nickname?: string) => Promise<void>;
  logout: () => void;
  fetchCurrentUser: () => Promise<void>;
  restoreSession: () => Promise<void>;
  fetchPreferences: () => Promise<void>;
  updatePreferences: (prefs: Partial<UserPreference>) => Promise<void>;
  fetchRecentTasks: (limit?: number) => Promise<void>;
}

function handleLoginResult(result: LoginResult): Partial<AuthState> {
  localStorage.setItem("auth_token", result.token);
  return {
    token: result.token,
    isAuthenticated: true,
    isAdmin: result.role === "admin",
  };
}

export const useAuthStore = create<AuthState>((set, get) => ({
  token: localStorage.getItem("auth_token") || "",
  user: null,
  isAuthenticated: !!localStorage.getItem("auth_token"),
  isAdmin: false,
  preferences: null,
  recentTasks: [],

  login: async (username, password) => {
    const result = await userService.login(username, password);
    const stateUpdate = handleLoginResult(result);
    set(stateUpdate);
    await get().fetchCurrentUser();
  },

  loginByPhone: async (phone, code) => {
    const result = await userService.loginByPhone(phone, code);
    const stateUpdate = handleLoginResult(result);
    set(stateUpdate);
    await get().fetchCurrentUser();
  },

  loginByWechat: async (code, state) => {
    const result = await userService.wechatCallback(code, state);
    const stateUpdate = handleLoginResult(result);
    set(stateUpdate);
    await get().fetchCurrentUser();
  },

  register: async (username, password, phone, nickname) => {
    await userService.register(username, password, phone, nickname);
    const loginResult = await userService.login(username, password);
    const stateUpdate = handleLoginResult(loginResult);
    set(stateUpdate);
    await get().fetchCurrentUser();
  },

  logout: () => {
    localStorage.removeItem("auth_token");
    set({ token: "", user: null, isAuthenticated: false, isAdmin: false, preferences: null, recentTasks: [] });
  },

  fetchCurrentUser: async () => {
    try {
      const user = await userService.getCurrentUser();
      set({ user, isAdmin: user.role === "admin" });
    } catch {
      set({ token: "", user: null, isAuthenticated: false, isAdmin: false });
      localStorage.removeItem("auth_token");
    }
  },

  restoreSession: async () => {
    const token = localStorage.getItem("auth_token");
    if (!token) return;
    try {
      await get().fetchCurrentUser();
    } catch {
      localStorage.removeItem("auth_token");
      set({ token: "", user: null, isAuthenticated: false, isAdmin: false });
    }
  },

  fetchPreferences: async () => {
    try {
      const res = await homeService.getPreferences();
      set({ preferences: res.preference });
    } catch {
      set({ preferences: null });
    }
  },

  updatePreferences: async (prefs) => {
    try {
      await homeService.updatePreferences(prefs);
      const res = await homeService.getPreferences();
      set({ preferences: res.preference });
    } catch {
      // silently fail
    }
  },

  fetchRecentTasks: async (limit = 10) => {
    try {
      const res = await homeService.getRecentTasks(limit);
      set({ recentTasks: res.tasks });
    } catch {
      set({ recentTasks: [] });
    }
  },
}));
