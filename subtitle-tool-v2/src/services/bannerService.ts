import { API_BASE_URL } from "../config/services";
import type { BannerItem } from "../components/BannerCarousel";

export interface BannerListResponse {
  code: number;
  message: string;
  data: BannerItem[];
  total: number;
}

export async function fetchBannerList(): Promise<BannerItem[]> {
  try {
    const response = await fetch(`${API_BASE_URL}/banner/list`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
      },
    });

    if (!response.ok) {
      console.error("[BannerService] 请求失败:", response.status);
      return [];
    }

    const result: BannerListResponse = await response.json();
    
    if (result.code !== 200) {
      console.error("[BannerService] API返回错误:", result.message);
      return [];
    }

    return result.data || [];
  } catch (error) {
    console.error("[BannerService] 获取Banner列表失败:", error);
    return [];
  }
}

export async function fetchBannerConfig(): Promise<{ cache_ttl_seconds: number; default_autoplay_duration: number } | null> {
  try {
    const response = await fetch(`${API_BASE_URL}/banner/config`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
      },
    });

    if (!response.ok) {
      return null;
    }

    const result = await response.json();
    return result.data || null;
  } catch (error) {
    console.error("[BannerService] 获取Banner配置失败:", error);
    return null;
  }
}