/**
 * AI 服务适配层 - 转写和翻译模块
 * 支持本地 Whisper API 和 Argos Translate
 */

import { SubtitleSegment } from "../types";
import { servicesConfig } from "../config/services";

const WHISPER_API_URL = servicesConfig.whisperUrl;
const TRANSLATE_API_URL = servicesConfig.translateUrl;

/**
 * 根据文件扩展名判断 MIME 类型
 */
function getMimeType(filePath: string): string {
  const ext = filePath.toLowerCase().split(".").pop() || "";
  const mimeTypes: Record<string, string> = {
    aac: "audio/aac",
    mp3: "audio/mpeg",
    mp4: "audio/mp4",
    wav: "audio/wav",
    flac: "audio/flac",
    ogg: "audio/ogg",
    m4a: "audio/mp4",
    wma: "audio/x-ms-wma",
    webm: "audio/webm",
  };
  return mimeTypes[ext] || "audio/aac"; // 默认值
}

class AIService {
  /**
   * 转写音频为字幕
   * audioPath: 本地音频文件路径，通过 Tauri 读取后上传
   * sourceLanguage: 源语言代码（如 'ja', 'zh', 'en'），不传则自动检测
   * orientation: 视频方向（portrait=竖屏 / landscape=横屏），用于智能断句
   * signal: AbortSignal，用于中止转写
   */
  async transcribe(
    audioPath: string,
    sourceLanguage?: string,
    orientation?: string,
    signal?: AbortSignal,
  ): Promise<SubtitleSegment[]> {
    console.log(
      "[AI Service] 开始转写音频:",
      audioPath,
      "源语言:",
      sourceLanguage || "自动检测",
      "方向:",
      orientation || "未指定",
    );

    try {
      let audioFile: File;
      const mimeType = getMimeType(audioPath);
      const ext = audioPath.toLowerCase().split(".").pop() || "aac";

      // 优先使用 Tauri 读取本地文件
      if (window.__TAURI__) {
        try {
          // 方法1：尝试 Rust read_temp_file 命令（不依赖 FS 插件权限）
          const { invoke } = await import("@tauri-apps/api/core");
          const base64Data = await invoke<string>("read_temp_file", { filePath: audioPath });
          const binaryStr = atob(base64Data);
          const bytes = new Uint8Array(binaryStr.length);
          for (let i = 0; i < binaryStr.length; i++) {
            bytes[i] = binaryStr.charCodeAt(i);
          }
          const audioBlob = new Blob([bytes], { type: mimeType });
          if (audioBlob.size > 500 * 1024 * 1024) {
            throw new Error(
              `音频文件过大 (${(audioBlob.size / 1024 / 1024).toFixed(1)}MB)，请使用较短的视频`,
            );
          }
          audioFile = new File([audioBlob], `audio.${ext}`, { type: mimeType });
          console.log(
            "[AI Service] 通过 Rust read_temp_file 读取音频成功, MIME:",
            mimeType,
            "大小:",
            audioBlob.size,
            "bytes",
          );
        } catch (rustError) {
          console.warn(
            "[AI Service] Rust read_temp_file 失败，尝试 FS 插件:",
            (rustError as Error).message,
          );
          try {
            const fsModule = await import("@tauri-apps/plugin-fs");
            const contents = await fsModule.readFile(audioPath);
            const audioBlob = new Blob([contents], { type: mimeType });
            audioFile = new File([audioBlob], `audio.${ext}`, { type: mimeType });
            console.log(
              "[AI Service] 通过 FS 插件读取音频成功, MIME:",
              mimeType,
              "大小:",
              audioBlob.size,
              "bytes",
            );
          } catch (fsError) {
            console.error("[AI Service] 所有 Tauri 读取方式均失败:", fsError);
            throw new Error(`无法读取音频文件: ${audioPath} (${(fsError as Error).message})`);
          }
        }
      } else {
        const audioUrl = `${servicesConfig.backendUrl}/v1/files/${audioPath}/audio`;
        const audioResponse = await fetch(audioUrl);
        if (!audioResponse.ok) {
          throw new Error(`无法读取音频文件: ${audioResponse.statusText}`);
        }
        const audioBlob = await audioResponse.blob();
        audioFile = new File([audioBlob], `audio.${ext}`, { type: mimeType });
      }

      // 上传到 Whisper API
      const formData = new FormData();
      formData.append("audio", audioFile);
      if (sourceLanguage) {
        formData.append("language", sourceLanguage);
      }
      if (orientation) {
        formData.append("orientation", orientation);
      }

      console.log("[AI Service] 上传音频到 Whisper API...");
      const response = await fetch(WHISPER_API_URL, {
        method: "POST",
        body: formData,
        signal,
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error("[AI Service] Whisper API 错误:", errorText);
        throw new Error(`API 请求失败: ${response.status} - ${errorText}`);
      }

      const result = await response.json();

      if (!result.success) {
        throw new Error(result.detail || "转写失败");
      }

      console.log("[AI Service] 转写完成，共生成", result.segments?.length || 0, "条字幕");
      return result.segments as SubtitleSegment[];
    } catch (error: unknown) {
      if (error instanceof Error && error.name === "AbortError") {
        console.log("[AI Service] 转写已中止");
        throw new Error("__ABORTED__");
      }
      console.error("[AI Service] 转写失败:", error);
      throw error;
    }
  }

  /**
   * 翻译字幕 - 调用 Argos Translate API
   * sourceLanguage: 源语言，默认中文 'zh'
   */
  async translate(
    subtitles: SubtitleSegment[],
    targetLanguage: string,
    sourceLanguage: string = "zh",
  ): Promise<SubtitleSegment[]> {
    console.log("[AI Service] 开始翻译字幕");
    console.log("[AI Service] 源语言:", sourceLanguage, "目标语言:", targetLanguage);

    // 检查是否跳过真实翻译（仅开发环境可用）
    const skipRealTranslation = import.meta.env.DEV && (window as any).__SKIP_REAL_TRANSLATION__;
    if (skipRealTranslation) {
      console.log("[AI Service] 跳过真实翻译，使用模拟翻译");
      return this.getMockTranslate(subtitles, targetLanguage, sourceLanguage);
    }

    try {
      const controller = new AbortController();
      // 增加到 5 分钟超时，因为 stanza 模型下载可能需要较长时间
      const timeoutId = setTimeout(() => {
        console.warn("[AI Service] 翻译超时（5分钟），中止请求");
        controller.abort();
      }, 300000);

      const response = await fetch(TRANSLATE_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          segments: subtitles.map((sub) => ({
            id: sub.id,
            startTime: sub.startTime,
            endTime: sub.endTime,
            sourceText: sub.sourceText,
          })),
          source_lang: sourceLanguage,
          target_lang: targetLanguage,
          max_chars_per_line: 40,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`翻译 API 请求失败: ${response.statusText}`);
      }

      const result = await response.json();

      if (!result.success) {
        throw new Error(result.detail || "翻译失败");
      }

      const translatedMap = new Map<string, string>(
        result.segments.map(
          (seg: { id: string | number; translated_text: string }) =>
            [seg.id, seg.translated_text] as [string, string],
        ),
      );

      const translatedSubtitles = subtitles.map((sub) => ({
        ...sub,
        translatedText: translatedMap.get(sub.id) || sub.sourceText,
        status: "translated" as const,
      }));

      console.log("[AI Service] 翻译完成（使用真实翻译服务）");
      return translatedSubtitles;
    } catch (error: unknown) {
      if (error instanceof Error && error.name === "AbortError") {
        console.warn("[AI Service] 翻译请求超时，使用模拟翻译");
      } else {
        console.warn("[AI Service] 真实翻译服务不可用，使用模拟翻译:", error);
      }
      return this.getMockTranslate(subtitles, targetLanguage);
    }
  }

  /**
   * 高质量翻译 - 三步翻译管道（直译→反思→意译）
   * 需要设置 LLM API key 环境变量 (KIMI_API_KEY / MINIMAX_API_KEY / OPENAI_API_KEY)
   */
  async translateQuality(
    subtitles: SubtitleSegment[],
    targetLanguage: string,
    sourceLanguage: string = "zh",
    enableContext: boolean = true,
    enableReflection: boolean = true,
  ): Promise<SubtitleSegment[]> {
    console.log("[AI Service] 开始高质量翻译（三步翻译管道）");
    console.log("[AI Service] 源语言:", sourceLanguage, "目标语言:", targetLanguage);

    try {
      const response = await fetch("/api/translate-quality", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          segments: subtitles.map((sub) => ({
            id: sub.id,
            start: sub.startTime,
            end: sub.endTime,
            origin: sub.sourceText,
          })),
          target_lang: targetLanguage,
          source_lang: sourceLanguage,
          enable_context: enableContext,
          enable_reflection: enableReflection,
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || "高质量翻译失败");
      }

      const result = await response.json();

      if (!result.success) {
        throw new Error(result.detail || "高质量翻译失败");
      }

      // 将结果映射回 SubtitleSegment 格式
      // 使用 free 字段作为最终翻译结果
      const translatedSubtitles = subtitles.map((sub) => {
        const translated = result.segments.find((s: any) => s.id === sub.id);
        return {
          ...sub,
          translatedText: translated?.free || translated?.direct || sub.sourceText,
          status: "translated" as const,
          // 保留中间步骤结果（用于调试）
          _translationSteps: translated
            ? {
                origin: translated.origin,
                direct: translated.direct,
                reflect: translated.reflect,
                free: translated.free,
              }
            : undefined,
        };
      });

      console.log("[AI Service] 高质量翻译完成，提供者:", result.provider);
      return translatedSubtitles;
    } catch (error) {
      console.error("[AI Service] 高质量翻译失败:", error);
      throw error;
    }
  }

  /**
   * 模拟翻译（后备方案）
   */
  private getMockTranslate(
    subtitles: SubtitleSegment[],
    targetLanguage: string,
    sourceLanguage: string = "zh",
  ): Promise<SubtitleSegment[]> {
    return new Promise((resolve) => {
      // 根据字幕数量动态调整延迟时间，确保用户体验更合理
      const delay = Math.min(500 + subtitles.length * 100, 3000);
      console.log(`[AI Service] 模拟翻译延迟: ${delay}ms, ${sourceLanguage} -> ${targetLanguage}`);

      setTimeout(() => {
        // 如果不是中文源语言，给文本加前缀标识
        const sourcePrefix = sourceLanguage !== "zh" ? `[${sourceLanguage.toUpperCase()}] ` : "";

        const mockTranslations: Record<string, Record<string, string>> = {
          en: {
            欢迎观看本视频: "Welcome to this video",
            今天我们将学习如何快速掌握任何行业:
              "Today we will learn how to quickly master any industry",
            "首先，你需要了解这个行业的基础知识":
              "First, you need to understand the basics of this industry",
            "其次，找到这个行业的高手，向他们学习":
              "Second, find experts in this industry and learn from them",
            "最后，不断实践和反思，持续改进":
              "Finally, keep practicing and reflecting for continuous improvement",
            "通过以上步骤，你将能够快速入门并不断提升":
              "Through the above steps, you will be able to get started quickly and keep improving",
            "记住，成功的关键在于持续学习和实践":
              "Remember, the key to success lies in continuous learning and practice",
            祝你在学习的道路上一帆风顺: "Wish you success in your learning journey",
            大家好: "Hello everyone",
            谢谢观看: "Thanks for watching",
            请点赞订阅: "Please like and subscribe",
            下次再见: "See you next time",
          },
          ja: {
            欢迎观看本视频: "この動画へようこそ",
            今天我们将学习如何快速掌握任何行业:
              "今日は如何に快速に如何なる業界をマスターする方法を学びます",
            "首先，你需要了解这个行业的基础知识":
              "まず、この業界の基本知識を理解する必要があります",
            "其次，找到这个行业的高手，向他们学习": "次に、この業界の上手を見つけ学びます",
            "最后，不断实践和反思，持续改进": "最後に、絶えず実践と反省を続け、改善していきます",
            "通过以上步骤，你将能够快速入门并不断提升":
              "以上のステップを通じて、あなたは快速に入門し、続けることができます",
            "记住，成功的关键在于持续学习和实践":
              "成功の鍵は続けることと実践にあることを忘れないでください",
            祝你在学习的道路上一帆风顺: "あなたの学習の道がスムーズであることをお祈りします",
            大家好: "皆さん、こんにちは",
            谢谢观看: "ご視聴ありがとうございます",
            请点赞订阅: "いいねとチャンネル登録お願いします",
            下次再见: "次回お会いしましょう",
          },
          ko: {
            欢迎观看本视频: "이 비디오에 오신 것을 환영합니다",
            今天我们将学习如何快速掌握任何行业:
              "오늘은 어떻게 빠르게 어떤 분야든 마스터하는 방법을 배우겠습니다",
            "首先，你需要了解这个行业的基础知识": "먼저, 이 분야의 기본 지식을 이해해야 합니다",
            "其次，找到这个行业的高手，向他们学习": "둘째, 이 분야의 달인을 찾아 그들에게 배웁니다",
            "最后，不断实践和反思，持续改进":
              "마지막으로, 끊임없는 실천과 성찰을 통해 지속적으로 개선합니다",
            "通过以上步骤，你将能够快速入门并不断提升":
              "이상의 단계를 통해 당신은 빠르게 입문하고 계속 향상할 수 있습니다",
            "记住，成功的关键在于持续学习和实践": "성공의 핵심은 지속적인 학습과 실천에 있습니다",
            祝你在学习的道路上一帆风顺: "당신의 학습 여정이 순조롭기를 기원합니다",
            大家好: "안녕하세요 여러분",
            谢谢观看: "시청해 주셔서 감사합니다",
            请点赞订阅: "좋아요와 구독 부탁드립니다",
            下次再见: "다음에 만나요",
          },
          th: {
            欢迎观看本视频: "ยินดีต้อนรับสู่วิดีโอนี้",
            今天我们将学习如何快速掌握任何行业: "วันนี้เราจะเรียนรู้วิธีฝึกฝนให้ชำนาญวิชาชีพใดๆ ได้เร็ว",
            "首先，你需要了解这个行业的基础知识": "ก่อนอื่น คุณต้องเข้าใจพื้นฐานของอุตสาหกรรมนี้",
            "其次，找到这个行业的高手，向他们学习":
              "ประการที่สอง ค้นหาผู้เชี่ยวชาญในอุตสาหกรรมนี้และเรียนรู้จากพวกเขา",
            "最后，不断实践和反思，持续改进": "สุดท้าย ฝึกฝนและสะท้อนอย่างต่อเนื่องเพื่อปรับปรุงต่อไป",
            "通过以上步骤，你将能够快速入门并不断提升":
              "ด้วยขั้นตอนข้างต้น คุณจะสามารถเริ่มต้นได้เร็วและพัฒนาต่อไป",
            "记住，成功的关键在于持续学习和实践":
              "จำไว้ว่ากุญแจสำคัญของความสำเร็จคือการเรียนรู้และฝึกฝนอย่างต่อเนื่อง",
            祝你在学习的道路上一帆风顺: "ขอให้คุณประสบความสำเร็จในการเรียนรู้ของคุณ",
            大家好: "สวัสดีครับทุกๆ คน",
            谢谢观看: "ขอบคุณที่รับชม",
            请点赞订阅: "กดไลค์และติดตามด้วยนะครับ",
            下次再见: "แล้วพบกันใหม่ครับ",
          },
          vi: {
            欢迎观看本视频: "Chào mừng đến với video này",
            今天我们将学习如何快速掌握任何行业:
              "Hôm nay chúng ta sẽ học cách nhanh chóng nắm vững bất kỳ ngành nghề nào",
            "首先，你需要了解这个行业的基础知识":
              "Trước tiên, bạn cần hiểu kiến thức cơ bản của ngành này",
            "其次，找到这个行业的高手，向他们学习":
              "Thứ hai, tìm những người giỏi trong ngành này và học hỏi từ họ",
            "最后，不断实践和反思，持续改进":
              "Cuối cùng, liên tục thực hành và suy ngẫm để cải thiện liên tục",
            "通过以上步骤，你将能够快速入门并不断提升":
              "Qua các bước trên, bạn sẽ có thể bắt đầu nhanh chóng và liên tục cải thiện",
            "记住，成功的关键在于持续学习和实践":
              "Hãy nhớ rằng, chìa khóa thành công là học tập và thực hành liên tục",
            祝你在学习的道路上一帆风顺: "Chúc bạn thành công trên con đường học tập của mình",
            大家好: "Xin chào mọi người",
            谢谢观看: "Cảm ơn bạn đã xem",
            请点赞订阅: "Vui lòng nhấn like và đăng ký",
            下次再见: "Hẹn gặp lại bạn lần sau",
          },
          ms: {
            欢迎观看本视频: "Selamat datang ke video ini",
            今天我们将学习如何快速掌握任何行业:
              "Hari ini kita akan belajar cara untuk menguasahi mana-mana industri dengan cepat",
            "首先，你需要了解这个行业的基础知识":
              "Pertama, anda perlu memahami pengetahuan asas industri ini",
            "其次，找到这个行业的高手，向他们学习":
              "Kedua, cari pakar dalam industri ini dan belajar daripada mereka",
            "最后，不断实践和反思，持续改进":
              "Akhir sekali, terus berlatih dan refleksi untuk peningkatan berterusan",
            "通过以上步骤，你将能够快速入门并不断提升":
              "Melalui langkah-langkah di atas, anda akan dapat bermula dengan cepat dan terus meningkat",
            "记住，成功的关键在于持续学习和实践":
              "Ingat, kunci kejayaan adalah pembelajaran dan amalan berterusan",
            祝你在学习的道路上一帆风顺: "Semoga anda berjaya dalam perjalanan pembelajaran anda",
            大家好: "Helo semua orang",
            谢谢观看: "Terima kasih kerana menonton",
            请点赞订阅: "Sila like dan langgan",
            下次再见: "Jumpa lagi lain kali",
          },
          tl: {
            欢迎观看本视频: "Maligayang pagdating sa video na ito",
            今天我们将学习如何快速掌握任何行业:
              "Ngayong araw ay matututuhan natin kung paano mabilis na makabisado ang anumang industriya",
            "首先，你需要了解这个行业的基础知识":
              "Una, kailangan mong maunawaan ang mga pangunahing kaalaman ng industriyang ito",
            "其次，找到这个行业的高手，向他们学习":
              "Pangalawa, hanapin ang mga eksperto sa industriyang ito at matuto mula sa kanila",
            "最后，不断实践和反思，持续改进":
              "Panghuli, patuloy na magpraktis at mag-reflect para sa patuloy na pagpapabuti",
            "通过以上步骤，你将能够快速入门并不断提升":
              "Sa pamamagitan ng mga hakbang sa itaas, makakaya mo nang magsimula nang mabilis at patuloy na umunlad",
            "记住，成功的关键在于持续学习和实践":
              "Tandaan, ang susi sa tagumpay ay patuloy na pag-aaral at pagsasanay",
            祝你在学习的道路上一帆风顺: "Sana ay maging matagumpay ka sa iyong pag-aaral",
            大家好: "Kamusta lahat",
            谢谢观看: "Salamat sa panonood",
            请点赞订阅: "Pakiusap mag-like at mag-subscribe",
            下次再见: "Hanggang sa muli",
          },
        };

        const translations = mockTranslations[targetLanguage] || {};

        const translatedSubtitles = subtitles.map((sub) => {
          let translatedText = translations[sub.sourceText];

          if (!translatedText) {
            // 未匹配的文本：添加 [MOCK] 标签，明确表示这是模拟翻译
            const mockPrefix = "[MOCK] ";
            if (targetLanguage === "th") {
              translatedText = `${mockPrefix}[ไทย] ${sourcePrefix}${sub.sourceText}`;
            } else if (targetLanguage === "vi") {
              translatedText = `${mockPrefix}[Tiếng Việt] ${sourcePrefix}${sub.sourceText}`;
            } else if (targetLanguage === "ja") {
              translatedText = `${mockPrefix}[日本語] ${sourcePrefix}${sub.sourceText}`;
            } else if (targetLanguage === "ko") {
              translatedText = `${mockPrefix}[한국어] ${sourcePrefix}${sub.sourceText}`;
            } else if (targetLanguage === "ms") {
              translatedText = `${mockPrefix}[Bahasa Melayu] ${sourcePrefix}${sub.sourceText}`;
            } else if (targetLanguage === "tl") {
              translatedText = `${mockPrefix}[Filipino] ${sourcePrefix}${sub.sourceText}`;
            } else if (targetLanguage === "en") {
              translatedText = `${mockPrefix}[EN] ${sourcePrefix}${sub.sourceText}`;
            } else {
              translatedText = `${mockPrefix}[${targetLanguage}] ${sourcePrefix}${sub.sourceText}`;
            }
          }

          return {
            ...sub,
            translatedText,
            status: "translated" as const,
          };
        });

        console.log("[AI Service] 翻译完成（使用模拟翻译）");
        resolve(translatedSubtitles);
      }, delay);
    });
  }
}

export default new AIService();
