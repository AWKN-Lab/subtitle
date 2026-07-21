"""Unit tests for tts_api key functions"""
import sys
sys.path.insert(0, r'c:\Users\10919\Desktop\AI\视频字幕\subtitle-tool-v2')

from tts_api import sanitize_text_for_tts, resolve_engine, TTSState, PIPER_VOICE_MODEL_MAP

tests = [
    ('sanitize music tag', sanitize_text_for_tts('Hello [Music] world') == 'Hello world'),
    ('sanitize ellipsis', sanitize_text_for_tts('Hello... world...') == 'Hello. world'),
    ('sanitize empty', sanitize_text_for_tts('[Music]') == ''),
    ('sanitize normal', sanitize_text_for_tts('Hello world.') == 'Hello world.'),
    ('sanitize newlines', sanitize_text_for_tts('Hello\n\nworld') == 'Hello world'),
    ('sanitize music symbol', sanitize_text_for_tts('Song ♪ here') == 'Song  here'),
    ('en -> piper', resolve_engine('en', 'piper') == 'piper'),
    ('tl -> mms', resolve_engine('tl', 'piper') == 'mms'),
    ('fil -> mms', resolve_engine('fil', 'piper') == 'mms'),
    ('zh -> piper', resolve_engine('zh', 'piper') == 'piper'),
    ('unknown -> edge', resolve_engine('ja', 'piper') == 'edge'),
    ('en_US-lessac-high in map', 'en_US-lessac-high' in PIPER_VOICE_MODEL_MAP),
    ('en_US-joe-medium in map', 'en_US-joe-medium' in PIPER_VOICE_MODEL_MAP),
    ('en_US-amy-medium in map', 'en_US-amy-medium' in PIPER_VOICE_MODEL_MAP),
    ('zh_CN-xiao_ya-medium in map', 'zh_CN-xiao_ya-medium' in PIPER_VOICE_MODEL_MAP),
]

print('=== Unit Tests ===')
all_pass = True
for name, passed in tests:
    status = 'PASS' if passed else 'FAIL'
    print(f'  [{status}] {name}')
    if not passed:
        all_pass = False

print(f'\nOverall: {"ALL PASS" if all_pass else "SOME FAILED"}')
