import { useState, useEffect, useImperativeHandle, forwardRef, useCallback } from 'react';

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
