export interface PipelinePreset {
  id: string;
  label: string;
  sourceLang: string;
  targetLang: string;
  dubbingVoice: string;
  description: string;
}

export const PIPELINE_PRESETS: PipelinePreset[] = [
  { id: "zh-en", label: "中文 → 英文", sourceLang: "zh", targetLang: "en", dubbingVoice: "en-US-AriaNeural", description: "中文视频转英文配音" },
  { id: "zh-fil", label: "中文 → 菲律宾语", sourceLang: "zh", targetLang: "fil", dubbingVoice: "fil-PH-AngeloNeural", description: "中文视频转菲律宾语配音" },
  { id: "ja-en", label: "日文 → 英文", sourceLang: "ja", targetLang: "en", dubbingVoice: "en-US-AriaNeural", description: "日文视频转英文配音" },
  { id: "ja-fil", label: "日文 → 菲律宾语", sourceLang: "ja", targetLang: "fil", dubbingVoice: "fil-PH-AngeloNeural", description: "日文视频转菲律宾语配音" },
  { id: "en-zh", label: "英文 → 中文", sourceLang: "en", targetLang: "zh", dubbingVoice: "zh-CN-XiaoxiaoNeural", description: "英文视频转中文配音" },
  { id: "en-ja", label: "英文 → 日文", sourceLang: "en", targetLang: "ja", dubbingVoice: "ja-JP-NanamiNeural", description: "英文视频转日文配音" },
];
