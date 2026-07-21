#!/usr/bin/env python3
import sys
print("Python:", sys.executable)
try:
    import pyannote.audio
    print("pyannote.audio:", pyannote.audio.__version__)
except ImportError as e:
    print("pyannote.audio: NOT INSTALLED -", e)

try:
    import torch
    print("torch:", torch.__version__, "| CUDA:", torch.cuda.is_available())
except ImportError as e:
    print("torch: NOT INSTALLED -", e)

try:
    import torchaudio
    print("torchaudio:", torchaudio.__version__)
except ImportError as e:
    print("torchaudio: NOT INSTALLED -", e)

try:
    import whisperx
    print("whisperx: INSTALLED (imported)")
except ImportError as e:
    print("whisperx: NOT INSTALLED -", e)