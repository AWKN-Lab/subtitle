/**
 * 公共样式定义
 * 提取各页面重复使用的样式对象，避免代码冗余
 */

/**
 * 按钮基础样式
 */
export const buttonBaseStyle = {
  padding: "10px 16px",
  borderRadius: "8px",
  fontSize: "13px",
  fontWeight: "500",
  border: "none",
  cursor: "pointer",
  transition: "all 0.2s",
} as const;

/**
 * 主按钮样式（渐变蓝色）
 */
export const buttonPrimaryStyle = {
  ...buttonBaseStyle,
  background: "linear-gradient(135deg, #06b6d4 0%, #3b82f6 100%)",
  color: "#ffffff",
} as const;

/**
 * 次要按钮样式（灰色边框）
 */
export const buttonSecondaryStyle = {
  ...buttonBaseStyle,
  backgroundColor: "#25252b",
  color: "#d4d4d8",
  border: "1px solid #3a3a42",
} as const;

/**
 * 危险按钮样式（红色）
 */
export const buttonDangerStyle = {
  ...buttonBaseStyle,
  backgroundColor: "#ef4444",
  color: "#ffffff",
} as const;

/**
 * 禁用按钮样式
 */
export const buttonDisabledStyle = {
  ...buttonBaseStyle,
  backgroundColor: "#3a3a42",
  color: "#71717a",
  cursor: "not-allowed",
} as const;
