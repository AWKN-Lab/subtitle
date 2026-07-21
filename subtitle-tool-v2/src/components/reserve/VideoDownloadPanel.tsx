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
