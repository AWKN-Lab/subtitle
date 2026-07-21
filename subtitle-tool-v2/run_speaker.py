#!/usr/bin/env python3
import os, sys
sys.path.insert(0, "/var/www/subtitle-tool/backend")

# Load env
if os.path.exists("/var/www/subtitle-tool/backend/.env"):
    with open("/var/www/subtitle-tool/backend/.env") as f:
        for line in f:
            if '=' in line and not line.strip().startswith('#'):
                key, val = line.strip().split('=', 1)
                os.environ[key] = val

print("Starting speaker_diarization import...")
import speaker_diarization
print(f"Module loaded. pyannote={speaker_diarization.PYANNOTE_AVAILABLE}, whisperx={speaker_diarization.WHISPERX_AVAILABLE}")

import uvicorn
print("Starting uvicorn on 0.0.0.0:19006 with memory limits...")
uvicorn.run(
    speaker_diarization.app,
    host="0.0.0.0",
    port=19006,
    log_level="info",
    limit_concurrency=2,
    timeout_keep_alive=30,
    access_log=False
)