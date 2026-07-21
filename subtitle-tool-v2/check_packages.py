#!/usr/bin/env python3
import sys
print("Python:", sys.executable)
try:
    import whisperx
    print("whisperx:", whisperx.__version__)
except ImportError as e:
    print("whisperx: NOT INSTALLED -", e)

try:
    import pyannote
    print("pyannote.audio:", pyannote.__version__)
except ImportError as e:
    print("pyannote.audio: NOT INSTALLED -", e)

try:
    import torch
    print("torch:", torch.__version__, "| CUDA:", torch.cuda.is_available())
except ImportError as e:
    print("torch: NOT INSTALLED -", e)

try:
    import requests
    print("requests:", requests.__version__)
except ImportError as e:
    print("requests: NOT INSTALLED -", e)