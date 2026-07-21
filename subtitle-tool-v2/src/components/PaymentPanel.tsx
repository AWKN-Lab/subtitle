import React, { useEffect, useState } from "react";
import { usePaymentStore } from "../hooks/usePaymentStore";
import { usePaymentPolling } from "../hooks/usePaymentPolling";
import { paymentService } from "../services/paymentService";

type PayChannel = "wechat" | "alipay";

export const PaymentPanel: React.FC = () => {
  const { products, fetchProducts, fetchWallet, wallet, createOrder, qrcodeBase64, clearQrcode } = usePaymentStore();
  const [selectedProduct, setSelectedProduct] = useState<number>(0);
  const [payChannel, setPayChannel] = useState<PayChannel>("wechat");
  const [showQrcode, setShowQrcode] = useState(false);
  const [redeemInput, setRedeemInput] = useState("");
  const [redeemMsg, setRedeemMsg] = useState("");

  const { startPolling, stopPolling } = usePaymentPolling({
    onPaid: () => {
      setShowQrcode(false);
      clearQrcode();
      fetchWallet();
      setRedeemMsg("支付成功");
    },
    onExpired: () => {
      setShowQrcode(false);
      clearQrcode();
      setRedeemMsg("支付超时，请重新下单");
    },
  });

  useEffect(() => {
    fetchProducts();
    fetchWallet();
  }, []);

  const handlePay = async () => {
    if (!selectedProduct) return;
    const outTradeNo = await createOrder(selectedProduct, payChannel);
    setShowQrcode(true);
    startPolling(outTradeNo);
  };

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!redeemInput.trim()) return;
    try {
      const res = await paymentService.redeemCode(redeemInput.trim());
      setRedeemMsg(`兑换成功，充值 ${(res.amount_fen / 100).toFixed(2)} 元`);
      setRedeemInput("");
      fetchWallet();
    } catch (err) {
      setRedeemMsg(err instanceof Error ? err.message : "兑换失败");
    }
  };

  const handleCloseQrcode = () => {
    setShowQrcode(false);
    stopPolling();
    clearQrcode();
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-3 gap-4">
        {products.map((p) => (
          <div
            key={p.id}
            onClick={() => setSelectedProduct(p.id)}
            className={`cursor-pointer rounded-lg border-2 p-4 text-center transition-colors ${
              selectedProduct === p.id ? "border-blue-500 bg-blue-50" : "border-gray-200"
            }`}
          >
            <div className="text-lg font-bold">{p.name}</div>
            <div className="text-2xl font-bold text-red-500">¥{p.price_yuan}</div>
            <div className="text-sm text-gray-500">
              {p.type === "monthly" && "月卡"}
              {p.type === "yearly" && "年卡"}
              {p.type === "permanent" && "永久"}
            </div>
          </div>
        ))}
      </div>

      <div className="flex gap-4">
        <button
          onClick={() => setPayChannel("wechat")}
          className={`flex-1 rounded-lg border-2 p-3 text-center ${
            payChannel === "wechat" ? "border-green-500 bg-green-50" : "border-gray-200"
          }`}
        >
          微信支付
        </button>
        <button
          onClick={() => setPayChannel("alipay")}
          className={`flex-1 rounded-lg border-2 p-3 text-center ${
            payChannel === "alipay" ? "border-blue-500 bg-blue-50" : "border-gray-200"
          }`}
        >
          支付宝支付
        </button>
      </div>

      <button
        onClick={handlePay}
        disabled={!selectedProduct}
        className="w-full rounded-lg bg-blue-600 py-3 text-white hover:bg-blue-700 disabled:bg-gray-300"
      >
        立即购买
      </button>

      {wallet && (
        <div className="text-sm text-gray-600">
          账户余额：<span className="text-lg font-bold text-red-500">¥{wallet.balance_yuan}</span>
        </div>
      )}

      <form onSubmit={handleRedeem} className="flex gap-2">
        <input
          value={redeemInput}
          onChange={(e) => setRedeemInput(e.target.value)}
          placeholder="输入兑换码"
          className="flex-1 rounded border px-3 py-2"
        />
        <button type="submit" className="rounded bg-orange-500 px-4 py-2 text-white hover:bg-orange-600">
          兑换
        </button>
      </form>
      {redeemMsg && <div className="text-sm text-gray-600">{redeemMsg}</div>}

      {showQrcode && qrcodeBase64 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={handleCloseQrcode}>
          <div className="rounded-lg bg-white p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="mb-4 text-center text-lg font-bold">
              {payChannel === "wechat" ? "微信支付" : "支付宝支付"}
            </h3>
            <img src={`data:image/png;base64,${qrcodeBase64}`} alt="支付二维码" className="mx-auto h-52 w-52" />
            <p className="mt-3 text-center text-sm text-gray-500">请扫码支付，5分钟内有效</p>
            <button onClick={handleCloseQrcode} className="mt-4 w-full rounded bg-gray-200 py-2 hover:bg-gray-300">
              取消
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
