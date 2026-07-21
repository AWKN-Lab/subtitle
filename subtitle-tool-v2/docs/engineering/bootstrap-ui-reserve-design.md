# Bootstrap UI 技术储备 技术方案

## 元数据

| 字段 | 值 |
|------|-----|
| 日期 | 2026-05-24 |
| 功能 | Bootstrap UI组件翻译为Tailwind版本 |
| 版本 | v1.0 |
| 状态 | 草稿 |
| 优先级 | P2 |
| 依赖 | 无 |
| 源码参考 | AIKefu.js / vipBox/index.js / videoDownload/index.js / enlargeImage/index.js / MobileNavigation/index.js / MirrorMarket/index.js / draftList.js / recharge.js / mywallet.js / UserProfile.js / ExportJianyinModal.js |

## 1. 问题定义

### 当前状态
智影字幕通（subtitle-tool-v2）采用 React 18 + TypeScript + Vite + Tailwind CSS + Zustand 技术栈，缺少通用业务组件（支付弹窗、VIP弹窗、AI客服浮窗、登录弹窗、分页列表等）。这些组件在剪映小助手（v5.0.1）中已有成熟实现，但使用 Bootstrap 5 + react-bootstrap 构建。

### 目标状态
将剪映小助手的 11 个 Bootstrap 组件翻译为 React + TypeScript + Tailwind 版本，放置于 `src/components/reserve/` 目录，作为技术储备。未来业务需要时可直接取用，无需从零开发。

### 约束条件
- 不替换现有 Tailwind 方案
- 不引入 Bootstrap / react-bootstrap 依赖
- 组件使用 TypeScript，Props 必须有类型定义
- 保留原组件的业务逻辑模式，仅翻译 UI 层
- 去除 Electron 依赖（ipcRenderer），改为 props 回调

## 2. 方案选项

### 方案 A: 逐个翻译为 Tailwind 组件

| 维度 | 评估 |
|------|------|
| 复杂度 | 中 — 需逐个翻译样式和组件 |
| 性能 | 无额外依赖，bundle 不增加 |
| 可维护性 | 高 — 与现有技术栈一致 |
| 风险 | Bootstrap→Tailwind 样式差异需逐个调试 |

### 方案 B: 保留 Bootstrap 双栈

| 维度 | 评估 |
|------|------|
| 复杂度 | 低 — 直接复制 |
| 性能 | 增加 ~80KB gzip（bootstrap.min.css + react-bootstrap） |
| 可维护性 | 低 — 双 CSS 框架，样式冲突风险高 |
| 风险 | Tailwind preflight 与 Bootstrap reset 冲突 |

### 方案 C: 仅提取设计模式文档

| 维度 | 评估 |
|------|------|
| 复杂度 | 低 — 只写文档 |
| 性能 | 无代码产出 |
| 可维护性 | 高 — 文档易维护 |
| 风险 | 无法直接使用，仍需从零编码 |

### 推荐方案: A

**理由**: 方案 A 在性能、可维护性上最优，且翻译工作量可控（11 个组件，每个平均 100-200 行）。Tailwind 与现有技术栈一致，未来取用时零摩擦。方案 B 的双栈冲突风险不可接受。方案 C 无代码产出，违背"技术储备可直接取用"的目标。

## 3. 实现步骤

### Step 1: 创建 reserve 组件目录

- **动作**: 创建 `src/components/reserve/` 目录及 index 导出文件
- **产出**: 目录结构

```
src/components/reserve/
├── index.ts                    # 统一导出
├── AIFloatingChat.tsx          # AI客服浮窗
├── VipPurchaseModal.tsx        # VIP购买弹窗
├── VideoDownloadPanel.tsx      # 视频下载面板
├── ImagePreviewModal.tsx       # 图片放大预览
├── MobileNavBar.tsx            # 移动端底部导航
├── DockerMirrorMarket.tsx      # Docker镜像市场
├── DraftListPage.tsx           # 草稿分页列表
├── RechargePage.tsx            # 充值页
├── WalletPage.tsx              # 钱包页
├── UserLoginModal.tsx          # 用户登录弹窗
└── ExportOptionModal.tsx       # 导出选项弹窗
```

- **验证**: `npx tsc --noEmit` 无报错

### Step 2: 翻译 AIFloatingChat 组件

- **动作**: 将 AIKefu.js 翻译为 AIFloatingChat.tsx
- **产出**: `src/components/reserve/AIFloatingChat.tsx`
- **Bootstrap→Tailwind 对照**:

| 原始 (CSS/inline) | Tailwind |
|-----|-----|
| `position: fixed; bottom: 20px; right: 20px` | `fixed bottom-5 right-5` |
| `width: 40px; height: 40px; opacity: 0.7` | `w-10 h-10 opacity-70` |
| `position: absolute; top: -10px; right: -10px` | `absolute -top-2.5 -right-2.5` |
| `background: white; border-radius: 50%` | `bg-white rounded-full` |
| `cursor: pointer; z-index: 1101` | `cursor-pointer z-[1101]` |
| `box-shadow: 0 2px 4px rgba(147,112,219,0.3)` | `shadow-[0_2px_4px_rgba(147,112,219,0.3)]` |

- **代码片段**:

```tsx
import React, { useState, useCallback } from 'react';

interface AIFloatingChatProps {
  chatUrl: string;
  iconSrc?: string;
  onOpenChat?: () => void;
}

const AIFloatingChat: React.FC<AIFloatingChatProps> = ({
  chatUrl,
  iconSrc = 'https://video-translate-web.oss-cn-beijing.aliyuncs.com/image/AIKefu.gif',
  onOpenChat,
}) => {
  const [minimized, setMinimized] = useState(false);

  const handleClick = useCallback(() => {
    if (onOpenChat) {
      onOpenChat();
    } else {
      window.open(chatUrl, '_blank', 'noopener,noreferrer');
    }
  }, [chatUrl, onOpenChat]);

  const toggleMinimize = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    setMinimized((prev) => !prev);
  }, []);

  return (
    <div
      className={`fixed bottom-5 right-5 z-[1100] cursor-pointer transition-all duration-300 ${
        minimized ? 'w-10 h-10 opacity-70' : ''
      }`}
      onClick={handleClick}
      title="点击咨询AI客服"
    >
      <img
        src={iconSrc}
        alt="AI客服"
        className={minimized ? 'w-[30px] h-[30px]' : ''}
      />
      {!minimized && (
        <>
          <div className="text-center text-xs mt-1 text-purple-500">AI客服</div>
          <button
            className="absolute -top-2.5 -right-2.5 bg-white rounded-full cursor-pointer z-[1101] p-0.5 hover:bg-gray-100 transition-colors"
            onClick={toggleMinimize}
            title="最小化"
          >
            <svg className="w-5 h-5 text-purple-500" fill="currentColor" viewBox="0 0 16 16">
              <path d="M8 15A7 7 0 1 1 8 1a7 7 0 0 1 0 14zm0 1A8 8 0 1 0 8 0a8 8 0 0 0 0 16z"/>
              <path d="M4.646 4.646a.5.5 0 0 1 .708 0L8 7.293l2.646-2.647a.5.5 0 0 1 .708.708L8.707 8l2.647 2.646a.5.5 0 0 1-.708.708L8 8.707l-2.646 2.647a.5.5 0 0 1-.708-.708L7.293 8 4.646 5.354a.5.5 0 0 1 0-.708z"/>
            </svg>
          </button>
        </>
      )}
      {minimized && (
        <button
          className="absolute -bottom-4 left-1/2 -translate-x-1/2 bg-white rounded-full px-1 cursor-pointer z-[1101] text-[10px] text-purple-500 shadow-[0_2px_4px_rgba(147,112,219,0.3)] hover:bg-gray-100 transition-colors"
          onClick={toggleMinimize}
          title="展开"
        >
          +
        </button>
      )}
    </div>
  );
};

export default AIFloatingChat;
```

- **验证**: 在任意页面 import AIFloatingChat，渲染后点击可打开链接，最小化/展开功能正常

### Step 3: 翻译 VipPurchaseModal 组件

- **动作**: 将 vipBox/index.js 翻译为 VipPurchaseModal.tsx
- **产出**: `src/components/reserve/VipPurchaseModal.tsx`
- **Bootstrap→Tailwind 对照**:

| 原始 (CSS class) | Tailwind |
|-----|-----|
| `.custom-modal-overlay` (fixed overlay) | `fixed inset-0 bg-black/50 z-50 flex items-center justify-center` |
| `.custom-modal` (white card) | `bg-white rounded-2xl shadow-xl max-w-lg w-full mx-4 relative` |
| `.cloise-custom` (close button) | `absolute top-3 right-3 cursor-pointer` |
| `.custom-shops-info` (商品卡片) | `border rounded-xl p-4 cursor-pointer transition-all` |
| `.vpd_price_choos` (选中态) | `border-purple-500 bg-purple-50 ring-2 ring-purple-300` |
| `.limit_discount` (折扣标签) | `absolute -top-2 -right-2 bg-red-500 text-white text-xs px-2 py-0.5 rounded-full` |
| `.custom-play-type-info` (支付方式) | `flex items-center gap-2 px-4 py-2 border rounded-lg cursor-pointer` |
| `.custom-play-type-info-active` | `border-green-500 bg-green-50` |

- **代码片段**:

```tsx
import React, { useState, useRef, useEffect, useImperativeHandle, forwardRef, useCallback } from 'react';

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
```

- **验证**: 传入 shopList 和回调函数，弹窗可打开/关闭，商品可切换，支付方式可切换，二维码显示正常

### Step 4: 翻译 VideoDownloadPanel 组件

- **动作**: 将 videoDownload/index.js 翻译为 VideoDownloadPanel.tsx
- **产出**: `src/components/reserve/VideoDownloadPanel.tsx`
- **Bootstrap→Tailwind 对照**:

| 原始 (react-bootstrap) | Tailwind |
|-----|-----|
| `<Form.Control as="textarea" rows={5}>` | `<textarea className="w-full border rounded-lg p-3 focus:ring-2 focus:ring-blue-300 focus:border-blue-400 outline-none resize-y" rows={5}>` |
| `<Button variant="primary" style={{width:'100%'}}>` | `<button className="w-full bg-blue-500 hover:bg-blue-600 text-white font-medium py-2 px-4 rounded-lg transition-colors">` |
| `<Spinner animation="border" size="sm">` | `<svg className="animate-spin w-4 h-4 mr-2" ...>` |
| `<Button variant="info">` | `<button className="bg-cyan-500 hover:bg-cyan-600 text-white text-sm px-3 py-1.5 rounded-lg">` |
| `<Col>` | `<div>` |
| `className="d-flex flex-wrap"` | `flex flex-wrap` |
| `className="m-2"` | `m-2` |
| `className="mt-3"` | `mt-3` |

- **代码片段**:

```tsx
import React, { useState, useCallback } from 'react';

interface VideoItem {
  url: string;
  quality: string;
  extension: string;
  type: string;
}

interface VideoDownloadPanelProps {
  onSearch: (url: string) => Promise<VideoItem[]>;
  onDownload?: (url: string) => void;
}

const QUALITY_LABELS: Record<string, string> = {
  hd_no_watermark: '高清无水印',
  no_watermark: '无水印',
  watermark: '水印',
  audio: '音频',
};

const VideoDownloadPanel: React.FC<VideoDownloadPanelProps> = ({ onSearch, onDownload }) => {
  const [searchUrl, setSearchUrl] = useState('');
  const [videoList, setVideoList] = useState<VideoItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const handleSearch = useCallback(async () => {
    setIsLoading(true);
    try {
      const results = await onSearch(searchUrl);
      setVideoList(results);
    } finally {
      setIsLoading(false);
    }
  }, [searchUrl, onSearch]);

  return (
    <div>
      <div className="mt-3">
        <textarea
          className="w-full border border-gray-300 rounded-lg p-3 focus:ring-2 focus:ring-blue-300 focus:border-blue-400 outline-none resize-y text-sm"
          rows={5}
          placeholder="请输入抖音分享链接，可以无水印下载"
          value={searchUrl}
          onChange={(e) => setSearchUrl(e.target.value)}
        />
        <button
          className="mt-3 w-full bg-blue-500 hover:bg-blue-600 disabled:bg-blue-300 text-white font-medium py-2 px-4 rounded-lg transition-colors flex items-center justify-center"
          disabled={isLoading}
          onClick={handleSearch}
        >
          {isLoading ? (
            <>
              <svg className="animate-spin w-4 h-4 mr-2" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
              </svg>
              搜索中...
            </>
          ) : (
            '点击搜索视频'
          )}
        </button>
      </div>
      {videoList.length > 0 && (
        <div className="mt-4 border rounded-lg p-4">
          <div className="text-sm text-gray-600 mb-2">请选择视频：</div>
          <div className="flex flex-wrap gap-2">
            {videoList.map((item, index) => (
              <a
                key={index}
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="m-2"
              >
                <button
                  className="bg-cyan-500 hover:bg-cyan-600 text-white text-sm px-3 py-1.5 rounded-lg transition-colors"
                  onClick={(e) => {
                    if (onDownload) {
                      e.preventDefault();
                      onDownload(item.url);
                    }
                  }}
                >
                  下载{QUALITY_LABELS[item.quality] || item.quality}
                </button>
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default VideoDownloadPanel;
```

- **验证**: 输入链接点击搜索，loading 状态显示正常，结果列表渲染正常

### Step 5: 翻译 ImagePreviewModal 组件

- **动作**: 将 enlargeImage/index.js 翻译为 ImagePreviewModal.tsx
- **产出**: `src/components/reserve/ImagePreviewModal.tsx`
- **Bootstrap→Tailwind 对照**:

| 原始 (react-bootstrap) | Tailwind |
|-----|-----|
| `<Modal show={show} centered size="lg">` | `fixed inset-0 z-50 flex items-center justify-center bg-black/50` |
| `<Modal.Header closeButton>` | `flex justify-between items-center p-4 border-b` |
| `<Modal.Body>` | `p-6` |
| `<Modal.Footer>` | `flex justify-end p-4 border-t` |
| `<Button variant="secondary">` | `bg-gray-200 hover:bg-gray-300 text-gray-700 px-4 py-2 rounded-lg` |

- **代码片段**:

```tsx
import React, { useState, useEffect, useImperativeHandle, forwardRef, useCallback } from 'react';

interface ImagePreviewModalProps {
  imgUrl?: string;
}

export interface ImagePreviewModalRef {
  openModal: (url?: string) => void;
  closeModal: () => void;
}

const ImagePreviewModal = forwardRef<ImagePreviewModalRef, ImagePreviewModalProps>(
  ({ imgUrl: initialUrl }, ref) => {
    const [imgUrl, setImgUrl] = useState(initialUrl || '');
    const [show, setShow] = useState(false);

    useEffect(() => {
      if (initialUrl) setImgUrl(initialUrl);
    }, [initialUrl]);

    const openModal = useCallback((url?: string) => {
      if (url) setImgUrl(url);
      setShow(true);
    }, []);

    const closeModal = useCallback(() => setShow(false), []);

    useImperativeHandle(ref, () => ({ openModal, closeModal }));

    if (!show) return null;

    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
        onClick={closeModal}
      >
        <div
          className="bg-white rounded-xl shadow-2xl max-w-4xl w-full mx-4 overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex justify-between items-center px-6 py-4 border-b border-gray-200">
            <h3 className="text-lg font-semibold text-gray-800">图片详情</h3>
            <button
              className="text-gray-400 hover:text-gray-600 transition-colors"
              onClick={closeModal}
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/>
              </svg>
            </button>
          </div>
          <div className="p-6 flex justify-center items-center" style={{ height: '600px' }}>
            <img
              src={imgUrl}
              alt="预览"
              className="max-w-full h-auto max-h-full object-contain"
            />
          </div>
          <div className="flex justify-end px-6 py-4 border-t border-gray-200">
            <button
              className="bg-gray-200 hover:bg-gray-300 text-gray-700 px-4 py-2 rounded-lg transition-colors"
              onClick={closeModal}
            >
              取消
            </button>
          </div>
        </div>
      </div>
    );
  }
);

ImagePreviewModal.displayName = 'ImagePreviewModal';
export default ImagePreviewModal;
```

- **验证**: 通过 ref 调用 openModal，图片居中显示，点击遮罩或取消按钮关闭

### Step 6: 翻译 MobileNavBar 组件

- **动作**: 将 MobileNavigation/index.js 翻译为 MobileNavBar.tsx
- **产出**: `src/components/reserve/MobileNavBar.tsx`
- **Bootstrap→Tailwind 对照**:

| 原始 (CSS class) | Tailwind |
|-----|-----|
| `.mobile-navigation-tab` (fixed bottom bar) | `fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 flex justify-around items-center py-2 z-40` |
| `.mobile-tab-info` (nav item) | `flex flex-col items-center gap-1 text-gray-500 text-xs no-underline` |
| `.mobile-active-link` (active) | `text-purple-600` |
| `<House size={24} />` (react-bootstrap-icons) | SVG inline 或 lucide-react `Home` icon |

- **代码片段**:

```tsx
import React, { useCallback } from 'react';
import { NavLink } from 'react-router-dom';

interface NavItem {
  path: string;
  label: string;
  icon: React.ReactNode;
  requireAuth?: boolean;
}

interface MobileNavBarProps {
  items: NavItem[];
  onUnauthorized?: (path: string) => void;
  isAuthenticated?: boolean;
}

const MobileNavBar: React.FC<MobileNavBarProps> = ({
  items,
  onUnauthorized,
  isAuthenticated = true,
}) => {
  const handleClick = useCallback(
    (e: React.MouseEvent, item: NavItem) => {
      if (item.requireAuth && !isAuthenticated) {
        e.preventDefault();
        onUnauthorized?.(item.path);
      }
    },
    [isAuthenticated, onUnauthorized]
  );

  return (
    <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 flex justify-around items-center py-2 z-40 md:hidden">
      {items.map((item) => (
        <NavLink
          key={item.path}
          to={item.path}
          className={({ isActive }) =>
            `flex flex-col items-center gap-1 text-xs no-underline px-3 py-1 ${
              isActive ? 'text-purple-600' : 'text-gray-500 hover:text-purple-400'
            }`
          }
          onClick={(e) => handleClick(e, item)}
        >
          {item.icon}
          <span>{item.label}</span>
        </NavLink>
      ))}
    </nav>
  );
};

export default MobileNavBar;
```

- **验证**: 底部导航栏在移动端显示，点击切换路由，未登录点击受保护路由触发回调

### Step 7: 翻译 DockerMirrorMarket 组件

- **动作**: 将 MirrorMarket/index.js 翻译为 DockerMirrorMarket.tsx
- **产出**: `src/components/reserve/DockerMirrorMarket.tsx`
- **Bootstrap→Tailwind 对照**:

| 原始 (CSS class) | Tailwind |
|-----|-----|
| `.mirro-market` (grid layout) | `grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 p-4` |
| `.market-imfo` (card) | `border rounded-xl overflow-hidden shadow-sm hover:shadow-md transition-shadow` |
| `.market-info-top` (card top) | `p-4 bg-gradient-to-br from-purple-50 to-white` |
| `.market-info-title` | `text-lg font-semibold text-gray-800` |
| `.market-info-tips` | `text-sm text-gray-500 mt-1` |
| `.market-info-buttom` (action) | `px-4 py-2 text-center text-purple-600 text-sm font-medium cursor-pointer hover:bg-purple-50 transition-colors border-t` |

- **代码片段**:

```tsx
import React from 'react';

interface MirrorItem {
  title: string;
  sub_title: string;
  [key: string]: unknown;
}

interface DockerMirrorMarketProps {
  mirrorList: MirrorItem[];
  onDeploy?: (index: number) => void;
}

const DockerMirrorMarket: React.FC<DockerMirrorMarketProps> = ({ mirrorList, onDeploy }) => {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 p-4">
      {mirrorList.map((item, index) => (
        <div
          key={index}
          className="border rounded-xl overflow-hidden shadow-sm hover:shadow-md transition-shadow"
        >
          <div className="p-4 bg-gradient-to-br from-purple-50 to-white">
            <div className="text-lg font-semibold text-gray-800">{item.title}</div>
            <div className="text-sm text-gray-500 mt-1">{item.sub_title}</div>
          </div>
          <div
            className="px-4 py-2 text-center text-purple-600 text-sm font-medium cursor-pointer hover:bg-purple-50 transition-colors border-t border-gray-100"
            onClick={() => onDeploy?.(index)}
          >
            前往部署 &gt;&gt;&gt;
          </div>
        </div>
      ))}
    </div>
  );
};

export default DockerMirrorMarket;
```

- **验证**: 镜像列表渲染为网格卡片，点击"前往部署"触发回调

### Step 8: 翻译 DraftListPage 组件

- **动作**: 将 draftList.js 翻译为 DraftListPage.tsx
- **产出**: `src/components/reserve/DraftListPage.tsx`
- **Bootstrap→Tailwind 对照**:

| 原始 (react-bootstrap) | Tailwind |
|-----|-----|
| `<Card className="mb-4">` | `bg-white rounded-2xl shadow-sm mb-4 overflow-hidden` |
| `<Card.Body>` | `p-6` |
| `<ListGroup>` | `divide-y divide-gray-100` |
| `<ListGroup.Item>` | `px-4 py-4 hover:bg-purple-50/30 transition-all` |
| `<Badge bg="light">` | `inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium border` |
| `<Pagination>` | `flex items-center gap-1` |
| `<Pagination.Item active>` | `w-8 h-8 flex items-center justify-center rounded-lg bg-purple-500 text-white` |
| `<Spinner animation="border">` | `animate-spin w-12 h-12 border-4 border-purple-200 border-t-purple-500 rounded-full` |
| `<OverlayTrigger>` + `<Tooltip>` | 自定义 `title` 属性或 Headless UI Tooltip |
| `className="d-flex justify-content-between"` | `flex justify-between` |
| `className="container py-4"` | `max-w-7xl mx-auto px-4 py-4` |

- **代码片段**:

```tsx
import React, { useState, useCallback } from 'react';

type DraftStatus = 0 | 1 | 2 | 5 | 7;

interface DraftItem {
  id: number;
  draft_id: string;
  draft_url: string;
  video_url: string;
  status: DraftStatus;
  time: string;
}

interface DraftListPageProps {
  drafts: DraftItem[];
  todayCount: number;
  maxCount: number;
  totalCount: number;
  currentPage: number;
  totalPages: number;
  isLoading?: boolean;
  onPageChange: (page: number) => void;
  onCopy?: (text: string) => void;
}

const STATUS_MAP: Record<DraftStatus, { label: string; color: string; bg: string }> = {
  0: { label: '未提交', color: '#666', bg: '#66615' },
  1: { label: '等待中', color: '#1890ff', bg: '#1890ff15' },
  2: { label: '渲染中', color: '#faad14', bg: '#faad1415' },
  5: { label: '渲染失败', color: '#dc3545', bg: '#dc354515' },
  7: { label: '渲染完成', color: '#52c41a', bg: '#52c41a15' },
};

const DraftListPage: React.FC<DraftListPageProps> = ({
  drafts,
  todayCount,
  maxCount,
  totalCount,
  currentPage,
  totalPages,
  isLoading = false,
  onPageChange,
  onCopy,
}) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const copyToClipboard = useCallback(
    (text: string) => {
      if (onCopy) {
        onCopy(text);
        return;
      }
      navigator.clipboard.writeText(text);
    },
    [onCopy]
  );

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).replace(/\//g, '-');
  };

  const renderPagination = () => {
    const maxPagesToShow = 5;
    const halfPages = Math.floor(maxPagesToShow / 2);
    let startPage = Math.max(1, currentPage - halfPages);
    let endPage = Math.min(totalPages, currentPage + halfPages);

    if (currentPage <= halfPages) endPage = Math.min(totalPages, maxPagesToShow);
    else if (currentPage + halfPages >= totalPages) startPage = Math.max(1, totalPages - maxPagesToShow + 1);

    const pages: number[] = [];
    for (let p = startPage; p <= endPage; p++) pages.push(p);

    return (
      <div className="flex items-center gap-1">
        <button
          className="w-8 h-8 flex items-center justify-center rounded-lg text-sm text-purple-600 hover:bg-purple-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          disabled={currentPage === 1}
          onClick={() => onPageChange(1)}
        >
          &laquo;
        </button>
        <button
          className="w-8 h-8 flex items-center justify-center rounded-lg text-sm text-purple-600 hover:bg-purple-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          disabled={currentPage === 1}
          onClick={() => onPageChange(currentPage - 1)}
        >
          &lsaquo;
        </button>
        {startPage > 1 && <span className="px-1 text-gray-400">...</span>}
        {pages.map((page) => (
          <button
            key={page}
            className={`w-8 h-8 flex items-center justify-center rounded-lg text-sm transition-colors ${
              page === currentPage
                ? 'bg-purple-500 text-white'
                : 'text-purple-600 hover:bg-purple-50'
            }`}
            onClick={() => onPageChange(page)}
          >
            {page}
          </button>
        ))}
        {endPage < totalPages && <span className="px-1 text-gray-400">...</span>}
        <button
          className="w-8 h-8 flex items-center justify-center rounded-lg text-sm text-purple-600 hover:bg-purple-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          disabled={currentPage === totalPages}
          onClick={() => onPageChange(currentPage + 1)}
        >
          &rsaquo;
        </button>
        <button
          className="w-8 h-8 flex items-center justify-center rounded-lg text-sm text-purple-600 hover:bg-purple-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          disabled={currentPage === totalPages}
          onClick={() => onPageChange(totalPages)}
        >
          &raquo;
        </button>
      </div>
    );
  };

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-[70vh] bg-purple-50/5 rounded-2xl p-8 shadow-sm">
        <div className="animate-spin w-12 h-12 border-4 border-purple-200 border-t-purple-500 rounded-full mb-4" />
        <span className="text-purple-600 font-medium">加载草稿列表中，请稍候...</span>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-4">
      <div className="bg-white rounded-2xl shadow-sm mb-4 overflow-hidden">
        <div className="p-6">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-[22px] font-semibold text-purple-700 flex items-center gap-2">
              草稿历史记录
            </h3>
            <div className="bg-purple-100/60 px-4 py-2 rounded-full flex items-center text-sm">
              <span>今日下载: </span>
              <span className={`font-semibold ml-1 ${todayCount >= maxCount ? 'text-red-500' : 'text-purple-600'}`}>
                {todayCount}
              </span>
            </div>
          </div>

          <div className="divide-y divide-gray-100">
            {drafts.length > 0 ? (
              drafts.map((draft, index) => {
                const statusInfo = STATUS_MAP[draft.status] || STATUS_MAP[0];
                return (
                  <div
                    key={index}
                    className={`px-4 py-4 transition-all ${
                      hoveredIndex === index ? 'bg-purple-50/30 -translate-y-0.5 shadow-sm' : ''
                    }`}
                    onMouseEnter={() => setHoveredIndex(index)}
                    onMouseLeave={() => setHoveredIndex(null)}
                  >
                    <div className="flex justify-between items-center mb-2">
                      <div className="text-base font-medium">草稿 #{draft.id}</div>
                      <span
                        className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium border"
                        style={{
                          color: statusInfo.color,
                          borderColor: statusInfo.color,
                          backgroundColor: statusInfo.bg,
                        }}
                      >
                        {statusInfo.label}
                      </span>
                    </div>
                    <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2">
                      <div className="flex items-center">
                        <span className="text-sm text-gray-500 w-20">草稿ID:</span>
                        <span className="text-sm text-gray-800 font-mono">{draft.draft_id}</span>
                      </div>
                      <div className="flex items-center">
                        <span className="text-sm text-gray-500">解析时间: </span>
                        <span className="text-sm text-gray-800 font-medium ml-1">{formatDate(draft.time)}</span>
                      </div>
                    </div>
                    <div className="mt-1 flex items-center">
                      <span className="text-sm text-gray-500 min-w-[80px]">草稿地址:</span>
                      <span
                        className="text-sm truncate max-w-[75%]"
                        style={{ color: draft.draft_url ? '#1890ff' : '#999' }}
                        title={draft.draft_url || '暂无地址'}
                      >
                        {draft.draft_url || '暂无'}
                      </span>
                      {draft.draft_url && (
                        <button
                          className="ml-2 text-purple-500 hover:text-purple-700 transition-colors"
                          onClick={(e) => {
                            e.stopPropagation();
                            copyToClipboard(draft.draft_url);
                          }}
                          title="复制"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3"/>
                          </svg>
                        </button>
                      )}
                    </div>
                    <div className="mt-1 flex items-center">
                      <span className="text-sm text-gray-500 min-w-[80px]">视频地址:</span>
                      <span
                        className="text-sm truncate max-w-[75%]"
                        style={{ color: draft.video_url ? '#1890ff' : '#999' }}
                        title={draft.video_url || '暂无视频地址'}
                      >
                        {draft.video_url || '暂无'}
                      </span>
                      {draft.video_url && (
                        <button
                          className="ml-2 text-purple-500 hover:text-purple-700 transition-colors"
                          onClick={(e) => {
                            e.stopPropagation();
                            copyToClipboard(draft.video_url);
                          }}
                          title="复制"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3"/>
                          </svg>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="text-center py-8 text-gray-500">暂无草稿记录</div>
            )}
          </div>

          {drafts.length > 0 && (
            <div className="flex justify-between items-center mt-6">
              <div className="text-sm text-gray-500">
                总记录数: <span className="font-medium text-purple-600">{totalCount}</span>
              </div>
              {renderPagination()}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default DraftListPage;
```

- **验证**: 列表渲染正常，分页切换正常，状态标签颜色正确，复制功能正常，hover 效果正常

### Step 9: 翻译 RechargePage 组件

- **动作**: 将 recharge.js 翻译为 RechargePage.tsx
- **产出**: `src/components/reserve/RechargePage.tsx`
- **Bootstrap→Tailwind 对照**:

| 原始 (react-bootstrap / CSS) | Tailwind |
|-----|-----|
| `<Modal show={show} centered>` | `fixed inset-0 z-50 flex items-center justify-center bg-black/50` |
| `<Modal.Header>` | `px-6 py-4 border-b` |
| `<Modal.Body>` | `p-6 flex justify-center items-center` |
| `<Modal.Footer>` | `flex justify-end px-6 py-4 border-t` |
| `<Button variant="secondary">` | `bg-gray-200 hover:bg-gray-300 text-gray-700 px-4 py-2 rounded-lg` |
| `.recharge-content` (商品卡片) | `border rounded-xl p-6 hover:shadow-md transition-shadow cursor-pointer` |
| `.Market-button` (购买按钮) | `bg-purple-500 hover:bg-purple-600 text-white px-4 py-2 rounded-lg` |

- **代码片段**:

```tsx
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
```

- **验证**: 商品卡片渲染正常，点击购买弹出二维码弹窗，兑换码功能正常

### Step 10: 翻译 WalletPage 组件

- **动作**: 将 mywallet.js 翻译为 WalletPage.tsx
- **产出**: `src/components/reserve/WalletPage.tsx`
- **Bootstrap→Tailwind 对照**:

| 原始 (CSS class) | Tailwind |
|-----|-----|
| `.wallet-content` | `max-w-7xl mx-auto p-6 grid grid-cols-1 lg:grid-cols-3 gap-6` |
| `.user-card.container` | `bg-white rounded-xl p-6 shadow-sm` |
| `.number-circle` | `w-12 h-12 rounded-full bg-purple-100 text-purple-600 flex items-center justify-center text-xl font-semibold` |
| `.money-info` | `bg-white rounded-xl p-4 shadow-sm mt-4` |
| `.money-info-button` | `bg-purple-500 hover:bg-purple-600 text-white px-4 py-2 rounded-lg text-sm` |
| `.tuiguang` | `bg-white rounded-xl p-4 shadow-sm mt-4` |
| `.tuiguang-button` | `flex gap-3 mt-3` |
| `className='row'` | `flex` |

- **代码片段**:

```tsx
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
```

- **验证**: 用户信息、余额、推广链接、下级用户表、消费记录表渲染正常

### Step 11: 翻译 UserLoginModal 组件

- **动作**: 将 UserProfile.js 翻译为 UserLoginModal.tsx
- **产出**: `src/components/reserve/UserLoginModal.tsx`
- **Bootstrap→Tailwind 对照**:

| 原始 (react-bootstrap) | Tailwind |
|-----|-----|
| `<Modal show={show} centered>` | `fixed inset-0 z-50 flex items-center justify-center bg-black/50` |
| `<Form.Group>` | `mb-4` |
| `<Form.Label>` | `block text-sm font-medium text-gray-700 mb-1` |
| `<Form.Control type="text">` | `w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-purple-300 focus:border-purple-400 outline-none` |
| `<Button variant="primary">` | `bg-purple-500 hover:bg-purple-600 text-white px-4 py-2 rounded-lg` |
| `<Button variant="secondary" size="sm">` | `bg-gray-200 hover:bg-gray-300 text-gray-700 px-3 py-1.5 rounded-lg text-sm` |
| `<Row>` + `<Col sm="7">` | `grid grid-cols-12 gap-2` + `col-span-7` |
| `<Nav.Item>` | `flex items-center gap-2` |

- **代码片段**:

```tsx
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
```

- **验证**: 微信扫码/手机号登录切换正常，验证码倒计时正常，二维码显示正常

### Step 12: 翻译 ExportOptionModal 组件

- **动作**: 将 ExportJianyinModal.js 翻译为 ExportOptionModal.tsx
- **产出**: `src/components/reserve/ExportOptionModal.tsx`
- **Bootstrap→Tailwind 对照**:

| 原始 (react-bootstrap) | Tailwind |
|-----|-----|
| `<Modal show={show}>` | `fixed inset-0 z-50 flex items-center justify-center bg-black/50` |
| `<Modal.Header closeButton>` | `flex justify-between items-center px-6 py-4 border-b` |
| `<Modal.Body>` | `p-6` |
| `<Modal.Footer>` | `flex justify-end gap-3 px-6 py-4 border-t` |
| `<Form.Check type="radio">` | 自定义 radio + label |
| `<Button variant="secondary">` | `bg-gray-200 hover:bg-gray-300 text-gray-700 px-4 py-2 rounded-lg` |
| `<Button variant="primary">` | `bg-purple-500 hover:bg-purple-600 text-white px-4 py-2 rounded-lg` |

- **代码片段**:

```tsx
import React, { useState } from 'react';

interface ExportOption {
  value: string;
  label: string;
}

interface ExportOptionModalProps {
  show: boolean;
  title?: string;
  options: ExportOption[];
  onClose: () => void;
  onExport: (selectedValue: string) => void;
}

const ExportOptionModal: React.FC<ExportOptionModalProps> = ({
  show,
  title = '导出选项',
  options,
  onClose,
  onExport,
}) => {
  const [selectedOption, setSelectedOption] = useState(options[0]?.value || '');

  if (!show) return null;

  const handleConfirm = () => {
    onExport(selectedOption);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md mx-4 overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-center px-6 py-4 border-b border-gray-200">
          <h3 className="text-lg font-semibold">{title}</h3>
          <button className="text-gray-400 hover:text-gray-600 transition-colors" onClick={onClose}>
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/>
            </svg>
          </button>
        </div>
        <div className="p-6">
          <div className="space-y-3">
            {options.map((option) => (
              <label
                key={option.value}
                className={`flex items-center gap-3 px-4 py-3 border rounded-lg cursor-pointer transition-all ${
                  selectedOption === option.value
                    ? 'border-purple-500 bg-purple-50'
                    : 'border-gray-200 hover:border-purple-300'
                }`}
              >
                <input
                  type="radio"
                  name="exportOptions"
                  value={option.value}
                  checked={selectedOption === option.value}
                  onChange={(e) => setSelectedOption(e.target.value)}
                  className="w-4 h-4 text-purple-500 focus:ring-purple-400"
                />
                <span className="text-sm text-gray-700">{option.label}</span>
              </label>
            ))}
          </div>
        </div>
        <div className="flex justify-end gap-3 px-6 py-4 border-t border-gray-200">
          <button
            className="bg-gray-200 hover:bg-gray-300 text-gray-700 px-4 py-2 rounded-lg transition-colors"
            onClick={onClose}
          >
            取消
          </button>
          <button
            className="bg-purple-500 hover:bg-purple-600 text-white px-4 py-2 rounded-lg transition-colors"
            onClick={handleConfirm}
          >
            确认
          </button>
        </div>
      </div>
    </div>
  );
};

export default ExportOptionModal;
```

- **验证**: 弹窗打开/关闭正常，radio 选项切换正常，确认按钮触发 onExport 回调

### Step 13: 创建统一导出文件

- **动作**: 创建 `src/components/reserve/index.ts`
- **产出**: `src/components/reserve/index.ts`

```ts
export { default as AIFloatingChat } from './AIFloatingChat';
export { default as VipPurchaseModal } from './VipPurchaseModal';
export type { VipPurchaseModalRef } from './VipPurchaseModal';
export { default as VideoDownloadPanel } from './VideoDownloadPanel';
export { default as ImagePreviewModal } from './ImagePreviewModal';
export type { ImagePreviewModalRef } from './ImagePreviewModal';
export { default as MobileNavBar } from './MobileNavBar';
export { default as DockerMirrorMarket } from './DockerMirrorMarket';
export { default as DraftListPage } from './DraftListPage';
export { default as RechargePage } from './RechargePage';
export { default as WalletPage } from './WalletPage';
export { default as UserLoginModal } from './UserLoginModal';
export type { UserLoginModalRef } from './UserLoginModal';
export { default as ExportOptionModal } from './ExportOptionModal';
```

- **验证**: `npx tsc --noEmit` 无报错

## 4. 关键接口

### AIFloatingChat

```ts
interface AIFloatingChatProps {
  chatUrl: string;
  iconSrc?: string;
  onOpenChat?: () => void;
}
```

### VipPurchaseModal

```ts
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

interface VipPurchaseModalRef {
  showModal: () => void;
}
```

### VideoDownloadPanel

```ts
interface VideoItem {
  url: string;
  quality: string;
  extension: string;
  type: string;
}

interface VideoDownloadPanelProps {
  onSearch: (url: string) => Promise<VideoItem[]>;
  onDownload?: (url: string) => void;
}
```

### ImagePreviewModal

```ts
interface ImagePreviewModalProps {
  imgUrl?: string;
}

interface ImagePreviewModalRef {
  openModal: (url?: string) => void;
  closeModal: () => void;
}
```

### MobileNavBar

```ts
interface NavItem {
  path: string;
  label: string;
  icon: React.ReactNode;
  requireAuth?: boolean;
}

interface MobileNavBarProps {
  items: NavItem[];
  onUnauthorized?: (path: string) => void;
  isAuthenticated?: boolean;
}
```

### DockerMirrorMarket

```ts
interface MirrorItem {
  title: string;
  sub_title: string;
  [key: string]: unknown;
}

interface DockerMirrorMarketProps {
  mirrorList: MirrorItem[];
  onDeploy?: (index: number) => void;
}
```

### DraftListPage

```ts
type DraftStatus = 0 | 1 | 2 | 5 | 7;

interface DraftItem {
  id: number;
  draft_id: string;
  draft_url: string;
  video_url: string;
  status: DraftStatus;
  time: string;
}

interface DraftListPageProps {
  drafts: DraftItem[];
  todayCount: number;
  maxCount: number;
  totalCount: number;
  currentPage: number;
  totalPages: number;
  isLoading?: boolean;
  onPageChange: (page: number) => void;
  onCopy?: (text: string) => void;
}
```

### RechargePage

```ts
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
```

### WalletPage

```ts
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
```

### UserLoginModal

```ts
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

interface UserLoginModalRef {
  showLoginModal: () => void;
}
```

### ExportOptionModal

```ts
interface ExportOption {
  value: string;
  label: string;
}

interface ExportOptionModalProps {
  show: boolean;
  title?: string;
  options: ExportOption[];
  onClose: () => void;
  onExport: (selectedValue: string) => void;
}
```

## 5. Bootstrap→Tailwind 映射表

### 布局类

| Bootstrap | Tailwind | 说明 |
|-----------|----------|------|
| `container` | `max-w-7xl mx-auto px-4` | 响应式容器 |
| `container-fluid` | `w-full px-4` | 全宽容器 |
| `row` | `grid grid-cols-12 gap-4` | 栅格行 |
| `col` | `col-span-12` | 自动列 |
| `col-md-6` | `md:col-span-6` | 中屏6列 |
| `col-12` | `col-span-12` | 全宽 |
| `col-sm-7` | `sm:col-span-7` | 小屏7列 |
| `d-flex` | `flex` | 弹性布局 |
| `flex-wrap` | `flex-wrap` | 换行 |
| `justify-content-between` | `justify-between` | 两端对齐 |
| `justify-content-center` | `justify-center` | 居中 |
| `align-items-center` | `items-center` | 垂直居中 |
| `flex-column` | `flex-col` | 纵向排列 |

### 间距类

| Bootstrap | Tailwind | 说明 |
|-----------|----------|------|
| `mt-3` | `mt-3` | 上间距 |
| `mb-4` | `mb-4` | 下间距 |
| `m-2` | `m-2` | 四周间距 |
| `me-2` | `mr-2` | 右间距 |
| `ms-2` | `ml-2` | 左间距 |
| `p-4` | `p-4` | 内边距 |
| `px-4` | `px-4` | 水平内边距 |
| `py-2` | `py-2` | 垂直内边距 |

### react-bootstrap 组件映射

| react-bootstrap | Tailwind 实现 | 说明 |
|-----------------|---------------|------|
| `<Modal>` | `fixed inset-0 z-50 flex items-center justify-center bg-black/50` + 内部 `bg-white rounded-xl shadow-2xl` | 弹窗 |
| `<Modal.Header closeButton>` | `flex justify-between items-center px-6 py-4 border-b` + 关闭按钮 | 弹窗头部 |
| `<Modal.Body>` | `p-6` | 弹窗内容 |
| `<Modal.Footer>` | `flex justify-end gap-3 px-6 py-4 border-t` | 弹窗底部 |
| `<Button variant="primary">` | `bg-purple-500 hover:bg-purple-600 text-white px-4 py-2 rounded-lg transition-colors` | 主按钮 |
| `<Button variant="secondary">` | `bg-gray-200 hover:bg-gray-300 text-gray-700 px-4 py-2 rounded-lg transition-colors` | 次按钮 |
| `<Button variant="info">` | `bg-cyan-500 hover:bg-cyan-600 text-white px-3 py-1.5 rounded-lg transition-colors` | 信息按钮 |
| `<Button size="sm">` | `text-sm px-3 py-1.5` | 小按钮 |
| `<Card>` | `bg-white rounded-2xl shadow-sm overflow-hidden` | 卡片 |
| `<Card.Body>` | `p-6` | 卡片内容 |
| `<ListGroup>` | `divide-y divide-gray-100` | 列表组 |
| `<ListGroup.Item>` | `px-4 py-4` | 列表项 |
| `<Badge>` | `inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium border` | 标签 |
| `<Pagination>` | `flex items-center gap-1` | 分页 |
| `<Pagination.Item active>` | `w-8 h-8 flex items-center justify-center rounded-lg bg-purple-500 text-white` | 激活页码 |
| `<Form.Control>` | `w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-purple-300 focus:border-purple-400 outline-none` | 输入框 |
| `<Form.Check type="radio">` | `<input type="radio">` + `<label>` 组合 | 单选框 |
| `<Spinner animation="border">` | `animate-spin w-12 h-12 border-4 border-purple-200 border-t-purple-500 rounded-full` | 加载动画 |
| `<OverlayTrigger>` + `<Tooltip>` | HTML `title` 属性或自定义 Tooltip 组件 | 提示 |

### 文本与颜色类

| Bootstrap | Tailwind | 说明 |
|-----------|----------|------|
| `text-center` | `text-center` | 居中文本 |
| `text-sm` | `text-sm` | 小号文本 |
| `font-weight-bold` | `font-bold` | 粗体 |
| `text-muted` | `text-gray-500` | 弱化文本 |
| `text-primary` | `text-purple-600` | 主色文本 |
| `text-danger` | `text-red-500` | 危险色文本 |

## 6. 风险与缓解

| 风险 | 概率 | 影响 | 缓解 |
|------|------|------|------|
| Bootstrap→Tailwind 样式差异导致视觉不一致 | 中 | 中 | 逐组件截图对比，微调 Tailwind 类名 |
| react-bootstrap Modal 动画丢失 | 高 | 低 | 用 Tailwind `transition` + `transform` 实现淡入/缩放动画 |
| react-bootstrap-icons 依赖 | 中 | 低 | 替换为内联 SVG 或 lucide-react（项目已有 React 生态） |
| Electron ipcRenderer 耦合 | 低 | 中 | 已在翻译中改为 props 回调，由调用方决定如何打开外部链接 |
| Tailwind preflight 与原 Bootstrap CSS 冲突 | 低 | 高 | reserve 组件不引入 Bootstrap CSS，纯 Tailwind 实现 |
| 支付轮询定时器泄漏 | 中 | 中 | 统一 clearTimers 模式，useEffect 清理函数兜底 |
| forwardRef + useImperativeHandle 类型定义复杂 | 低 | 低 | 使用 Ref 接口导出，调用方通过 ref.current.showModal() 控制 |

## 7. 验证计划

### 组件渲染验证

| 组件 | 验证项 | 方法 |
|------|--------|------|
| AIFloatingChat | 浮窗渲染、最小化/展开 | 视觉检查 + 点击交互 |
| VipPurchaseModal | 弹窗打开/关闭、商品切换、支付方式切换 | ref.showModal() + 点击测试 |
| VideoDownloadPanel | 输入框、搜索按钮、loading 状态、结果列表 | 输入测试 + mock onSearch |
| ImagePreviewModal | 图片居中显示、遮罩关闭 | ref.openModal() + 点击遮罩 |
| MobileNavBar | 底部导航、路由切换、未登录拦截 | 路由切换 + mock isAuthenticated |
| DockerMirrorMarket | 卡片网格、部署按钮 | 视觉检查 + 点击回调 |
| DraftListPage | 列表渲染、分页、状态标签、复制 | 分页点击 + 复制测试 |
| RechargePage | 商品卡片、二维码弹窗、兑换码 | 点击购买 + mock onOrderCreate |
| WalletPage | 用户信息、余额、推广链接、表格 | 视觉检查 + 复制链接 |
| UserLoginModal | 微信/手机号切换、验证码倒计时、二维码 | 切换登录方式 + 倒计时观察 |
| ExportOptionModal | radio 切换、确认/取消 | 选项切换 + 回调验证 |

### 交互功能验证

| 功能 | 验证方法 |
|------|---------|
| Modal 打开/关闭 | 点击遮罩关闭、点击关闭按钮关闭、ESC 键关闭 |
| 支付轮询 | mock onOrderCheck 返回 status=2，验证弹窗自动关闭 |
| 验证码倒计时 | 点击获取验证码，观察 60 秒倒计时 |
| 分页切换 | 点击页码，验证 onPageChange 回调参数 |
| 复制功能 | 点击复制按钮，验证 navigator.clipboard 调用 |

### 响应式布局验证

| 断点 | 验证组件 |
|------|---------|
| mobile (<640px) | MobileNavBar 显示、DraftListPage 单列、WalletPage 单列 |
| tablet (640-1024px) | DockerMirrorMarket 2列、RechargePage 3列 |
| desktop (>1024px) | WalletPage 3列布局、DraftListPage 双列详情 |

### TypeScript 编译验证

```bash
npx tsc --noEmit
```

零错误通过。

## 8. 回退方案

如果翻译过程中发现无法解决的样式兼容问题，执行以下回退：

1. 保留已完成翻译的组件（不删除）
2. 未翻译的组件仅输出设计模式文档（含 Bootstrap→Tailwind 映射关系、Props 接口定义、交互流程图）
3. 文档放置于 `src/components/reserve/README.md`，标注各组件翻译状态

## 9. 执行检查清单 (RLPVV)

- [x] Read: 源码 11 个 Bootstrap 组件已全部读取分析
- [x] Locate: 必改文件为 `src/components/reserve/` 下 11 个新文件 + 1 个 index.ts；不动文件为现有 `src/components/` 下所有组件
- [x] Plan: 本文档即为 Plan 产出
- [ ] Patch: 按步骤 1-13 原子提交，每步完成后 `npx tsc --noEmit` 验证
- [ ] Verify: 按第 7 节验证计划执行

### 文件变更清单

| 操作 | 文件路径 | 说明 |
|------|---------|------|
| 新增 | `src/components/reserve/index.ts` | 统一导出 |
| 新增 | `src/components/reserve/AIFloatingChat.tsx` | AI客服浮窗 |
| 新增 | `src/components/reserve/VipPurchaseModal.tsx` | VIP购买弹窗 |
| 新增 | `src/components/reserve/VideoDownloadPanel.tsx` | 视频下载面板 |
| 新增 | `src/components/reserve/ImagePreviewModal.tsx` | 图片放大预览 |
| 新增 | `src/components/reserve/MobileNavBar.tsx` | 移动端底部导航 |
| 新增 | `src/components/reserve/DockerMirrorMarket.tsx` | Docker镜像市场 |
| 新增 | `src/components/reserve/DraftListPage.tsx` | 草稿分页列表 |
| 新增 | `src/components/reserve/RechargePage.tsx` | 充值页 |
| 新增 | `src/components/reserve/WalletPage.tsx` | 钱包页 |
| 新增 | `src/components/reserve/UserLoginModal.tsx` | 用户登录弹窗 |
| 新增 | `src/components/reserve/ExportOptionModal.tsx` | 导出选项弹窗 |

### 不动文件

- `src/components/` 下所有现有组件（19 个 .tsx 文件）
- `tailwind.config.*` / `vite.config.ts` / `package.json` — 无需修改
- 现有路由、状态管理、API 层 — 无需修改
