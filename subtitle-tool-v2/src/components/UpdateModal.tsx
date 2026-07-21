import React from 'react';
import './UpdateModal.css';

export interface VersionInfo {
  version: string;
  release_date: string;
  download_url: string;
  changelog: string[];
  is_mandatory: boolean;
}

export interface UpdateModalProps {
  visible: boolean;
  versionInfo: VersionInfo | null;
  onUpdate: () => void;
  onRemindLater: () => void;
}

const UpdateModal: React.FC<UpdateModalProps> = ({
  visible,
  versionInfo,
  onUpdate,
  onRemindLater,
}) => {
  if (!visible || !versionInfo) return null;

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString('zh-CN', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  };

  const handleOverlayClick = () => {
    if (!versionInfo.is_mandatory) {
      onRemindLater();
    }
  };

  return (
    <div className="update-modal-overlay" onClick={handleOverlayClick}>
      <div className="update-modal-container" onClick={(e) => e.stopPropagation()}>
        <div className="update-modal-header">
          <h2 className="update-title">
            {versionInfo.is_mandatory ? '⚠️ 必须更新' : '🎉 发现新版本'}
          </h2>
          <span className="update-version">
            版本 {versionInfo.version}
          </span>
        </div>

        <div className="update-modal-body">
          <span className="release-date">
            发布于 {formatDate(versionInfo.release_date)}
          </span>

          {versionInfo.changelog && versionInfo.changelog.length > 0 && (
            <div className="changelog-section">
              <h3 className="changelog-title">更新内容</h3>
              <ul className="changelog-list">
                {versionInfo.changelog.map((item, index) => (
                  <li key={index} className="changelog-item">
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="update-modal-footer">
          <button
            className="update-button"
            onClick={onUpdate}
          >
            📥 立即更新
          </button>
          {!versionInfo.is_mandatory && (
            <button
              className="remind-later-button"
              onClick={onRemindLater}
            >
              ⏰ 稍后提醒我
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default UpdateModal;