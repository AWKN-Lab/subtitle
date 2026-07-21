// Sourced from subtitle-tool-v2 desktop ControlPanel and DubbingPanel.
export const SOURCE_LANGUAGE_OPTIONS = [
  { value: 'auto', label: '自动检测' },
  { value: 'zh', label: '中文' },
  { value: 'en', label: '英语' },
  { value: 'ja', label: '日语' },
  { value: 'ko', label: '韩语' },
  { value: 'th', label: '泰语' },
  { value: 'vi', label: '越南语' },
  { value: 'id', label: '印尼语' },
  { value: 'ms', label: '马来语' },
  { value: 'tl', label: '菲律宾语' },
  { value: 'ru', label: '俄语' },
  { value: 'fr', label: '法语' },
  { value: 'de', label: '德语' },
  { value: 'es', label: '西班牙语' },
  { value: 'pt', label: '葡萄牙语' },
  { value: 'it', label: '意大利语' },
  { value: 'hi', label: '印地语' },
  { value: 'ar', label: '阿拉伯语' },
  { value: 'tr', label: '土耳其语' },
  { value: 'nl', label: '荷兰语' },
  { value: 'pl', label: '波兰语' },
  { value: 'uk', label: '乌克兰语' },
] as const

export const TARGET_LANGUAGE_OPTIONS = SOURCE_LANGUAGE_OPTIONS.filter((item) => item.value !== 'auto')

export const DUBBING_LANGUAGE_OPTIONS = TARGET_LANGUAGE_OPTIONS

export const TTS_ENGINE_OPTIONS = [
  { value: 'edge', label: 'Edge 在线语音' },
  { value: 'piper', label: 'Piper 本地语音' },
  { value: 'minimax', label: 'MiniMax AI 语音' },
] as const

export type TtsEngine = (typeof TTS_ENGINE_OPTIONS)[number]['value']

export const DUBBING_LANGUAGE_MAP: Record<string, string> = {
  en: 'en',
  tl: 'fil',
  ja: 'ja',
  zh: 'zh',
}

export type VoiceOption = { value: string; label: string }

export const TTS_VOICES: Record<TtsEngine, Record<string, VoiceOption[]>> = {
  edge: {
    en: [
      { value: 'en-US-AriaNeural', label: 'Aria (女声, 自然)' },
      { value: 'en-US-JennyNeural', label: 'Jenny (女声, 自然)' },
      { value: 'en-US-GuyNeural', label: 'Guy (男声, 自然)' },
      { value: 'en-US-SaraNeural', label: 'Sara (女声, 自然)' },
      { value: 'en-GB-SoniaNeural', label: 'Sonia (女声, 英式)' },
    ],
    zh: [
      { value: 'zh-CN-XiaoxiaoNeural', label: '晓晓 (女声, 自然)' },
      { value: 'zh-CN-YunxiNeural', label: '云希 (男声, 自然)' },
      { value: 'zh-CN-XiaoyiNeural', label: '晓伊 (女声, 自然)' },
    ],
    fil: [
      { value: 'fil-PH-AngeloNeural', label: 'Angelo (男声, 菲律宾)' },
      { value: 'fil-PH-BlessicaNeural', label: 'Blessica (女声, 菲律宾)' },
    ],
    ja: [
      { value: 'ja-JP-NanamiNeural', label: 'Nanami (女声, 日语)' },
      { value: 'ja-JP-KeitaNeural', label: 'Keita (男声, 日语)' },
    ],
    ko: [{ value: 'ko-KR-SunHiNeural', label: 'SunHi (女声, 韩语)' }],
    th: [{ value: 'th-TH-PremwadeeNeural', label: 'Premwadee (女声, 泰语)' }],
    vi: [{ value: 'vi-VN-HoaiMyNeural', label: 'HoaiMy (女声, 越南语)' }],
    id: [{ value: 'id-ID-GadisNeural', label: 'Gadis (女声, 印尼语)' }],
    ms: [{ value: 'ms-MY-YasminNeural', label: 'Yasmin (女声, 马来语)' }],
    ru: [{ value: 'ru-RU-SvetlanaNeural', label: 'Svetlana (女声, 俄语)' }],
    fr: [{ value: 'fr-FR-DeniseNeural', label: 'Denise (女声, 法语)' }],
    de: [{ value: 'de-DE-KatjaNeural', label: 'Katja (女声, 德语)' }],
    es: [{ value: 'es-ES-ElviraNeural', label: 'Elvira (女声, 西班牙语)' }],
    pt: [{ value: 'pt-BR-FranciscaNeural', label: 'Francisca (女声, 葡萄牙语)' }],
    it: [{ value: 'it-IT-ElsaNeural', label: 'Elsa (女声, 意大利语)' }],
    hi: [{ value: 'hi-IN-SwaraNeural', label: 'Swara (女声, 印地语)' }],
    ar: [{ value: 'ar-SA-ZariyahNeural', label: 'Zariyah (女声, 阿拉伯语)' }],
    tr: [{ value: 'tr-TR-EmelNeural', label: 'Emel (女声, 土耳其语)' }],
    nl: [{ value: 'nl-NL-ColetteNeural', label: 'Colette (女声, 荷兰语)' }],
    pl: [{ value: 'pl-PL-AgnieszkaNeural', label: 'Agnieszka (女声, 波兰语)' }],
    uk: [{ value: 'uk-UA-PolinaNeural', label: 'Polina (女声, 乌克兰语)' }],
  },
  piper: {
    en: [
      { value: 'en_US-lessac-high', label: 'Lessac (女声, 高质量)' },
      { value: 'en_US-lessac-medium', label: 'Lessac (女声, 中等)' },
      { value: 'en_US-amy-medium', label: 'Amy (女声, 本地)' },
      { value: 'en_US-joe-medium', label: 'Joe (男声, 本地)' },
    ],
    zh: [
      { value: 'zh_CN-xiao_ya-medium', label: '小雅 (女声, 本地)' },
      { value: 'zh_CN-chaowen-medium', label: '超文 (男声, 本地)' },
    ],
    fil: [],
    ja: [],
  },
  minimax: {
    en: [
      { value: 'Aiden', label: 'Aiden (男声, 英语)' },
      { value: 'Aria', label: 'Aria (女声, 英语)' },
      { value: 'Emily', label: 'Emily (女声, 英语)' },
    ],
    zh: [
      { value: 'male-qn-qingse', label: '青涩男声' },
      { value: 'female-shaonv', label: '少女女声' },
      { value: 'female-yujie', label: '御姐女声' },
      { value: 'male-qn-jingying', label: '精英男声' },
      { value: 'presenter_male', label: '主持人男声' },
      { value: 'presenter_female', label: '主持人女声' },
    ],
    ja: [
      { value: 'Japanese_Male', label: '日本語男声' },
      { value: 'Japanese_Female', label: '日本語女声' },
    ],
    ko: [
      { value: 'Korean_Male', label: '한국어 남성' },
      { value: 'Korean_Female', label: '한국어 여성' },
    ],
  },
}

export function getVoiceLanguageCode(language: string) {
  return DUBBING_LANGUAGE_MAP[language] || language || 'en'
}

export function getVoicesFor(engine: TtsEngine, language: string) {
  return TTS_VOICES[engine]?.[getVoiceLanguageCode(language)] || []
}

export function getDefaultVoice(engine: TtsEngine, language: string) {
  return getVoicesFor(engine, language)[0]?.value || 'en-US-AriaNeural'
}

export function getLanguageLabel(value: string) {
  return (
    SOURCE_LANGUAGE_OPTIONS.find((item) => item.value === value)?.label ||
    TARGET_LANGUAGE_OPTIONS.find((item) => item.value === value)?.label ||
    DUBBING_LANGUAGE_OPTIONS.find((item) => item.value === value)?.label ||
    value
  )
}
