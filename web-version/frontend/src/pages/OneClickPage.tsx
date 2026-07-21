import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { PIPELINE_PRESETS, type PipelinePreset } from "../constants/presets";
import { fileApi } from "../services/api";

export default function OneClickPage() {
  const navigate = useNavigate();
  const [selectedPreset, setSelectedPreset] = useState<PipelinePreset | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !selectedPreset) return;
    setUploading(true);
    setUploadProgress(0);
    try {
      const resp = await fileApi.upload(file, (progress) => {
        setUploadProgress(Math.round(progress * 100));
      });
      const fileId = resp.data.id || resp.data.file_id;
      if (fileId) navigate(`/workspace/${fileId}`);
    } catch (err) {
      console.error("[OneClick] 上传失败:", err);
      alert("上传失败，请重试");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="max-w-4xl mx-auto px-6 py-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">一键处理</h1>
        <p className="text-gray-500 mt-1">选择预设场景，上传视频，自动完成全流程</p>
      </div>
      <div className="mb-8">
        <h2 className="text-sm font-semibold text-gray-700 mb-3">选择预设</h2>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          {PIPELINE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              className={`p-4 rounded-lg border-2 text-left transition-colors ${
                selectedPreset?.id === preset.id
                  ? "border-cyan-500 bg-cyan-50"
                  : "border-gray-200 hover:border-gray-300"
              }`}
              onClick={() => setSelectedPreset(preset)}
            >
              <div className="font-semibold text-gray-800">{preset.label}</div>
              <div className="text-xs text-gray-500 mt-1">{preset.description}</div>
            </button>
          ))}
        </div>
      </div>
      {selectedPreset && (
        <div className="bg-white rounded-lg shadow p-6">
          <h2 className="text-sm font-semibold text-gray-700 mb-3">上传视频</h2>
          <div className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center">
            {uploading ? (
              <div>
                <div className="w-full h-2 bg-gray-200 rounded-full overflow-hidden mb-3">
                  <div className="h-full bg-cyan-500 rounded-full transition-all" style={{ width: `${uploadProgress}%` }} />
                </div>
                <p className="text-sm text-gray-500">上传中 {uploadProgress}%</p>
              </div>
            ) : (
              <label className="cursor-pointer">
                <svg className="w-12 h-12 mx-auto text-gray-400 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                </svg>
                <p className="text-sm text-gray-600">点击选择视频文件</p>
                <p className="text-xs text-gray-400 mt-1">支持 MP4、AVI、MOV、MKV 格式</p>
                <input type="file" accept="video/*" className="hidden" onChange={handleFileSelect} />
              </label>
            )}
          </div>
          <div className="mt-4 p-3 bg-gray-50 rounded-md">
            <p className="text-xs text-gray-500">
              将自动执行：提取音频 → 语音转写（{selectedPreset.sourceLang}）→ 翻译（→ {selectedPreset.targetLang}）→ 配音 → 合成视频
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
