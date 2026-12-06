# Read any article aloud on iPhone: free, good voices, share-sheet driven

Researched 06.12.2026. Goal: share a web page from the iPhone share sheet and have it read aloud by a **good** voice, free, ideally local or on a server reached over Tailscale.

## Update 06.12.2026: re-evaluated for your hardware (i5-6600K, 48 GB RAM, 4060 Ti 16 GB fully used by the LLM)

**Short answer: the recommendation stays, with the voice engine on the CPU and one change in how you use it.** The GPU is out, and one model for chat plus speech is not a good idea.

**1. GPU is out.** Your LLM report ([llm-4060ti-16gb](../llm-4060ti-16gb/README.md)) budgets about 15 GiB of the 16 GB for the model and cache. Kokoro is small (one vendor guide says under 2 GB VRAM, not measured), but that is still more than you have free. Shrinking the LLM context to make room would cost you more than it gains.

**2. One model for chat and speech: not worth it today.**
- Orpheus 3B is a Llama-based model that emits audio tokens, but it needs a separate audio decoder step and is tuned for speech, not for chat. Qwen3-Omni-type models can speak, but I found no confirmed llama.cpp route for their audio output. A single llama.cpp endpoint doing both is not established by what I found.
- Even if it worked, a model that is "great at chat" and "great at speech" would not be better than your current 35B chat model plus an 82M speech model. It would be a compromise on both and would compete for the same 16 GB.
- Reading articles does not need an LLM at all. Keep them separate. (Optional later: use your LLM to summarise or clean the text before speaking it.)

**3. CPU is the right place, but it is shared.** Your LLM setup offloads part of the model to system RAM, so the i5's 4 cores are also busy during chat. Changes I made for that:
- `TTS_THREADS` (default 2) caps the cores used for speech. I measured here that more threads barely help: 1 thread 0.52x, 2 threads 0.64x, 3 threads 0.76x, 4 threads 0.79x real-time (slow shared sandbox, int8 model). Two threads gets most of the speed and leaves two cores for the LLM.
- `readaloud.service` now runs at low priority (`Nice=10`), so chat stays responsive.
- 48 GB RAM is plenty. You can use the full-precision model (`kokoro-v1.0.onnx`, 310 MB) instead of int8 if it is fast enough.

**4. Expect near-real-time speed, so use podcast mode as the default.** The i5-6600K is a 2015 Skylake chip with 4 cores and no AVX-512. Its per-core speed is probably better than this sandbox's 2.3 GHz Xeon slice, but I could not measure it. Plan for roughly 1x to 2x real-time with 2 threads, and live streaming needs more like 1.5x. In practice: share the article, get a notification-free queue, and listen to it a few minutes later via the podcast feed. A 10-minute article would take roughly 5 to 10 minutes to render.

**Run `python bench.py` on your machine first** (it tests 1 to 4 threads). Then decide:
- 1.5x or more at 2 threads: use the web player for live listening as well.
- 0.7x to 1.5x: podcast mode only. Fine.
- Below 0.7x: switch the engine to Piper. Other sources report Piper at roughly 3x faster than Kokoro on the same CPU (one Mac benchmark: 32x vs 10x), at lower naturalness. I have not built the Piper backend; say so if you want it.

**Fallback that costs no CPU at all:** an on-device Kokoro app on the iPhone (Sandbook, Local TTS). The iPhone does the work and your server is not involved. The catch is the share extension, which I could not confirm.

---

## Recommendation

**Build a small self-hosted "Read Aloud" server, using Kokoro-82M for the voice, and trigger it from an iOS Shortcut in the share sheet.** The code is in this folder and was tested.

- Free, runs on a CPU, no GPU needed, Apache-2.0 model.
- The server fetches the page, extracts the article text, speaks it, and returns an MP3. That keeps the heavy work off the iPhone, which matters because share-sheet Shortcuts run with tight memory limits.
- You can listen in two ways: a web player that starts while the audio is still being generated, or a private podcast feed for lock-screen and background listening.
- Fallback with no server: iOS built-in Premium/Enhanced voices, or an on-device Kokoro app (see the comparison table).

## Options compared

| Option | Voice quality | Runs where | Share sheet | Cost | Verdict |
|---|---|---|---|---|---|
| **Own server: Kokoro-82M (this repo)** | High for an 82M model; best CPU-friendly option | Your server | Yes, via Shortcut | Free | **Recommended** |
| Own server: Chatterbox / Qwen3-TTS / Orpheus / Fish S2 | Higher or more expressive, voice cloning | Needs a GPU (about 4-8 GB VRAM) | Same Shortcut, different backend | Free; check licences (Fish: research licence) | Upgrade path if you have a GPU |
| Own server: Piper | Fine, but more robotic | Any CPU, very light | Same | Free | Only for very weak hardware |
| iOS Safari "Listen to Page", Speak Screen | Uses system voices; Premium voices are decent, not Kokoro-level | iPhone | Built in, not a custom share action | Free | Zero setup |
| Shortcut with the built-in "Speak Text" action | Same system voices | iPhone | Yes | Free | Pure on-device fallback. I did not test whether playback continues with the screen locked |
| On-device Kokoro apps: Sandbook, Local TTS (free), Ghost Reader AI (free with in-app purchases), KO Reader (3.99 USD) | Kokoro quality | iPhone, offline | **Share extension not confirmed** for any of them; saving a page or pasting a link is the documented route | Free to 3.99 USD | Worth trying if you do not want a server |
| Commercial apps (Speechify etc.) | Good | Cloud | Yes | Free tiers are limited | Not free in practice |

Notes on the model choice:
- Roundups agree that Kokoro is the pragmatic self-hosting default: 82M parameters, Apache 2.0, runs on plain CPU. It ranks fourth among open-weight models on one August 2026 Speech Arena summary (Elo 1060, behind Step Audio EditX, Voxtral TTS and Magpie). Voxtral is CC BY-NC, which is fine for personal use but worth knowing.
- Some guides recommend Chatterbox over Kokoro for long audiobook-style narration. I found no head-to-head long-form test, so this is unverified. If you have a GPU, try it as a second backend.
- The sources are mostly blog roundups with differing dates and some vendor content. Check the live Speech Arena leaderboard before relying on any ranking.

## Measured here

Sandbox: 4 vCPU Xeon 2.3 GHz, Kokoro int8 model, no GPU.

- 362.6 s of audio took 373.4 s to generate, **about 1.0x real-time**.
- This container is a slow, shared machine. A modern desktop CPU or Apple-silicon Mac should be clearly faster, but I did not measure that.
- **Gapless live streaming needs roughly 1.5x real-time or more.** If your server is slower, the web player will stutter. In that case use the podcast mode: submit, wait a few minutes, listen later.
- Output is 24 kHz mono MP3 at 64 kbit/s, about 29 MB per hour of audio.
- A short sample is in `sample-kokoro-af_heart.mp3`. I could not listen to it myself, so judge the voice by ear. Voices can be changed with `DEFAULT_VOICE` (try `af_heart`, `af_bella`, `bf_emma`, `am_michael`).

## What was and was not tested

Tested here: server start, text to MP3, MP3 validity, `feed.xml`, job queue, error handling.
**Not tested:** fetching real article URLs (this sandbox's proxy blocks almost every site), and anything on a real iPhone (Shortcut, Safari autoplay, podcast apps). Treat the Shortcut and podcast steps as a best-effort guide and expect small adjustments.

## Setup (about 15 minutes)

On the server (Linux or Mac, Python 3.10 or newer):

```bash
cd iphone-read-aloud-tts
./setup.sh                                   # venv, dependencies, 120 MB of model files from GitHub
TOKEN=choose-a-secret BASE_URL=https://yourbox.your-tailnet.ts.net \
  .venv/bin/uvicorn server:app --host 127.0.0.1 --port 8808
tailscale serve --bg --https=443 http://127.0.0.1:8808   # HTTPS on your tailnet only
```

Run it permanently with `readaloud.service` (systemd). Do **not** use `tailscale funnel`; that would put it on the public internet.

Quick check from any device on the tailnet: open `https://yourbox.your-tailnet.ts.net/?token=choose-a-secret`, paste an article URL, press Read.

### The share-sheet Shortcut (build once on the iPhone)

Shortcuts app, new shortcut, name it **Read Aloud**:

1. Shortcut details (i): enable **Show in Share Sheet**; accepted types: **URLs** and **Safari web pages** (Articles and Text optional).
2. Action **Get Contents of URL**
   - URL: `https://yourbox.your-tailnet.ts.net/api/add?token=choose-a-secret`
   - Method: **POST**; Request Body: **JSON**; add field `url` (Text) set to the variable **Shortcut Input**.
3. Action **Get Dictionary Value** for key `play_url` from the result.
4. Action **Open URLs** with that value. Safari opens the player and streams. iOS may block autoplay, so you may need to tap play once.

Variant for paywalled or login-only pages: instead of sending the URL, add **Get Article from Web Page** and **Get Text from Article**, and send `{"title": ..., "text": ...}`. This runs on the phone, so it is more likely to hit the share-sheet memory limit on very long pages.

### Listening in the background (podcast mode)

In your podcast app, add a show by URL: `https://yourbox.your-tailnet.ts.net/feed.xml?token=choose-a-secret` (Apple Podcasts: Library, menu, Follow a Show by URL). Finished articles appear as episodes with lock-screen controls, speed control and offline download. I did not verify how each app fetches feeds. If one cannot reach a private feed, try another app or use the web player.

## API summary

| Endpoint | Purpose |
|---|---|
| `POST /api/add` `{"url"}` or `{"text","title"}` plus optional `voice`, `speed` | Queue a job, returns `play_url` and `audio_url` |
| `GET /play/<id>` | Web player |
| `GET /audio/<id>.mp3` | Growing stream while generating, seekable file when done |
| `GET /feed.xml` | Podcast feed |
| `GET /api/items`, `DELETE /api/items/<id>` | List and remove |

Environment variables: `TTS_THREADS` (default 2), `TOKEN`, `BASE_URL`, `DEFAULT_VOICE`, `DATA_DIR`, `KOKORO_MODEL`, `KOKORO_VOICES`.

## Limits and ideas for later

- English only as written (`lang="en-us"`). Kokoro has other languages; add language detection if you read German articles.
- Same URL plus same voice is cached, so a repeat share returns instantly.
- The server restarts unfinished jobs from the beginning after a crash.
- GPU path: swap `synth()` for Chatterbox or Qwen3-TTS; the rest (queue, feed, player, Shortcut) stays the same.
- Token in the URL is acceptable inside a tailnet; it is not strong security on its own.

## Files

`server.py` server, `bench.py` CPU speed test, `setup.sh`, `requirements.txt`, `readaloud.service`, `notes.md` working notes, `sample-kokoro-af_heart.mp3` sample.

## Sources

- [Kokoro-FastAPI notes: VRAM and CPU/GPU timing (Clore.ai guide)](https://docs.clore.ai/guides/audio-and-voice/kokoro-tts)
- [Piper vs Kokoro CPU speed (tts-bench)](https://5uck1ess.github.io/tts-bench/mac-default/speed.html)
- [Orpheus 3B GGUF](https://huggingface.co/isaiahbjork/orpheus-3b-0.1-ft-Q4_K_M-GGUF)
- [Best open-source self-hosted TTS models 2026 (Pinggy)](https://pinggy.io/blog/best_open_source_self_hosted_text_to_speech_models/)
- [Open-source TTS roundup (Cekura)](https://www.cekura.ai/blogs/open-source-tts)
- [Speech Arena leaderboard (Artificial Analysis)](https://artificialanalysis.ai/text-to-speech/leaderboard/provider-voice)
- [kokoro-onnx on PyPI](https://pypi.org/project/kokoro-onnx/)
- [Sandbook, Kokoro TTS for iPhone](https://sandbook.app/kokoro-tts), [Local TTS](https://localtts.app/), [Ghost Reader AI](https://apps.apple.com/app/ghost-reader-ai/id6759826819), [KO Reader](https://apps.apple.com/us/app/ko-reader/id6761862109)
- [Apple Shortcuts: share sheet input](https://support.apple.com/guide/shortcuts/apd7644168e1/ios)
- [Apple: Listen to Page and Speak Screen overview (Gadget Hacks)](https://ios.gadgethacks.com/how-to/your-iphone-has-hidden-text-speech-tool-thatll-read-articles-books-news-and-other-text-out-loud-you-0385132/)
