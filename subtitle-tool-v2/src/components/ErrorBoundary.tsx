/**
 * ErrorBoundary Component
 * React 错误边界组件，捕获子组件异常，显示友好错误提示
 */

import React, { Component, ReactNode } from "react";

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("[ErrorBoundary] Caught error:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }
      return (
        <div
          style={{
            padding: "24px",
            backgroundColor: "#1a1a1e",
            borderRadius: "12px",
            border: "1px solid #e74c3c",
            textAlign: "center",
          }}
        >
          <div
            style={{
              fontSize: "48px",
              marginBottom: "16px",
            }}
          >
            ⚠️
          </div>
          <h3
            style={{
              color: "#e74c3c",
              marginBottom: "8px",
            }}
          >
            组件加载失败
          </h3>
          <p
            style={{
              color: "#888",
              fontSize: "13px",
              marginBottom: "16px",
            }}
          >
            {this.state.error?.message || "未知错误"}
          </p>
          <button
            onClick={() => this.setState({ hasError: false, error: null })}
            style={{
              padding: "8px 16px",
              backgroundColor: "#4a90d9",
              color: "#fff",
              border: "none",
              borderRadius: "4px",
              cursor: "pointer",
              fontSize: "13px",
            }}
          >
            重试
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
