#!/usr/bin/env python3
"""
检查 Argos Translate API
"""

import argostranslate
import argostranslate.translate

print("Argos Translate 版本:", argostranslate.__version__)
print()

# 检查可用的方法
print("argostranslate.translate 模块方法:")
for item in dir(argostranslate.translate):
    if not item.startswith('_'):
        print(f"  - {item}")
print()

# 测试翻译
try:
    result = argostranslate.translate.translate("欢迎观看本视频", "zh", "en")
    print(f"中文 → 英文: {result}")
    
    result = argostranslate.translate.translate("Welcome to this video", "en", "th")
    print(f"英文 → 泰语: {result}")
    
    result = argostranslate.translate.translate("Welcome to this video", "en", "vi")
    print(f"英文 → 越南语: {result}")
except Exception as e:
    print(f"翻译错误: {str(e)}")

print("\n操作完成")