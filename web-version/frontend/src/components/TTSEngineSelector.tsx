type TTSEngine = "edge" | "piper" | "mms" | "gptsovits" | "minimax";

interface TTSEngineSelectorProps {
  currentEngine: TTSEngine;
  onEngineChange: (engine: TTSEngine) => void;
}

const ENGINES: { id: TTSEngine; name: string; desc: string }[] = [
  { id: "edge", name: "Edge TTS", desc: "免费·多语言·高质量" },
  { id: "piper", name: "Piper", desc: "本地·快速·轻量" },
  { id: "mms", name: "MMS", desc: "Meta·多语言·小语种" },
  { id: "gptsovits", name: "GPT-SoVITS", desc: "高质量·可克隆" },
  { id: "minimax", name: "MiniMax", desc: "云端·高质量·中文优" },
];

export default function TTSEngineSelector({
  currentEngine,
  onEngineChange,
}: TTSEngineSelectorProps) {
  return (
    <div>
      <label className="block text-xs text-gray-500 mb-1.5">引擎</label>
      <div className="grid grid-cols-2 gap-1.5">
        {ENGINES.map((e) => (
          <button
            key={e.id}
            className={`px-2 py-1.5 rounded-md text-xs font-medium transition-colors ${
              currentEngine === e.id
                ? "bg-cyan-500 text-white"
                : "bg-gray-100 text-gray-600 hover:bg-gray-200"
            }`}
            onClick={() => onEngineChange(e.id)}
          >
            {e.name}
          </button>
        ))}
      </div>
    </div>
  );
}
