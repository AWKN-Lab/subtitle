import React, { useCallback } from 'react';

interface UserInfo {
  id: number;
  name: string;
  phone: string;
  commission_rate: number;
}

interface SubUser {
  id: number;
  name: string;
  created_at: string;
  [key: string]: unknown;
}

interface ConsumptionRecord {
  id: number;
  amount: number;
  description: string;
  created_at: string;
  [key: string]: unknown;
}

interface WalletPageProps {
  userInfo: UserInfo | null;
  totalMoney: number;
  totalCount: number;
  promotionLink: string;
  subUsers?: SubUser[];
  consumptionRecords?: ConsumptionRecord[];
  onWithdraw?: () => void;
  onCopyLink?: (link: string) => void;
  onOpenGuide?: () => void;
}

const WalletPage: React.FC<WalletPageProps> = ({
  userInfo,
  totalMoney,
  totalCount,
  promotionLink,
  subUsers = [],
  consumptionRecords = [],
  onWithdraw,
  onCopyLink,
  onOpenGuide,
}) => {
  const handleCopy = useCallback(() => {
    if (onCopyLink) {
      onCopyLink(promotionLink);
    } else {
      navigator.clipboard.writeText(promotionLink);
    }
  }, [promotionLink, onCopyLink]);

  return (
    <div className="max-w-7xl mx-auto p-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-2 space-y-4">
        <div className="bg-white rounded-xl p-6 shadow-sm">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-full bg-purple-100 text-purple-600 flex items-center justify-center text-xl font-semibold">
              {userInfo?.name?.charAt(0) || '?'}
            </div>
            <div className="space-y-1">
              <div className="text-sm text-gray-600">ID：{userInfo?.id}</div>
              <div className="text-sm text-gray-600">手机号：{userInfo?.phone}</div>
              <div className="text-sm text-gray-600">
                分成比例：<span className="text-red-500 text-xl">{userInfo?.commission_rate}%</span>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl p-4 shadow-sm">
          <div className="flex justify-between items-center">
            <div className="text-gray-600">
              可提取金额(元)：<span className="text-red-500 text-xl font-semibold">{totalMoney / 100}</span>
            </div>
            <button
              className="bg-purple-500 hover:bg-purple-600 text-white px-4 py-2 rounded-lg text-sm transition-colors"
              onClick={onWithdraw}
            >
              去提现
            </button>
          </div>
        </div>

        <div className="bg-white rounded-xl p-4 shadow-sm">
          <div className="text-gray-600">
            累计用户数(人)：<span className="text-red-500 text-xl font-semibold">{totalCount}</span>
          </div>
        </div>

        <div className="bg-white rounded-xl p-4 shadow-sm">
          <div className="text-sm text-gray-600 mb-2">您的专属推广链接</div>
          <div className="text-sm text-purple-600 break-all mb-3">{promotionLink}</div>
          <div className="flex gap-3">
            <button
              className="bg-purple-500 hover:bg-purple-600 text-white px-4 py-2 rounded-lg text-sm transition-colors"
              onClick={handleCopy}
            >
              复制去推广
            </button>
            <button
              className="border border-purple-500 text-purple-500 hover:bg-purple-50 px-4 py-2 rounded-lg text-sm transition-colors"
              onClick={onOpenGuide}
            >
              赚钱攻略
            </button>
          </div>
        </div>

        <div className="bg-white rounded-xl p-4 shadow-sm">
          <h4 className="text-sm font-semibold text-gray-700 mb-3">下级用户表</h4>
          {subUsers.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200">
                    <th className="text-left py-2 text-gray-500 font-medium">ID</th>
                    <th className="text-left py-2 text-gray-500 font-medium">名称</th>
                    <th className="text-left py-2 text-gray-500 font-medium">注册时间</th>
                  </tr>
                </thead>
                <tbody>
                  {subUsers.map((u) => (
                    <tr key={u.id} className="border-b border-gray-100">
                      <td className="py-2">{u.id}</td>
                      <td className="py-2">{u.name}</td>
                      <td className="py-2">{u.created_at}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="text-center text-gray-400 py-4">暂无下级用户</div>
          )}
        </div>
      </div>

      <div className="bg-white rounded-xl p-4 shadow-sm">
        <h4 className="text-sm font-semibold text-gray-700 mb-3">用户消费记录表</h4>
        {consumptionRecords.length > 0 ? (
          <div className="space-y-3">
            {consumptionRecords.map((r) => (
              <div key={r.id} className="border-b border-gray-100 pb-2">
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600">{r.description}</span>
                  <span className="text-red-500">￥{r.amount / 100}</span>
                </div>
                <div className="text-xs text-gray-400 mt-1">{r.created_at}</div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center text-gray-400 py-4">暂无消费记录</div>
        )}
      </div>
    </div>
  );
};

export default WalletPage;
