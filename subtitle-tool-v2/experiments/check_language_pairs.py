#!/usr/bin/env python3
"""
检查 Argos Translate 支持的语言对
"""

import argostranslate.package

print("更新语言包索引...")
argostranslate.package.update_package_index()

print("\n获取可用的语言包...")
available_packages = argostranslate.package.get_available_packages()

print("\n中文相关的语言包：")
chinese_packages = []
for pkg in available_packages:
    if pkg.from_code == 'zh' or pkg.to_code == 'zh':
        chinese_packages.append(pkg)
        print(f"- {pkg.from_code} -> {pkg.to_code}")

print(f"\n找到 {len(chinese_packages)} 个中文相关的语言包")

print("\n越南语相关的语言包：")
vietnamese_packages = []
for pkg in available_packages:
    if pkg.from_code == 'vi' or pkg.to_code == 'vi':
        vietnamese_packages.append(pkg)
        print(f"- {pkg.from_code} -> {pkg.to_code}")

print(f"\n找到 {len(vietnamese_packages)} 个越南语相关的语言包")

print("\n检查是否有直接的中文到越南语语言包：")
direct_zh_vi = False
for pkg in available_packages:
    if pkg.from_code == 'zh' and pkg.to_code == 'vi':
        direct_zh_vi = True
        print(f"找到直接语言包：{pkg.from_code} -> {pkg.to_code}")
        break

if not direct_zh_vi:
    print("没有找到直接的中文到越南语语言包")

print("\n操作完成")