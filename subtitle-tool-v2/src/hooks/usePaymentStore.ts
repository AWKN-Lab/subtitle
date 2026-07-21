import { create } from "zustand";
import { paymentService, VipProduct, WalletInfo, VipStatus } from "../services/paymentService";

interface PaymentState {
  products: VipProduct[];
  wallet: WalletInfo | null;
  vipStatus: VipStatus | null;
  qrcodeBase64: string;
  currentOutTradeNo: string;
  isPolling: boolean;
  isPaying: boolean;

  fetchProducts: () => Promise<void>;
  fetchWallet: () => Promise<void>;
  fetchVipStatus: () => Promise<void>;
  createOrder: (productId: number, channel: "wechat" | "alipay") => Promise<string>;
  setQrcode: (b64: string, outTradeNo: string) => void;
  clearQrcode: () => void;
  setPolling: (v: boolean) => void;
}

export const usePaymentStore = create<PaymentState>((set) => ({
  products: [],
  wallet: null,
  vipStatus: null,
  qrcodeBase64: "",
  currentOutTradeNo: "",
  isPolling: false,
  isPaying: false,

  fetchProducts: async () => {
    const products = await paymentService.getProducts();
    set({ products });
  },

  fetchWallet: async () => {
    const wallet = await paymentService.getWallet();
    set({ wallet });
  },

  fetchVipStatus: async () => {
    const vipStatus = await paymentService.getVipStatus();
    set({ vipStatus });
  },

  createOrder: async (productId, channel) => {
    set({ isPaying: true });
    try {
      const result = await paymentService.createOrder(productId, channel);
      set({
        qrcodeBase64: result.img_b64,
        currentOutTradeNo: result.order_info.out_trade_no,
        isPolling: true,
      });
      return result.order_info.out_trade_no;
    } finally {
      set({ isPaying: false });
    }
  },

  setQrcode: (b64, outTradeNo) => set({ qrcodeBase64: b64, currentOutTradeNo: outTradeNo }),
  clearQrcode: () => set({ qrcodeBase64: "", currentOutTradeNo: "", isPolling: false }),
  setPolling: (v) => set({ isPolling: v }),
}));
