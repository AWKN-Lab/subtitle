"""
错误监控和日志收集模块
提供统一的错误监控、日志收集和告警功能
"""

import os
import sys
import json
import logging
import traceback
from pathlib import Path
from datetime import datetime
from typing import Optional, Dict, Any
from logging.handlers import RotatingFileHandler


class ErrorMonitor:
    """错误监控器"""

    def __init__(self, log_dir: str = "logs", app_name: str = "subtitle-tool"):
        self.log_dir = Path(log_dir)
        self.log_dir.mkdir(exist_ok=True)
        self.app_name = app_name
        self.error_counts: Dict[str, int] = {}
        self.setup_logging()

    def setup_logging(self):
        """配置日志系统"""
        # 创建日志格式
        formatter = logging.Formatter(
            '%(asctime)s - %(name)s - %(levelname)s - %(message)s'
        )

        # 文件处理器（按大小轮转）
        file_handler = RotatingFileHandler(
            self.log_dir / f"{self.app_name}.log",
            maxBytes=10*1024*1024,  # 10MB
            backupCount=5,
            encoding='utf-8'
        )
        file_handler.setFormatter(formatter)

        # 错误日志处理器
        error_handler = RotatingFileHandler(
            self.log_dir / f"{self.app_name}_error.log",
            maxBytes=10*1024*1024,
            backupCount=10,
            encoding='utf-8'
        )
        error_handler.setLevel(logging.ERROR)
        error_handler.setFormatter(formatter)

        # 控制台处理器
        console_handler = logging.StreamHandler(sys.stdout)
        console_handler.setFormatter(formatter)

        # 配置根日志器
        self.logger = logging.getLogger(self.app_name)
        self.logger.setLevel(logging.INFO)
        self.logger.addHandler(file_handler)
        self.logger.addHandler(error_handler)
        self.logger.addHandler(console_handler)

    def log_error(self, error: Exception, context: Optional[Dict[str, Any]] = None):
        """
        记录错误信息

        Args:
            error: 异常对象
            context: 错误上下文信息
        """
        error_type = type(error).__name__
        error_message = str(error)
        stack_trace = traceback.format_exc()

        # 统计错误次数
        self.error_counts[error_type] = self.error_counts.get(error_type, 0) + 1

        # 构建错误记录
        error_record = {
            "timestamp": datetime.now().isoformat(),
            "error_type": error_type,
            "error_message": error_message,
            "stack_trace": stack_trace,
            "context": context or {},
            "count": self.error_counts[error_type]
        }

        # 记录到日志
        self.logger.error(
            f"Error: {error_type} - {error_message}\n"
            f"Context: {json.dumps(context, ensure_ascii=False)}\n"
            f"Stack trace:\n{stack_trace}"
        )

        # 保存结构化错误记录
        self._save_error_record(error_record)

        # 检查是否需要告警
        self._check_alert(error_type, error_record)

    def _save_error_record(self, record: Dict[str, Any]):
        """保存错误记录到JSON文件"""
        date_str = datetime.now().strftime("%Y-%m-%d")
        error_file = self.log_dir / f"errors_{date_str}.json"

        errors = []
        if error_file.exists():
            try:
                with open(error_file, "r", encoding="utf-8") as f:
                    errors = json.load(f)
            except json.JSONDecodeError:
                errors = []

        errors.append(record)

        with open(error_file, "w", encoding="utf-8") as f:
            json.dump(errors, f, ensure_ascii=False, indent=2)

    def _check_alert(self, error_type: str, record: Dict[str, Any]):
        """检查是否需要发送告警"""
        count = record["count"]

        # 错误次数阈值告警
        if count >= 10:
            self.logger.critical(
                f"ALERT: Error '{error_type}' occurred {count} times! "
                f"Latest: {record['error_message']}"
            )
            self._send_alert(error_type, record, "critical")
        elif count >= 5:
            self.logger.warning(
                f"WARNING: Error '{error_type}' occurred {count} times"
            )
            self._send_alert(error_type, record, "warning")

    def _send_alert(self, error_type: str, record: Dict[str, Any], level: str):
        """发送告警（可扩展为邮件、钉钉等）"""
        alert_message = f"""
[{level.upper()}] 字幕工具错误告警

错误类型: {error_type}
错误次数: {record['count']}
错误信息: {record['error_message']}
发生时间: {record['timestamp']}

上下文信息:
{json.dumps(record['context'], ensure_ascii=False, indent=2)}

堆栈跟踪:
{record['stack_trace'][:500]}...
"""

        # 保存告警记录
        alert_file = self.log_dir / "alerts.log"
        with open(alert_file, "a", encoding="utf-8") as f:
            f.write(f"{datetime.now().isoformat()} - {level.upper()}\n")
            f.write(alert_message)
            f.write("\n" + "="*60 + "\n")

        # TODO: 集成邮件、钉钉、企业微信等告警渠道
        self.logger.info(f"Alert sent: {error_type} ({level})")

    def get_error_summary(self, days: int = 7) -> Dict[str, Any]:
        """
        获取错误统计摘要

        Args:
            days: 统计天数

        Returns:
            错误统计信息
        """
        summary = {
            "total_errors": 0,
            "error_types": {},
            "recent_errors": []
        }

        # 读取最近几天的错误记录
        for i in range(days):
            date_str = (datetime.now() - __import__('datetime').timedelta(days=i)).strftime("%Y-%m-%d")
            error_file = self.log_dir / f"errors_{date_str}.json"

            if error_file.exists():
                try:
                    with open(error_file, "r", encoding="utf-8") as f:
                        errors = json.load(f)
                        summary["total_errors"] += len(errors)

                        for error in errors:
                            error_type = error["error_type"]
                            summary["error_types"][error_type] = summary["error_types"].get(error_type, 0) + 1

                        summary["recent_errors"].extend(errors[-5:])  # 最近5条
                except Exception as e:
                    self.logger.error(f"Failed to read error file {error_file}: {e}")

        return summary

    def cleanup_old_logs(self, days: int = 30):
        """清理旧日志文件"""
        cutoff = datetime.now() - __import__('datetime').timedelta(days=days)

        for log_file in self.log_dir.glob("errors_*.json"):
            try:
                # 从文件名提取日期
                date_str = log_file.stem.replace("errors_", "")
                file_date = datetime.strptime(date_str, "%Y-%m-%d")

                if file_date < cutoff:
                    log_file.unlink()
                    self.logger.info(f"Cleaned up old log: {log_file}")
            except Exception as e:
                self.logger.error(f"Failed to cleanup {log_file}: {e}")


# 全局错误监控实例
_error_monitor: Optional[ErrorMonitor] = None


def get_error_monitor() -> ErrorMonitor:
    """获取全局错误监控实例"""
    global _error_monitor
    if _error_monitor is None:
        _error_monitor = ErrorMonitor()
    return _error_monitor


def log_exception(error: Exception, context: Optional[Dict[str, Any]] = None):
    """便捷函数：记录异常"""
    monitor = get_error_monitor()
    monitor.log_error(error, context)


if __name__ == "__main__":
    # 测试错误监控
    monitor = ErrorMonitor()

    try:
        1 / 0
    except Exception as e:
        monitor.log_error(e, {"operation": "test", "user": "admin"})

    summary = monitor.get_error_summary()
    print(json.dumps(summary, ensure_ascii=False, indent=2))
