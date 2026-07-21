import { useState, useRef, useEffect, useImperativeHandle, forwardRef, useCallback } from 'react';

interface ShopItem {
  id: number;
  title: string;
  tag: string;
  coin: number;
  money: number;
  sub_title: string;
  content: string;
}

interface VipPurchaseModalProps {
  shopList: ShopItem[];
  onOrderCreate: (itemId: number, payType: 0 | 1) => Promise<{ img_b64: string; out_trade_no: string }>;
  onOrderCheck: (outTradeNo: string) => Promise<{ status: number } | null>;
  onPaymentSuccess?: () => void;
  onPaymentFail?: () => void;
}

export interface VipPurchaseModalRef {
  showModal: () => void;
}

const VipPurchaseModal = forwardRef<VipPurchaseModalRef, VipPurchaseModalProps>(
  ({ shopList, onOrderCreate, onOrderCheck, onPaymentSuccess, onPaymentFail }, ref) => {
    const [isVisible, setIsVisible] = useState(false);
    const [shopListIndex, setShopListIndex] = useState(0);
    const [qrcode, setQrcode] = useState('');
    const [payTitle, setPayTitle] = useState('微信支付');
    const [playTypeIndex, setPlayTypeIndex] = useState<0 | 1>(0);
    const timerId = useRef<ReturnType<typeof setInterval> | null>(null);
    const clearTimerId = useRef<ReturnType<typeof setTimeout> | null>(null);

    const clearTimers = useCallback(() => {
      if (timerId.current) clearInterval(timerId.current);
      if (clearTimerId.current) clearTimeout(clearTimerId.current);
      timerId.current = null;
      clearTimerId.current = null;
    }, []);

    useEffect(() => () => clearTimers(), [clearTimers]);

    const startPolling = useCallback(
      (outTradeNo: string) => {
        timerId.current = setInterval(async () => {
          const res = await onOrderCheck(outTradeNo);
          if (!res) {
            clearTimers();
            setIsVisible(false);
            onPaymentFail?.();
            return;
          }
          if (res.status === 2) {
            clearTimers();
            setIsVisible(false);
            onPaymentSuccess?.();
          }
        }, 1000);
        clearTimerId.current = setTimeout(() => clearTimers(), 5 * 60 * 1000);
      },
      [onOrderCheck, onPaymentSuccess, onPaymentFail, clearTimers]
    );

    const createOrder = useCallback(async () => {
      if (!isVisible || shopList.length === 0) return;
      clearTimers();
      const res = await onOrderCreate(shopList[shopListIndex].id, playTypeIndex);
      setQrcode(`data:image/png;base64,${res.img_b64}`);
      setPayTitle(playTypeIndex === 0 ? '微信支付' : '支付宝支付');
      startPolling(res.out_trade_no);
    }, [isVisible, shopList, shopListIndex, playTypeIndex, onOrderCreate, startPolling, clearTimers]);

    useEffect(() => {
      if (isVisible && shopList.length > 0) createOrder();
    }, [playTypeIndex, shopListIndex, isVisible]);

    useImperativeHandle(ref, () => ({
      showModal: () => setIsVisible(true),
    }));

    const handleClose = () => {
      setIsVisible(false);
      clearTimers();
    };

    if (!isVisible) return null;

    return (
      <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center">
        <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full mx-4 relative overflow-hidden">
          <button className="absolute top-3 right-3 cursor-pointer z-10" onClick={handleClose}>
            <svg className="w-6 h-6 text-gray-400 hover:text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/>
            </svg>
          </button>

          <div className="bg-gradient-to-r from-purple-600 to-purple-400 px-6 py-4">
            <div className="flex items-center gap-2 text-white">
              <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 16 16">
                <path d="M3 2.5A1.5 1.5 0 0 1 4.5 1h7A1.5 1.5 0 0 1 13 2.5v11A1.5 1.5 0 0 1 11.5 15h-7A1.5 1.5 0 0 1 3 13.5v-11z"/>
              </svg>
              <span className="text-lg font-semibold">超级会员</span>
            </div>
          </div>

          <div className="p-6">
            <div className="grid grid-cols-3 gap-3 mb-6">
              {shopList.map((item, index) => (
                <div
                  key={index}
                  className={`relative border rounded-xl p-3 cursor-pointer transition-all text-center ${
                    shopListIndex === index
                      ? 'border-purple-500 bg-purple-50 ring-2 ring-purple-300'
                      : 'border-gray-200 hover:border-purple-300'
                  }`}
                  onClick={() => setShopListIndex(index)}
                >
                  {item.tag.length > 0 && (
                    <span className="absolute -top-2 -right-2 bg-red-500 text-white text-xs px-2 py-0.5 rounded-full">
                      {item.tag}
                    </span>
                  )}
                  <div className="font-medium text-sm mb-1">{item.title}</div>
                  <div className="text-gray-400 line-through text-xs">￥{item.coin / 100}</div>
                  <div className="text-purple-600 font-bold text-lg">￥{item.money / 100}</div>
                  <div className="text-gray-500 text-xs mt-1">{item.sub_title}</div>
                  {item.content && (
                    <div className="text-gray-400 text-xs mt-1" dangerouslySetInnerHTML={{ __html: item.content }} />
                  )}
                </div>
              ))}
            </div>

            <div className="flex flex-col items-center gap-4">
              <div className="w-[200px] h-[200px] bg-gray-100 rounded-lg flex items-center justify-center">
                {qrcode ? (
                  <img src={qrcode} alt={payTitle} className="w-full h-full" />
                ) : (
                  <span className="text-gray-400 text-sm">加载中...</span>
                )}
              </div>
              <div className="flex gap-3">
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
                      <span className="text-sm">{playTypeIndex === idx ? (idx === 0 ? '微信支付' : '支付宝支付') : label}</span>
                    </button>
                  )
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }
);

VipPurchaseModal.displayName = 'VipPurchaseModal';
export default VipPurchaseModal;
