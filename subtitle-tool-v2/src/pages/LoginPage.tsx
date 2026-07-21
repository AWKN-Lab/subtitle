import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useAuthStore } from "../hooks/useAuthStore";
import { userService } from "../services/userService";
import QRCode from "qrcode";

type LoginTab = "password" | "phone" | "wechat";

export default function LoginPage() {
  const navigate = useNavigate();
  const { login, loginByPhone, register, isAuthenticated } =
    useAuthStore();

  const [tab, setTab] = useState<LoginTab>("password");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [countdown, setCountdown] = useState(0);
  const [qrCodeUrl, setQrCodeUrl] = useState("");

  const [error, setError] = useState("");
  const [isRegister, setIsRegister] = useState(false);

  useEffect(() => {
    if (isAuthenticated) {
      navigate("/", { replace: true });
    }
  }, [isAuthenticated, navigate]);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setTimeout(() => setCountdown(countdown - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  useEffect(() => {
    if (tab !== "wechat") return;
    let cancelled = false;
    (async () => {
      try {
        const result = await userService.getWechatQrcode();
        if (cancelled) return;
        const dataUrl = await QRCode.toDataURL(result.url, {
          width: 200,
          margin: 2,
        });
        if (!cancelled) setQrCodeUrl(dataUrl);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "获取二维码失败");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tab]);

  const handleSendCode = useCallback(async () => {
    if (!phone || countdown > 0) return;
    try {
      setError("");
      await userService.sendCode(phone);
      setCountdown(60);
    } catch (e) {
      setError(e instanceof Error ? e.message : "发送验证码失败");
    }
  }, [phone, countdown]);

  const handlePasswordSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!username || !password) return;
      try {
        setError("");
        if (isRegister) {
          await register(username, password);
        } else {
          await login(username, password);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "操作失败");
      }
    },
    [username, password, isRegister, login, register]
  );

  const handlePhoneSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!phone || !code) return;
      try {
        setError("");
        await loginByPhone(phone, code);
      } catch (e) {
        setError(e instanceof Error ? e.message : "登录失败");
      }
    },
    [phone, code, loginByPhone]
  );

  const tabs: { key: LoginTab; label: string }[] = [
    { key: "password", label: "密码登录" },
    { key: "phone", label: "手机登录" },
    { key: "wechat", label: "微信登录" },
  ];

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900">
      <div className="w-full max-w-md rounded-2xl bg-white/10 p-8 shadow-2xl backdrop-blur-sm">
        <h1 className="mb-8 text-center text-3xl font-bold text-white">
          智影字幕通
        </h1>

        {error && (
          <div className="mb-4 rounded-lg bg-red-500/20 px-4 py-3 text-center text-sm text-red-300">
            {error}
          </div>
        )}

        <div className="mb-6 flex rounded-lg bg-white/5 p-1">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => {
                setTab(t.key);
                setError("");
              }}
              className={`flex-1 rounded-md py-2 text-sm font-medium transition-colors ${
                tab === t.key
                  ? "bg-blue-600 text-white shadow"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === "password" && (
          <form onSubmit={handlePasswordSubmit} className="space-y-4">
            <input
              type="text"
              placeholder="用户名"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-white/5 px-4 py-3 text-white placeholder-slate-500 outline-none focus:border-blue-500"
            />
            <input
              type="password"
              placeholder="密码"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-white/5 px-4 py-3 text-white placeholder-slate-500 outline-none focus:border-blue-500"
            />
            <button
              type="submit"
              className="w-full rounded-lg bg-blue-600 py-3 font-medium text-white transition-colors hover:bg-blue-700"
            >
              {isRegister ? "注册" : "登录"}
            </button>
            <p className="text-center text-sm text-slate-400">
              {isRegister ? "已有账号？" : "没有账号？"}
              <button
                type="button"
                onClick={() => {
                  setIsRegister(!isRegister);
                  setError("");
                }}
                className="ml-1 text-blue-400 hover:text-blue-300"
              >
                {isRegister ? "去登录" : "立即注册"}
              </button>
            </p>
          </form>
        )}

        {tab === "phone" && (
          <form onSubmit={handlePhoneSubmit} className="space-y-4">
            <input
              type="tel"
              placeholder="手机号"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-white/5 px-4 py-3 text-white placeholder-slate-500 outline-none focus:border-blue-500"
            />
            <div className="flex gap-3">
              <input
                type="text"
                placeholder="验证码"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="flex-1 rounded-lg border border-white/10 bg-white/5 px-4 py-3 text-white placeholder-slate-500 outline-none focus:border-blue-500"
              />
              <button
                type="button"
                onClick={handleSendCode}
                disabled={countdown > 0 || !phone}
                className="shrink-0 rounded-lg bg-blue-600 px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {countdown > 0 ? `${countdown}s` : "发送验证码"}
              </button>
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-blue-600 py-3 font-medium text-white transition-colors hover:bg-blue-700"
            >
              登录
            </button>
          </form>
        )}

        {tab === "wechat" && (
          <div className="flex flex-col items-center space-y-4 py-4">
            {qrCodeUrl ? (
              <img
                src={qrCodeUrl}
                alt="微信扫码登录"
                className="h-[200px] w-[200px] rounded-lg"
              />
            ) : (
              <div className="flex h-[200px] w-[200px] items-center justify-center rounded-lg bg-white/5 text-slate-500">
                加载中...
              </div>
            )}
            <p className="text-sm text-slate-400">请使用微信扫描二维码登录</p>
          </div>
        )}
      </div>
    </div>
  );
}
