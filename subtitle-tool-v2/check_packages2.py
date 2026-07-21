#!/usr/bin/env python3
import sys
print("Python:", sys.executable)
try:
    import whisperx
    print("whisperx: INSTALLED")
except ImportError as e:
    print("whisperx: NOT INSTALLED -", e)

try:
    import pyannote.audio
    print("pyannote.audio:", pyannote.audio.__version__)
except ImportError as e:
    print("pyannote.audio: NOT INSTALLED -", e)

try:
    import faster_whisper
    print("faster-whisper:", faster_whisper.__version__)
except ImportError as e:
    print("faster-whisper: NOT INSTALLED -", e)

try:
    import torch
    print("torch:", torch.__version__, "| CUDA:", torch.cuda.is_available())
except ImportError as e:
    print("torch: NOT INSTALLED -", e)

try:
    import transformers
    print("transformers:", transformers.__version__)
except ImportError as e:
    print("transformers: NOT INSTALLED -", e)

try:
    import nltk
    print("nltk:", nltk.__version__)
except ImportError as e:
    print("nltk: NOT INSTALLED -", e)

try:
    import omegaconf
    print("omegaconf:", omegaconf.__version__)
except ImportError as e:
    print("omegaconf: NOT INSTALLED -", e)

try:
    import torchvision
    print("torchvision:", torchvision.__version__)
except ImportError as e:
    print("torchvision: NOT INSTALLED -", e)