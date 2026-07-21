import React, { useState, useRef, useEffect, useCallback } from 'react';

interface RechargeItem {
  id: number;
  title: string;
  money: number;
  coin: number;
}

interface RechargePageProps {
  plans: RechargeItem[];
  totalBalance: number;
  onOrderCreate: (itemId: number, payType: 0 | 1) => Promise<{ img_b64: string; out_trade_no: string }>;
  onOrderCheck: (outTradeNo: string) => Promise<{ status: number } | null>;
  onBalanceRefresh?: () => void;
  onRedeemCode?: (code: string) => Promise<{ code: number }>;
}

const RechargePage: React.FC<RechargePageProps> = ({
  plans,
  totalBalance,
  onOrderCreate,
  onOrderCheck,
  onBalanceRefresh,
  onRedeemCode,
}) => {
  const [moneyIndex, setMoneyIndex] = useState(0);
  const [playTypeIndex, setPlayTypeIndex] = useState<0 | 1>(0);
  const [qrcode, setQrcode] = useState('');
  const [payTitle, setPayTitle] = useState('微信支付');
  const [showModal, setShowModal] = useState(false);
  const [redemptionCode, setRedemptionCode] = useState('');
  const timerId = useRef<ReturnType<typeof setInterval> | null>(null);
  const clearTimerId = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = useCallback(() => {
    if (timerId.current) clearInterval(timerId.current);
    if (clearTimerId.current) clearTimeout(clearTimerId.current);
  }, []);

  useEffect(() => () => clearTimers(), [clearTimers]);

  const createOrder = useCallback(async () => {
    if (plans.length === 0) return;
    clearTimers();
    const res = await onOrderCreate(plans[moneyIndex].id, playTypeIndex);
    setQrcode(`data:image/png;base64,${res.img_b64}`);
    setPayTitle(playTypeIndex === 0 ? '微信支付' : '支付宝支付');
    setShowModal(true);
    timerId.current = setInterval(async () => {
      const orderRes = await onOrderCheck(res.out_trade_no);
      if (!orderRes) {
        clearTimers();
        setShowModal(false);
        return;
      }
      if (orderRes.status === 2) {
        clearTimers();
        setShowModal(false);
        onBalanceRefresh?.();
      }
    }, 1000);
    clearTimerId.current = setTimeout(() => clearTimers(), 5 * 60 * 1000);
  }, [plans, moneyIndex, playTypeIndex, onOrderCreate, onOrderCheck, onBalanceRefresh, clearTimers]);

  const handleRedeem = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (onRedeemCode) {
        const res = await onRedeemCode(redemptionCode);
        if (res.code === 200) {
          setRedemptionCode('');
          onBalanceRefresh?.();
        }
      }
    },
    [redemptionCode, onRedeemCode, onBalanceRefresh]
  );

  return (
    <div className="max-w-4xl mx-auto p-6">
      <div className="mb-6 bg-white rounded-xl p-4 shadow-sm">
        <span className="text-gray-600">当前余额：</span>
        <span className="text-purple-600 text-xl font-bold">￥{totalBalance / 100}</span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        {plans.map((item, index) => (
          <div
            key={item.id}
            className={`border rounded-xl p-6 transition-shadow cursor-pointer ${
              moneyIndex === index ? 'ring-2 ring-purple-400 shadow-md' : 'hover:shadow-md'
            }`}
            onClick={() => setMoneyIndex(index)}
          >
            <div className="text-lg font-semibold text-gray-800">{item.title}</div>
            <div className="text-2xl font-bold text-purple-600 mt-2">￥{item.money / 100}</div>
            <button
              className="mt-4 w-full bg-purple-500 hover:bg-purple-600 text-white px-4 py-2 rounded-lg transition-colors"
              onClick={(e) => {
                e.stopPropagation();
                setMoneyIndex(index);
                createOrder();
              }}
            >
              立即购买
            </button>
          </div>
        ))}
      </div>

      <div className="flex gap-3 mb-6">
        {([['微信支付', 'https://video-img.fyshark.com/1702283061156weixin.png', 0], ['支付宝', 'https://video-img.fyshark.com/1702284888116zhifubao.png', 1]] as const).map(
          ([label, img, idx]) => (
            <button
              key={idx}
              className={`flex items-center gap-2 px-4 py-2 border rounded-lg cursor-pointer transition-all ${
                playTypeIndex === idx
                  ? 'border-green-500 bg-green-50 text-green-700'
                  : 'border-gray-200 text-gray-600 hover:border-green-300'
              }`}
              onClick={() => setPlayTypeIndex(idx as 0 | 1)}
            >
              <img src={img} alt={label} className="w-5 h-5" />
              <span className="text-sm">{label}</span>
            </button>
          )
        )}
      </div>

      {onRedeemCode && (
        <form onSubmit={handleRedeem} className="flex gap-3 items-end">
          <div className="flex-1">
            <label className="block text-sm text-gray-600 mb-1">兑换码</label>
            <input
              type="text"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-purple-300 focus:border-purple-400 outline-none"
              value={redemptionCode}
              onChange={(e) => setRedemptionCode(e.target.value)}
              placeholder="请输入兑换码"
            />
          </div>
          <button
            type="submit"
            className="bg-purple-500 hover:bg-purple-600 text-white px-4 py-2 rounded-lg text-sm transition-colors"
          >
            兑换
          </button>
        </form>
      )}

      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
          onClick={() => {
            setShowModal(false);
            clearTimers();
          }}
        >
          <div
            className="bg-white rounded-xl shadow-2xl w-80 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-gray-200">
              <h3 className="text-lg font-semibold">{payTitle}</h3>
            </div>
            <div className="p-6 flex justify-center items-center">
              <img src={qrcode} alt={payTitle} className="w-[200px] h-[200px]" />
            </div>
            <div className="flex justify-end px-6 py-4 border-t border-gray-200">
              <button
                className="bg-gray-200 hover:bg-gray-300 text-gray-700 px-4 py-2 rounded-lg transition-colors"
                onClick={() => {
                  setShowModal(false);
                  clearTimers();
                }}
              >
                取消
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default RechargePage;
