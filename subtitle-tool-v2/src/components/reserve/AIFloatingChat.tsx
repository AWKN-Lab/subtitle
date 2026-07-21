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
