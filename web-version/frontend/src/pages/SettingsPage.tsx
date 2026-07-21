import { useState, useEffect } from "react";
import { Save, RotateCw } from "lucide-react";

interface AppSettings {
  defaultSourceLanguage: string;
  defaultTargetLanguage: string;
  autoSaveInterval: number;
  subtitleFontSize: number;
  subtitleColor: string;
  subtitlePosition: "top" | "bottom" | "middle";
  defaultDubbingEngine: string;
  defaultDubbingVoice: string;
}

const DEFAULT_SETTINGS: AppSettings = {
  defaultSourceLanguage: "auto",
  defaultTargetLanguage: "en",
  autoSaveInterval: 30,
  subtitleFontSize: 24,
  subtitleColor: "#FFFFFF",
  subtitlePosition: "bottom",
  defaultDubbingEngine: "edge",
  defaultDubbingVoice: "zh-CN-XiaoxiaoNeural",
};

const STORAGE_KEY = "awkn-subtitle-settings";

function loadSettings(): AppSettings {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return { ...DEFAULT_SETTINGS, ...JSON.parse(saved) };
  } catch {}
  return { ...DEFAULT_SETTINGS };
}

function saveSettings(settings: AppSettings): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}

const LANG_OPTIONS: Record<string, string> = {
  auto: "自动检测",
  zh: "中文",
  en: "英文",
  ja: "日文",
  fil: "菲律宾语",
  ko: "韩文",
  fr: "法文",
  de: "德文",
  es: "西班牙文",
};

const ENGINE_OPTIONS: Record<string, string> = {
  edge: "Edge TTS",
  piper: "Piper",
  mms: "MMS",
  gptsovits: "GPT-SoVITS",
  minimax: "MiniMax",
};

export default function SettingsPage() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setSettings(loadSettings());
  }, []);

  const update = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
    setSaved(false);
  };

  const handleSave = () => {
    saveSettings(settings);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const handleReset = () => {
    setSettings({ ...DEFAULT_SETTINGS });
    localStorage.removeItem(STORAGE_KEY);
    setSaved(false);
  };

  return (
    <div className="max-w-2xl">
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">设置</h1>
          <p className="text-gray-500 mt-1">自定义默认语言、字幕样式和配音偏好</p>
        </div>
        <div className="flex gap-3">
          <button
            onClick={handleReset}
            className="flex items-center gap-2 px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50"
          >
            <RotateCw className="w-4 h-4" />
            重置默认
          </button>
          <button
            onClick={handleSave}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-white ${
              saved ? "bg-green-600" : "bg-primary-600 hover:bg-primary-700"
            }`}
          >
            <Save className="w-4 h-4" />
            {saved ? "已保存" : "保存设置"}
          </button>
        </div>
      </div>

      <div className="space-y-6">
        <Section title="默认语言">
          <Field label="源语言">
            <select
              value={settings.defaultSourceLanguage}
              onChange={(e) => update("defaultSourceLanguage", e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
            >
              {Object.entries(LANG_OPTIONS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </Field>
          <Field label="目标语言">
            <select
              value={settings.defaultTargetLanguage}
              onChange={(e) => update("defaultTargetLanguage", e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
            >
              {Object.entries(LANG_OPTIONS)
                .filter(([v]) => v !== "auto")
                .map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
            </select>
          </Field>
        </Section>

        <Section title="字幕样式">
          <Field label="默认字号">
            <input
              type="number"
              min={12}
              max={72}
              value={settings.subtitleFontSize}
              onChange={(e) => update("subtitleFontSize", Number(e.target.value))}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
            />
          </Field>
          <Field label="默认颜色">
            <div className="flex items-center gap-3">
              <input
                type="color"
                value={settings.subtitleColor}
                onChange={(e) => update("subtitleColor", e.target.value)}
                className="w-10 h-10 rounded border border-gray-300 cursor-pointer"
              />
              <span className="text-sm text-gray-500 font-mono">{settings.subtitleColor}</span>
            </div>
          </Field>
          <Field label="默认位置">
            <select
              value={settings.subtitlePosition}
              onChange={(e) => update("subtitlePosition", e.target.value as "top" | "bottom" | "middle")}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
            >
              <option value="bottom">底部</option>
              <option value="top">顶部</option>
              <option value="middle">居中</option>
            </select>
          </Field>
        </Section>

        <Section title="配音偏好">
          <Field label="默认引擎">
            <select
              value={settings.defaultDubbingEngine}
              onChange={(e) => update("defaultDubbingEngine", e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
            >
              {Object.entries(ENGINE_OPTIONS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </Field>
          <Field label="默认声音">
            <input
              type="text"
              value={settings.defaultDubbingVoice}
              onChange={(e) => update("defaultDubbingVoice", e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
            />
          </Field>
        </Section>

        <Section title="其他">
          <Field label="自动保存间隔（秒）">
            <input
              type="number"
              min={5}
              max={300}
              value={settings.autoSaveInterval}
              onChange={(e) => update("autoSaveInterval", Number(e.target.value))}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
            />
          </Field>
        </Section>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-lg shadow p-6">
      <h2 className="text-lg font-semibold text-gray-900 mb-4">{title}</h2>
      <div className="space-y-4">{children}</div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
      {children}
    </div>
  );
}
