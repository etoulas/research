#!/usr/bin/env bash
# One-time setup on the server (Linux or macOS). Run inside this folder.
set -euo pipefail
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
mkdir -p models && cd models
B=https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0
# int8 = 92 MB, fast on CPU. For slightly better quality use kokoro-v1.0.onnx (310 MB) and set KOKORO_MODEL.
curl -L -O $B/kokoro-v1.0.int8.onnx
curl -L -O $B/voices-v1.0.bin
echo "Done. Start with:  TOKEN=choose-a-secret .venv/bin/uvicorn server:app --host 127.0.0.1 --port 8808"
echo "Then expose on your tailnet:  tailscale serve --bg --https=443 http://127.0.0.1:8808"
