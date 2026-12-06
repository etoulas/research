# Notes

- 2026-12-06: Started. Goal: free, high-quality, share-sheet "read this article aloud" on iPhone; Tailscale server OK.
- Web searches (standard): self-hosted TTS roundups agree Kokoro-82M (Apache 2.0, CPU, faster than realtime) is the pragmatic pick; Chatterbox/Qwen3-TTS/Orpheus/Fish need GPU; Piper is lightest but more robotic.
- Searches found on-device iOS Kokoro apps (Sandbook, Local TTS, Ghost Reader AI, KO Reader $3.99) - share-sheet support NOT confirmed for any of them.
- Shortcuts share-sheet runs have tight memory limits -> send only the URL to server, extract server-side.
- Sandbox: HuggingFace blocked, but GitHub release assets for kokoro-onnx (int8 model 92 MB + voices 28 MB) download fine; pip works. 4 CPU cores, so I can benchmark real CPU speed.
- Decision: build `readaloud-server` = FastAPI + trafilatura + kokoro-onnx + lameenc; endpoints: /api/add, streaming /audio/<id>.mp3, podcast /feed.xml, tiny web player.
- Wrote server.py. Sandbox proxy blocks Wikipedia & most sites (403), so URL-extraction path NOT tested live here; text path tested OK (MP3 produced, feed.xml, streaming endpoint).
- Perf on sandbox (4 vCPU shared Xeon 2.3 GHz, int8 model): roughly real-time (RTF ~1.0-1.5). Slower than typical desktop/Apple-silicon numbers, so for gapless streaming the host needs >~1.5x real-time; otherwise use podcast mode (generate first, listen later) or a GPU.
- Benchmark (sandbox, int8, 4 vCPU): 362.6 s of audio generated in 373.4 s = 1.0x real-time. MP3 valid (ffprobe: 24 kHz mono 64 kbit/s), feed.xml valid. Saved 8 s sample.
- Follow-up: user hardware i5-6600K/48GB/4060Ti 16GB (GPU full with LLM, see ../llm-4060ti-16gb). Decision: stay on CPU Kokoro, cap threads (TTS_THREADS=2, Nice=10) because LLM offload shares the 4 cores; podcast mode default; no single chat+TTS model (Orpheus needs separate decoder, Omni audio out in llama.cpp unconfirmed).
- Thread scaling in sandbox (int8): 1t 0.52x, 2t 0.64x, 3t 0.76x, 4t 0.79x. Added bench.py. Server re-tested after switching to from_session with thread cap: OK.
