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
