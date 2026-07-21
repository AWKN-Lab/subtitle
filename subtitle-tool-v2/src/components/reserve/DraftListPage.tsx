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
  0: { label: '未提交', color: '#666', bg: '#66666615' },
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
