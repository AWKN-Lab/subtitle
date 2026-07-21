export const LANG_OPTIONS: Record<string, string> = {
  zh: "中文",
  en: "英语",
  ja: "日语",
  ko: "韩语",
  tl: "菲律宾语",
  th: "泰语",
  vi: "越南语",
  id: "印尼语",
  ms: "马来语",
  ru: "俄语",
  fr: "法语",
  de: "德语",
  es: "西班牙语",
  pt: "葡萄牙语",
  it: "意大利语",
  hi: "印地语",
  ar: "阿拉伯语",
  tr: "土耳其语",
  nl: "荷兰语",
  pl: "波兰语",
  uk: "乌克兰语",
};

export const SOURCE_LANG_OPTIONS: Record<string, string> = {
  auto: "自动检测",
  ...LANG_OPTIONS,
};
