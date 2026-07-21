/**
 * 权限管理服务
 * 简化权限模型：单一管理员模式
 */

import dbService from "./dbService";

export type UserRole = "admin";

export interface User {
  userId: string;
  username: string;
  role: UserRole;
  createdAt: string;
  lastLoginAt?: string;
}

export interface Permission {
  action: string;
  resource: string;
  description: string;
}

const PERMISSIONS: Record<UserRole, Permission[]> = {
  admin: [
    { action: "create", resource: "project", description: "创建项目" },
    { action: "read", resource: "project", description: "查看项目" },
    { action: "update", resource: "project", description: "更新项目" },
    { action: "delete", resource: "project", description: "删除项目" },
    { action: "create", resource: "template", description: "创建模板" },
    { action: "read", resource: "template", description: "查看模板" },
    { action: "update", resource: "template", description: "更新模板" },
    { action: "delete", resource: "template", description: "删除模板" },
    { action: "export", resource: "project", description: "导出项目" },
    { action: "import", resource: "project", description: "导入项目" },
    { action: "manage", resource: "users", description: "管理用户" },
    { action: "settings", resource: "system", description: "系统设置" },
  ],
};

class AuthService {
  private currentUser: User | null = null;

  async initializeDefaultUser(): Promise<User> {
    const existingUsers = await this.getAllUsers();

    if (existingUsers.length === 0) {
      const defaultUser = await this.createUser("admin", "admin");
      console.log("[Auth] 创建默认管理员账户");
      return defaultUser;
    }

    return existingUsers[0];
  }

  async createUser(username: string, role: UserRole = "admin"): Promise<User> {
    const user: User = {
      userId: `user-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      username,
      role,
      createdAt: new Date().toISOString(),
    };

    await dbService.setSetting(`user_${user.userId}`, user);
    console.log("[Auth] 用户创建成功:", username);

    return user;
  }

  async login(username: string): Promise<User | null> {
    const user = await this.findUserByUsername(username);

    if (user) {
      this.currentUser = {
        ...user,
        lastLoginAt: new Date().toISOString(),
      };
      await dbService.setSetting(`user_${user.userId}`, this.currentUser);
      console.log("[Auth] 用户登录成功:", username);
      return this.currentUser;
    }

    return null;
  }

  logout(): void {
    this.currentUser = null;
    console.log("[Auth] 用户已登出");
  }

  getCurrentUser(): User | null {
    return this.currentUser;
  }

  isAuthenticated(): boolean {
    return this.currentUser !== null;
  }

  isAdmin(): boolean {
    return this.currentUser?.role === "admin";
  }

  hasPermission(action: string, resource: string): boolean {
    if (!this.currentUser) {
      return false;
    }

    const userPermissions = PERMISSIONS[this.currentUser.role] || [];
    return userPermissions.some((p) => p.action === action && p.resource === resource);
  }

  requirePermission(action: string, resource: string): void {
    if (!this.hasPermission(action, resource)) {
      throw new Error(`权限不足：需要 ${action} ${resource} 权限`);
    }
  }

  async getAllUsers(): Promise<User[]> {
    const settings = await dbService.getSetting<Record<string, User>>("all_users");
    return settings ? Object.values(settings) : [];
  }

  private async findUserByUsername(username: string): Promise<User | undefined> {
    const users = await this.getAllUsers();
    return users.find((u) => u.username === username);
  }

  async deleteUser(userId: string): Promise<void> {
    this.requirePermission("manage", "users");

    if (this.currentUser?.userId === userId) {
      throw new Error("不能删除当前登录用户");
    }

    await dbService.setSetting(`user_${userId}`, null);
    console.log("[Auth] 用户已删除:", userId);
  }

  getUserPermissions(user?: User): Permission[] {
    const targetUser = user || this.currentUser;
    if (!targetUser) {
      return [];
    }
    return PERMISSIONS[targetUser.role] || [];
  }

  formatPermission(p: Permission): string {
    return `${p.description} (${p.action}:${p.resource})`;
  }
}

export function withPermission(action: string, resource: string) {
  return function (_target: unknown, _propertyKey: string, descriptor: PropertyDescriptor) {
    const originalMethod = descriptor.value;

    descriptor.value = function (...args: unknown[]) {
      const authServiceInstance = authServiceSingleton;
      if (!authServiceInstance.hasPermission(action, resource)) {
        throw new Error(`权限不足：需要 ${action} ${resource} 权限`);
      }
      return originalMethod.apply(this, args as Parameters<typeof originalMethod>);
    };

    return descriptor;
  };
}

const authServiceSingleton = new AuthService();
export default authServiceSingleton;
