#!/usr/bin/env python3
"""Measure Kokoro CPU speed on THIS machine. Usage: python bench.py [model.onnx] [voices.bin]
Prints real-time factor (audio seconds / wall seconds) per thread count. >1.5x = live streaming OK."""
import sys, time, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault("KOKORO_MODEL", "models/kokoro-v1.0.int8.onnx")
model = sys.argv[1] if len(sys.argv) > 1 else os.environ["KOKORO_MODEL"]
voices = sys.argv[2] if len(sys.argv) > 2 else os.environ.get("KOKORO_VOICES", "models/voices-v1.0.bin")
import onnxruntime as ort
from kokoro_onnx import Kokoro
TEXT = ("The quick brown fox jumps over the lazy dog, and then, after a short rest, it wanders through "
        "the quiet forest looking for something interesting to read. Meanwhile the river kept moving.")
print(f"model={model}  cores={os.cpu_count()}")
for n in (1, 2, 3, 4):
    so = ort.SessionOptions(); so.intra_op_num_threads = n; so.inter_op_num_threads = 1
    k = Kokoro.from_session(ort.InferenceSession(model, so, providers=["CPUExecutionProvider"]), voices)
    k.create("Warm up.", voice="af_heart", lang="en-us")
    t = time.time(); a, sr = k.create(TEXT, voice="af_heart", lang="en-us"); w = time.time() - t
    print(f"threads={n}: {len(a)/sr:5.1f}s audio in {w:5.1f}s  ->  {len(a)/sr/w:4.2f}x real-time")
