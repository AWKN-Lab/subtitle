import { servicesConfig } from "../config/services";

const BASE = servicesConfig.backendUrl;

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem("auth_token") || "";
  const resp = await fetch(`${BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
  });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({ detail: resp.statusText }));
    throw new Error(err.detail || `请求失败: ${resp.status}`);
  }
  return resp.json();
}

export interface VipProduct {
  id: number;
  name: string;
  type: "monthly" | "yearly" | "permanent";
  price_fen: number;
  price_yuan: number;
  duration_days: number;
  description: string | null;
}

export interface OrderInfo {
  out_trade_no: string;
}

export interface CreateOrderResult {
  order_info: OrderInfo;
  img_b64: string;
  pay_channel: "wechat" | "alipay";
}

export interface OrderStatus {
  out_trade_no: string;
  status: "pending" | "paid" | "expired" | "refunded";
  amount_fen: number;
  pay_channel: string;
  paid_at: string | null;
  created_at: string;
}

export interface WalletInfo {
  balance_fen: number;
  balance_yuan: number;
  total_income_fen: number;
  total_withdraw_fen: number;
}

export interface WalletTransaction {
  type: string;
  amount_fen: number;
  amount_yuan: number;
  balance_after_fen: number;
  description: string;
  created_at: string;
}

export interface VipStatus {
  vip_type: "free" | "monthly" | "yearly" | "permanent";
  expire_at: string | null;
  is_active: boolean;
}

export interface ReferralInfo {
  referral_link: string;
  total_referees: number;
  commission_rate: number;
}

export const paymentService = {
  getProducts: () => request<VipProduct[]>("/v1/payment/products"),

  createOrder: (productId: number, payChannel: "wechat" | "alipay") =>
    request<CreateOrderResult>("/v1/payment/create-order", {
      method: "POST",
      body: JSON.stringify({ product_id: productId, pay_channel: payChannel }),
    }),

  queryOrder: (outTradeNo: string) =>
    request<OrderStatus>(`/v1/payment/order/${outTradeNo}`),

  redeemCode: (code: string) =>
    request<{ code: number; message: string; amount_fen: number }>("/v1/payment/redeem", {
      method: "POST",
      body: JSON.stringify({ code }),
    }),

  getWallet: () => request<WalletInfo>("/v1/payment/wallet"),

  getWalletTransactions: (begin = 0, count = 20) =>
    request<WalletTransaction[]>(`/v1/payment/wallet/transactions?begin=${begin}&count=${count}`),

  applyWithdraw: (amountFen: number, alipayAccount: string, realName: string) =>
    request<{ code: number; message: string }>("/v1/payment/withdraw", {
      method: "POST",
      body: JSON.stringify({ amount_fen: amountFen, alipay_account: alipayAccount, real_name: realName }),
    }),

  getVipStatus: () => request<VipStatus>("/v1/payment/vip-status"),

  getReferralInfo: () => request<ReferralInfo>("/v1/payment/referral/info"),

  getReferralUsers: (begin = 0, count = 20) =>
    request<{ username: string; commission_rate: number; joined_at: string }[]>(
      `/v1/payment/referral/users?begin=${begin}&count=${count}`
    ),
};
