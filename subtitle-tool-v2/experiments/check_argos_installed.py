#!/usr/bin/env python3
"""
检查 Argos Translate 已安装的语言包
"""

import argostranslate.package

print("检查已安装的语言包...")

# 列出所有已安装的包
try:
    installed_packages = argostranslate.package.get_installed()
    print(f"找到 {len(installed_packages)} 个已安装的语言包:")
    
    for pkg in installed_packages:
        print(f"  - {pkg.from_code} → {pkg.to_code}")
        print(f"    名称: {pkg.name}")
        print(f"    版本: {pkg.version}")
        print()
except Exception as e:
    print(f"错误: {str(e)}")

print("操作完成")