import React, { useState, useRef, useEffect, useImperativeHandle, forwardRef, useCallback } from 'react';

interface UserData {
  id: number;
  name: string;
  phone: string;
  token: string;
  [key: string]: unknown;
}

interface UserLoginModalProps {
  onLoginByPassword?: (phone: string, password: string) => Promise<UserData>;
  onLoginByCode?: (phone: string, areaCode: number, phoneType: number, code: string) => Promise<UserData>;
  onLoginByQRCode?: () => Promise<{ url: string; scene_id: string }>;
  onCheckQRCodeStatus?: (sceneId: string) => Promise<{ code: number; data: UserData } | null>;
  onSendCode?: (phone: string, areaCode: number, phoneType: number) => Promise<{ code: number }>;
  onLoginSuccess?: (user: UserData) => void;
}

export interface UserLoginModalRef {
  showLoginModal: () => void;
}

const UserLoginModal = forwardRef<UserLoginModalRef, UserLoginModalProps>(
  ({ onLoginByPassword, onLoginByCode, onLoginByQRCode, onCheckQRCodeStatus, onSendCode, onLoginSuccess }, ref) => {
    const [show, setShow] = useState(false);
    const [loginType, setLoginType] = useState<0 | 1>(0);
    const [phoneNumber, setPhoneNumber] = useState('');
    const [code, setCode] = useState('');
    const [isPasswordLogin, setIsPasswordLogin] = useState(false);
    const [isButtonDisabled, setIsButtonDisabled] = useState(false);
    const [countdown, setCountdown] = useState(60);
    const [qrCodeUrl, setQrCodeUrl] = useState<string | null>(null);
    const timerId = useRef<ReturnType<typeof setInterval> | null>(null);
    const clearTimerId = useRef<ReturnType<typeof setTimeout> | null>(null);

    const clearTimers = useCallback(() => {
      if (timerId.current) clearInterval(timerId.current);
      if (clearTimerId.current) clearTimeout(clearTimerId.current);
    }, []);

    useEffect(() => () => clearTimers(), [clearTimers]);

    useImperativeHandle(ref, () => ({
      showLoginModal: () => setShow(true),
    }));

    const handleSendCode = useCallback(async () => {
      if (!phoneNumber || !onSendCode) return;
      const res = await onSendCode(phoneNumber, 1, 1);
      if (res.code !== 200) return;
      setIsButtonDisabled(true);
      setCountdown(60);
      const interval = setInterval(() => {
        setCountdown((prev) => {
          if (prev <= 1) {
            clearInterval(interval);
            setIsButtonDisabled(false);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }, [phoneNumber, onSendCode]);

    const handleLogin = useCallback(
      async (e: React.FormEvent) => {
        e.preventDefault();
        try {
          let user: UserData | null = null;
          if (isPasswordLogin && onLoginByPassword) {
            user = await onLoginByPassword(phoneNumber, code);
          } else if (onLoginByCode) {
            user = await onLoginByCode(phoneNumber, 1, 1, code);
          }
          if (user) {
            setShow(false);
            onLoginSuccess?.(user);
          }
        } catch {
          // error handled by parent
        }
      },
      [phoneNumber, code, isPasswordLogin, onLoginByPassword, onLoginByCode, onLoginSuccess]
    );

    const loadQRCode = useCallback(async () => {
      if (!onLoginByQRCode || !onCheckQRCodeStatus) return;
      clearTimers();
      const res = await onLoginByQRCode();
      if (res.url) {
        setQrCodeUrl(res.url);
        timerId.current = setInterval(async () => {
          const statusRes = await onCheckQRCodeStatus(res.scene_id);
          if (!statusRes) {
            clearTimers();
            return;
          }
          if (statusRes.code === 200) {
            clearTimers();
            setShow(false);
            onLoginSuccess?.(statusRes.data);
          }
        }, 1000);
        clearTimerId.current = setTimeout(() => clearTimers(), 5 * 60 * 1000);
      }
    }, [onLoginByQRCode, onCheckQRCodeStatus, onLoginSuccess, clearTimers]);

    useEffect(() => {
      if (show && loginType === 0) loadQRCode();
    }, [show, loginType, loadQRCode]);

    if (!show) return null;

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={() => setShow(false)}>
        <div className="bg-white rounded-xl shadow-2xl w-full max-w-md mx-4 overflow-hidden" onClick={(e) => e.stopPropagation()}>
          <div className="px-6 py-4 border-b border-gray-200">
            <h3 className="text-lg font-semibold">用户登录</h3>
          </div>
          <div className="p-6">
            <div className="flex gap-3 mb-6">
              {([['微信登录', 'https://video-img.fyshark.com/1702283061156weixin.png', 0], ['手机号登录', 'https://video-translate-web.oss-cn-beijing.aliyuncs.com/image/phone.png', 1]] as const).map(
                ([label, img, idx]) => (
                  <button
                    key={idx}
                    className={`flex items-center gap-2 px-4 py-2 border rounded-lg cursor-pointer transition-all flex-1 justify-center ${
                      loginType === idx
                        ? 'border-green-500 bg-green-50 text-green-700'
                        : 'border-gray-200 text-gray-600 hover:border-green-300'
                    }`}
                    onClick={() => setLoginType(idx as 0 | 1)}
                  >
                    <img src={img} alt={label} className="w-5 h-5" />
                    <span className="text-sm">{label}</span>
                  </button>
                )
              )}
            </div>

            {loginType === 0 ? (
              <div className="flex justify-center py-4">
                {qrCodeUrl ? (
                  <img src={qrCodeUrl} alt="QR Code" className="w-48 h-48" />
                ) : (
                  <div className="w-48 h-48 bg-gray-100 rounded-lg flex items-center justify-center text-gray-400 text-sm">
                    加载中...
                  </div>
                )}
              </div>
            ) : (
              <form onSubmit={handleLogin}>
                <div className="mb-4">
                  <label className="block text-sm font-medium text-gray-700 mb-1">手机号</label>
                  <input
                    type="text"
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-purple-300 focus:border-purple-400 outline-none"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    required
                  />
                </div>

                {isPasswordLogin ? (
                  <div className="mb-4">
                    <label className="block text-sm font-medium text-gray-700 mb-1">密码</label>
                    <input
                      type="password"
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-purple-300 focus:border-purple-400 outline-none"
                      required
                    />
                  </div>
                ) : (
                  <div className="mb-4">
                    <label className="block text-sm font-medium text-gray-700 mb-1">验证码</label>
                    <div className="grid grid-cols-12 gap-2">
                      <input
                        type="text"
                        className="col-span-7 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-purple-300 focus:border-purple-400 outline-none"
                        required
                        value={code}
                        onChange={(e) => setCode(e.target.value)}
                      />
                      <button
                        type="button"
                        className={`col-span-5 px-3 py-2 rounded-lg text-sm transition-colors ${
                          isButtonDisabled
                            ? 'bg-gray-200 text-gray-500 cursor-not-allowed'
                            : 'bg-purple-500 hover:bg-purple-600 text-white'
                        }`}
                        disabled={isButtonDisabled}
                        onClick={handleSendCode}
                      >
                        {isButtonDisabled ? `等待${countdown}秒` : '获取验证码'}
                      </button>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full bg-purple-500 hover:bg-purple-600 text-white py-2 rounded-lg transition-colors mt-2"
                >
                  登录
                </button>
                <button
                  type="button"
                  className="w-full text-sm text-purple-500 hover:text-purple-700 mt-2 transition-colors"
                  onClick={() => setIsPasswordLogin((prev) => !prev)}
                >
                  {isPasswordLogin ? '切换验证码登录' : '切换密码登录'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }
);

UserLoginModal.displayName = 'UserLoginModal';
export default UserLoginModal;
