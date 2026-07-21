/**
 * 插件安全沙箱
 * 在 Web Worker 中运行插件代码，保障安全
 */

export interface Plugin {
  id: string;
  name: string;
  version: string;
  author: string;
  description: string;
  code: string;
  permissions: string[];
  enabled: boolean;
  createdAt: string;
}

export interface PluginContext {
  data: any;
  metadata: {
    pluginId: string;
    timestamp: string;
    version: string;
  };
}

export interface PluginResult {
  success: boolean;
  data?: any;
  error?: string;
  executionTime: number;
}

export interface SandboxConfig {
  timeout: number;
  allowedAPIs: string[];
  maxMemory?: number;
}

const DEFAULT_CONFIG: SandboxConfig = {
  timeout: 5000,
  allowedAPIs: [
    "console.log",
    "console.warn",
    "console.error",
    "Math.random",
    "Math.floor",
    "Math.ceil",
    "Math.round",
    "Date.now",
    "JSON.parse",
    "JSON.stringify",
    "Array.isArray",
    "Array.from",
    "Object.keys",
    "Object.values",
    "Object.entries",
    "String.prototype.trim",
    "String.prototype.replace",
    "String.prototype.split",
    "String.prototype.substring",
    "String.prototype.toLowerCase",
    "String.prototype.toUpperCase",
    "Number.isNaN",
    "Number.isFinite",
  ],
};

class PluginSandbox {
  private config: SandboxConfig;
  private plugins: Map<string, Plugin> = new Map();
  private worker: Worker | null = null;
  private timeoutId: ReturnType<typeof setTimeout> | null = null;

  constructor(config: SandboxConfig = DEFAULT_CONFIG) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  registerPlugin(plugin: Plugin): void {
    if (this.plugins.has(plugin.id)) {
      console.warn("[PluginSandbox] 插件已存在，将被覆盖:", plugin.name);
    }

    this.validatePluginCode(plugin.code);
    this.plugins.set(plugin.id, plugin);
    console.log("[PluginSandbox] 插件注册成功:", plugin.name, "v" + plugin.version);
  }

  unregisterPlugin(pluginId: string): void {
    if (this.plugins.has(pluginId)) {
      this.plugins.delete(pluginId);
      console.log("[PluginSandbox] 插件已注销:", pluginId);
    }
  }

  getPlugin(pluginId: string): Plugin | undefined {
    return this.plugins.get(pluginId);
  }

  getAllPlugins(): Plugin[] {
    return Array.from(this.plugins.values());
  }

  enablePlugin(pluginId: string): void {
    const plugin = this.plugins.get(pluginId);
    if (plugin) {
      plugin.enabled = true;
      console.log("[PluginSandbox] 插件已启用:", plugin.name);
    }
  }

  disablePlugin(pluginId: string): void {
    const plugin = this.plugins.get(pluginId);
    if (plugin) {
      plugin.enabled = false;
      console.log("[PluginSandbox] 插件已禁用:", plugin.name);
    }
  }

  private validatePluginCode(code: string): void {
    // 第一层：检测字符串拼接逃逸技巧
    const evasionPatterns = [
      /['"]\s*\+\s*['"]/,
      /`[^`]*\$\{[^}]*\}/,
      /String\.fromCharCode/,
      /atob\s*\(/,
      /\\x[0-9a-fA-F]{2}/,
      /\\u[0-9a-fA-F]{4}/,
    ];

    for (const pattern of evasionPatterns) {
      if (pattern.test(code)) {
        throw new Error(`插件代码包含可疑逃逸模式: ${pattern.toString()}`);
      }
    }

    // 第二层：黑名单 - 检测直接危险 API 访问
    const dangerousPatterns = [
      /eval\s*\(/,
      /Function\s*\(/,
      /setTimeout\s*\(\s*["']/,
      /setInterval\s*\(\s*["']/,
      /document\b/,
      /window\b/,
      /globalThis\b/,
      /self\b(?!\.onmessage)/,
      /localStorage\b/,
      /sessionStorage\b/,
      /fetch\s*\(/,
      /XMLHttpRequest/,
      /WebSocket\s*\(/,
      /import\s*\(/,
      /require\s*\(/,
      /module\b/,
      /__dirname/,
      /__filename/,
      /process\b/,
      /child_process/,
      /\bfs\b/,
      /\bpath\b/,
      /\bhttp\b/,
      /\bhttps\b/,
      /<script/i,
      /javascript:/i,
      /onerror\s*=/i,
      /onclick\s*=/i,
      /navigator\b/,
      /IndexedDB\b/,
      /Worker\s*\(/,
      /SharedArrayBuffer\b/,
    ];

    for (const pattern of dangerousPatterns) {
      if (pattern.test(code)) {
        throw new Error(`插件代码包含危险模式: ${pattern.toString()}`);
      }
    }

    console.log("[PluginSandbox] 插件代码安全检查通过");
  }

  async execute(pluginId: string, data: Record<string, unknown>): Promise<PluginResult> {
    const startTime = Date.now();
    const plugin = this.plugins.get(pluginId);

    if (!plugin) {
      return {
        success: false,
        error: `插件不存在: ${pluginId}`,
        executionTime: 0,
      };
    }

    if (!plugin.enabled) {
      return {
        success: false,
        error: `插件未启用: ${plugin.name}`,
        executionTime: 0,
      };
    }

    console.log("[PluginSandbox] 开始执行插件:", plugin.name);

    return new Promise((resolve) => {
      try {
        const wrappedCode = this.wrapPluginCode(plugin.code, {
          pluginId: plugin.id,
          timestamp: new Date().toISOString(),
          version: plugin.version,
        });

        const blob = new Blob([wrappedCode], { type: "application/javascript" });
        const workerUrl = URL.createObjectURL(blob);

        this.terminateCurrentWorker();

        this.worker = new Worker(workerUrl);

        const timeoutId = setTimeout(() => {
          this.terminateCurrentWorker();
          URL.revokeObjectURL(workerUrl);
          resolve({
            success: false,
            error: `插件执行超时（${this.config.timeout}ms）`,
            executionTime: this.config.timeout,
          });
        }, this.config.timeout);

        this.timeoutId = timeoutId;

        this.worker.onmessage = (e) => {
          clearTimeout(timeoutId);
          this.terminateCurrentWorker();
          URL.revokeObjectURL(workerUrl);

          const result = e.data;
          console.log(
            "[PluginSandbox] 插件执行完成:",
            plugin.name,
            "耗时:",
            Date.now() - startTime,
            "ms",
          );

          resolve({
            success: result.success !== false,
            data: result.data,
            error: result.error,
            executionTime: Date.now() - startTime,
          });
        };

        this.worker.onerror = (e) => {
          clearTimeout(timeoutId);
          this.terminateCurrentWorker();
          URL.revokeObjectURL(workerUrl);

          console.error("[PluginSandbox] 插件执行错误:", plugin.name, e);

          resolve({
            success: false,
            error: e.message || "插件执行失败",
            executionTime: Date.now() - startTime,
          });
        };

        this.worker.postMessage({ type: "execute", data });
      } catch (error: unknown) {
        console.error("[PluginSandbox] 插件执行异常:", plugin.name, error);

        resolve({
          success: false,
          error: error instanceof Error ? error.message : String(error),
          executionTime: Date.now() - startTime,
        });
      }
    });
  }

  private wrapPluginCode(code: string, metadata: Record<string, unknown>): string {
    const allowedAPIs = this.config.allowedAPIs.join(", ");

    return `
      const __metadata__ = ${JSON.stringify(metadata)};
      const __allowedAPIs__ = [${allowedAPIs
        .split(", ")
        .map((api) => `'${api}'`)
        .join(", ")}];

      const __safeConsole__ = {
        log: console.log,
        warn: console.warn,
        error: console.error
      };

      self.onmessage = async function(e) {
        if (e.data.type === 'execute') {
          try {
            const __inputData__ = e.data.data;

            const __executePlugin__ = async function() {
              ${code}
            };

            const __result__ = await __executePlugin__(__inputData__);

            self.postMessage({
              success: true,
              data: __result__
            });
          } catch (error) {
            self.postMessage({
              success: false,
              error: error.message || String(error)
            });
          }
        }
      };

      self.postMessage({ type: 'ready' });
    `;
  }

  private terminateCurrentWorker(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }

    if (this.timeoutId !== null) {
      clearTimeout(this.timeoutId);
      this.timeoutId = null;
    }
  }

  terminateAll(): void {
    this.terminateCurrentWorker();
    this.plugins.clear();
    console.log("[PluginSandbox] 所有插件已终止");
  }

  createPluginTemplate(name: string): Plugin {
    return {
      id: `plugin-${Date.now()}`,
      name,
      version: "1.0.0",
      author: "User",
      description: `自定义插件: ${name}`,
      code: `// 插件代码
// data 包含输入数据
// 返回处理结果
return function(data) {
  console.log('处理数据:', data);
  return { processed: true, result: data };
};`,
      permissions: [],
      enabled: false,
      createdAt: new Date().toISOString(),
    };
  }

  exportPlugin(pluginId: string): string | null {
    const plugin = this.plugins.get(pluginId);
    if (!plugin) return null;

    return JSON.stringify(plugin, null, 2);
  }

  importPlugin(jsonString: string): Plugin | null {
    try {
      const plugin = JSON.parse(jsonString) as Plugin;

      if (!plugin.id || !plugin.name || !plugin.code) {
        throw new Error("插件格式无效");
      }

      this.validatePluginCode(plugin.code);

      plugin.id = `${plugin.id}-${Date.now()}`;
      plugin.createdAt = new Date().toISOString();

      this.registerPlugin(plugin);
      return plugin;
    } catch (error: unknown) {
      console.error(
        "[PluginSandbox] 插件导入失败:",
        error instanceof Error ? error.message : String(error),
      );
      return null;
    }
  }
}

export default new PluginSandbox();
