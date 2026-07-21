"""
安全审计脚本
定期检查代码中的安全漏洞
"""

import os
import re
import json
from pathlib import Path
from datetime import datetime


class SecurityAuditor:
    """安全审计器"""

    def __init__(self, project_root: str):
        self.project_root = Path(project_root)
        self.issues = []
        self.warnings = []

    def audit(self):
        """执行完整审计"""
        print("=" * 60)
        print("开始安全审计")
        print("=" * 60)

        self.check_hardcoded_tokens()
        self.check_command_injection()
        self.check_path_traversal()
        self.check_sql_injection()
        self.check_xss_vulnerabilities()
        self.check_insecure_dependencies()

        self.generate_report()

    def check_hardcoded_tokens(self):
        """检查硬编码的敏感信息"""
        print("\n[1/6] 检查硬编码Token...")

        token_patterns = [
            r'hf_[a-zA-Z0-9]{34}',  # HuggingFace token
            r'sk-[a-zA-Z0-9]{48}',   # OpenAI API key
            r'ghp_[a-zA-Z0-9]{36}',  # GitHub token
            r'AKIA[0-9A-Z]{16}',     # AWS key
        ]

        for pattern in token_patterns:
            for py_file in self.project_root.rglob("*.py"):
                if "venv" in str(py_file) or "__pycache__" in str(py_file):
                    continue
                content = py_file.read_text(encoding="utf-8")
                matches = re.findall(pattern, content)
                for match in matches:
                    self.issues.append({
                        "type": "硬编码Token",
                        "file": str(py_file.relative_to(self.project_root)),
                        "match": match[:10] + "...",
                        "severity": "高危"
                    })

        if not any(issue["type"] == "硬编码Token" for issue in self.issues):
            print("  ✅ 未发现硬编码Token")

    def check_command_injection(self):
        """检查命令注入漏洞"""
        print("\n[2/6] 检查命令注入漏洞...")

        for py_file in self.project_root.rglob("*.py"):
            if "venv" in str(py_file) or "__pycache__" in str(py_file):
                continue
            content = py_file.read_text(encoding="utf-8")

            # 检查危险的shell=True用法
            if "shell=True" in content:
                lines = content.split("\n")
                for i, line in enumerate(lines, 1):
                    if "shell=True" in line:
                        # 检查是否有安全注释
                        if "# 安全" not in line and "# security" not in line.lower():
                            self.issues.append({
                                "type": "命令注入风险",
                                "file": str(py_file.relative_to(self.project_root)),
                                "line": i,
                                "severity": "高危"
                            })

        if not any(issue["type"] == "命令注入风险" for issue in self.issues):
            print("  ✅ 未发现命令注入风险")

    def check_path_traversal(self):
        """检查路径遍历漏洞"""
        print("\n[3/6] 检查路径遍历漏洞...")

        for py_file in self.project_root.rglob("*.py"):
            if "venv" in str(py_file) or "__pycache__" in str(py_file):
                continue
            content = py_file.read_text(encoding="utf-8")

            # 检查是否使用了路径验证函数
            if "open(" in content or "Path(" in content:
                if "validate_path_within_base" not in content and "sanitize_filename" not in content:
                    # 检查是否是处理用户输入的文件路径
                    if "request" in content or "filename" in content:
                        self.warnings.append({
                            "type": "潜在路径遍历风险",
                            "file": str(py_file.relative_to(self.project_root)),
                            "severity": "中危"
                        })

        if not any(w["type"] == "潜在路径遍历风险" for w in self.warnings):
            print("  ✅ 未发现路径遍历风险")

    def check_sql_injection(self):
        """检查SQL注入漏洞"""
        print("\n[4/6] 检查SQL注入漏洞...")

        sql_patterns = [
            r'execute\s*\(\s*["\'].*%s',
            r'execute\s*\(\s*["\'].*\{.*\}',
            r'execute\s*\(\s*f["\']',
        ]

        for py_file in self.project_root.rglob("*.py"):
            if "venv" in str(py_file) or "__pycache__" in str(py_file):
                continue
            content = py_file.read_text(encoding="utf-8")

            for pattern in sql_patterns:
                if re.search(pattern, content):
                    self.issues.append({
                        "type": "SQL注入风险",
                        "file": str(py_file.relative_to(self.project_root)),
                        "severity": "高危"
                    })

        if not any(issue["type"] == "SQL注入风险" for issue in self.issues):
            print("  ✅ 未发现SQL注入风险")

    def check_xss_vulnerabilities(self):
        """检查XSS漏洞"""
        print("\n[5/6] 检查XSS漏洞...")

        # 检查前端代码
        for tsx_file in self.project_root.rglob("*.tsx"):
            content = tsx_file.read_text(encoding="utf-8")

            # 检查危险的innerHTML使用
            if "innerHTML" in content or "dangerouslySetInnerHTML" in content:
                self.warnings.append({
                    "type": "潜在XSS风险",
                    "file": str(tsx_file.relative_to(self.project_root)),
                    "severity": "中危"
                })

        if not any(w["type"] == "潜在XSS风险" for w in self.warnings):
            print("  ✅ 未发现XSS风险")

    def check_insecure_dependencies(self):
        """检查不安全的依赖"""
        print("\n[6/6] 检查依赖安全性...")

        req_file = self.project_root / "requirements.txt"
        if req_file.exists():
            content = req_file.read_text(encoding="utf-8")
            # 检查是否有未指定版本的依赖
            for line in content.split("\n"):
                line = line.strip()
                if line and not line.startswith("#"):
                    if "==" not in line and ">=" not in line and "<=" not in line:
                        self.warnings.append({
                            "type": "依赖版本未固定",
                            "package": line,
                            "severity": "低危"
                        })

        if not any(w["type"] == "依赖版本未固定" for w in self.warnings):
            print("  ✅ 所有依赖版本已固定")

    def generate_report(self):
        """生成审计报告"""
        print("\n" + "=" * 60)
        print("安全审计报告")
        print("=" * 60)

        report = {
            "timestamp": datetime.now().isoformat(),
            "summary": {
                "total_issues": len(self.issues),
                "total_warnings": len(self.warnings),
                "high_severity": len([i for i in self.issues if i.get("severity") == "高危"]),
                "medium_severity": len([i for i in self.issues + self.warnings if i.get("severity") == "中危"]),
            },
            "issues": self.issues,
            "warnings": self.warnings
        }

        if self.issues:
            print(f"\n🚨 发现 {len(self.issues)} 个问题：")
            for issue in self.issues:
                print(f"  [{issue['severity']}] {issue['type']}")
                print(f"    文件: {issue.get('file', 'N/A')}")
                if 'line' in issue:
                    print(f"    行号: {issue['line']}")
        else:
            print("\n✅ 未发现问题")

        if self.warnings:
            print(f"\n⚠️ 发现 {len(self.warnings)} 个警告：")
            for warning in self.warnings:
                print(f"  [{warning['severity']}] {warning['type']}")
                print(f"    文件: {warning.get('file', 'N/A')}")
        else:
            print("\n✅ 未发现警告")

        # 保存报告
        report_file = self.project_root / "security_audit_report.json"
        with open(report_file, "w", encoding="utf-8") as f:
            json.dump(report, f, ensure_ascii=False, indent=2)

        print(f"\n📄 报告已保存: {report_file}")
        print("=" * 60)

        return report


if __name__ == "__main__":
    project_root = Path(__file__).parent.parent
    auditor = SecurityAuditor(project_root)
    auditor.audit()
