#!/usr/bin/env python3
"""
下载所有需要的语言包
"""

import argostranslate.package

# 需要下载的语言对
language_pairs = [
    ('zh', 'en'),  # 中文 → 英语
    ('en', 'th'),  # 英语 → 泰语
    ('en', 'vi'),  # 英语 → 越南语
    ('en', 'ja'),  # 英语 → 日语
    ('en', 'ko'),  # 英语 → 韩语
    ('en', 'ms'),  # 英语 → 马来语
    ('en', 'tl'),  # 英语 → 菲律宾语
]

print("=" * 60)
print("开始下载语言包...")
print("=" * 60)

# 更新包索引
print("更新语言包索引...")
argostranslate.package.update_package_index()
available_packages = argostranslate.package.get_available_packages()

for from_code, to_code in language_pairs:
    print(f"\n正在下载: {from_code} → {to_code}")
    
    # 查找并下载语言包
    found = False
    for pkg in available_packages:
        if pkg.from_code == from_code and pkg.to_code == to_code:
            print(f"找到语言包: {pkg.from_code} → {pkg.to_code}")
            print("正在下载...")
            
            try:
                # 下载并安装
                pkg_path = pkg.download()
                argostranslate.package.install_from_path(pkg_path)
                print("✅ 安装成功!")
                found = True
            except Exception as e:
                print(f"❌ 安装失败: {e}")
            break
    
    if not found:
        print(f"❌ 未找到语言包: {from_code} → {to_code}")

print("\n" + "=" * 60)
print("语言包下载完成！")
print("=" * 60)

# 显示已安装的语言包
print("\n已安装的语言包:")
installed = argostranslate.package.get_installed()
for pkg in installed:
    print(f"- {pkg.from_code} → {pkg.to_code}")
