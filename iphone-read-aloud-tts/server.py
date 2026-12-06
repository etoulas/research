#!/usr/bin/env python3
"""readaloud-server: turn any URL/text into spoken MP3 using Kokoro (local, CPU).

POST /api/add {"url": "..."} | {"text": "...", "title": "..."} [, "voice": "af_heart", "speed": 1.0]
  -> queues a job, returns {id, play_url, audio_url}
GET  /play/<id>        web player (streams while still being generated)
GET  /audio/<id>.mp3   growing stream while generating, seekable file afterwards
GET  /feed.xml         private podcast feed of finished items
GET  /                 library + add form
"""
import asyncio, hashlib, html, json, os, queue, re, threading, time
from datetime import datetime, timezone
from email.utils import format_datetime
from pathlib import Path

import httpx, lameenc, numpy as np, trafilatura
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response, StreamingResponse
from kokoro_onnx import Kokoro

MODEL = os.environ.get("KOKORO_MODEL", "models/kokoro-v1.0.int8.onnx")
VOICES = os.environ.get("KOKORO_VOICES", "models/voices-v1.0.bin")
DATA = Path(os.environ.get("DATA_DIR", "data")); DATA.mkdir(parents=True, exist_ok=True)
VOICE = os.environ.get("DEFAULT_VOICE", "af_heart")
TOKEN = os.environ.get("TOKEN", "")          # optional shared secret (?token= or X-Token)
BASE_URL = os.environ.get("BASE_URL", "")     # e.g. https://mybox.tailnet.ts.net  (for feed links)
SR = 24000
UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1"

app = FastAPI(title="readaloud")
THREADS = int(os.environ.get("TTS_THREADS", "2"))   # keep CPU cores free for the LLM (offloaded layers need them)

def make_kokoro(model=MODEL, voices=VOICES, threads=THREADS):
    import onnxruntime as ort
    so = ort.SessionOptions(); so.intra_op_num_threads = threads; so.inter_op_num_threads = 1
    return Kokoro.from_session(ort.InferenceSession(model, so, providers=["CPUExecutionProvider"]), voices)

kokoro = make_kokoro()
jobs: "queue.Queue[str]" = queue.Queue()
lock = threading.Lock()


# ---------- storage ----------
def meta_path(i): return DATA / f"{i}.json"
def mp3_path(i): return DATA / f"{i}.mp3"
def load(i):
    try: return json.loads(meta_path(i).read_text())
    except FileNotFoundError: raise HTTPException(404, "unknown id")
def save(m): meta_path(m["id"]).write_text(json.dumps(m))
def all_items():
    items = [json.loads(p.read_text()) for p in DATA.glob("*.json")]
    return sorted(items, key=lambda m: m["created"], reverse=True)

def check(request: Request):
    if TOKEN and request.query_params.get("token") != TOKEN and request.headers.get("x-token") != TOKEN:
        raise HTTPException(401, "bad token")
def tq(): return f"?token={TOKEN}" if TOKEN else ""
def base(request: Request): return (BASE_URL or str(request.base_url)).rstrip("/")


# ---------- text prep ----------
def fetch_article(url):
    r = httpx.get(url, headers={"User-Agent": UA}, follow_redirects=True, timeout=30)
    r.raise_for_status()
    text = trafilatura.extract(r.text, include_comments=False, include_tables=False,
                               favor_recall=True, output_format="txt")
    md = trafilatura.extract_metadata(r.text)
    title = (md.title if md and md.title else url)
    site = (md.sitename or md.hostname) if md else None
    if not text: raise ValueError("no readable article text found")
    return title, site, text

def clean(text):
    text = re.sub(r"https?://\S+", " link ", text)           # don't spell out URLs
    text = re.sub(r"\[\d+\]", "", text)                       # footnote markers
    text = text.replace("&", " and ").replace(" ", " ")
    return re.sub(r"[ \t]+", " ", text)

def chunks(text, limit=350):
    """Paragraph -> sentence-grouped chunks (Kokoro sounds best on sentence-sized input)."""
    for para in [p.strip() for p in text.split("\n") if p.strip()]:
        sents = re.split(r"(?<=[.!?…])\s+(?=[\"'“(A-Z0-9])", para)
        cur = ""
        for s in sents:
            if cur and len(cur) + len(s) > limit:
                yield cur; cur = s
            else: cur = f"{cur} {s}".strip()
        if cur: yield cur
        yield ""   # paragraph break marker -> extra pause


# ---------- worker ----------
def synth(m):
    enc = lameenc.Encoder(); enc.set_bit_rate(64); enc.set_in_sample_rate(SR)
    enc.set_channels(1); enc.set_quality(2)
    samples = 0
    pause = np.zeros(int(SR * 0.45), dtype=np.int16).tobytes()
    out = open(mp3_path(m["id"]), "ab", buffering=0)
    intro = f"{m['title']}." + (f" From {m['site']}." if m.get("site") else "")
    for piece in [intro, ""] + list(chunks(clean(m["text"]))):
        if piece == "":
            pcm = pause
        else:
            audio, _ = kokoro.create(piece, voice=m["voice"], speed=m["speed"], lang="en-us")
            pcm = (np.clip(audio, -1, 1) * 32767).astype(np.int16).tobytes()
        samples += len(pcm) // 2
        out.write(enc.encode(pcm)); m["seconds"] = round(samples / SR, 1); save(m)
    out.write(enc.flush()); out.close()

def worker():
    while True:
        i = jobs.get(); m = load(i)
        try:
            m["status"] = "working"; save(m)
            if m.get("url") and not m.get("text"):
                m["title"], m["site"], m["text"] = fetch_article(m["url"])
                save(m)
            t0 = time.time(); synth(m)
            m["status"] = "done"; m["gen_seconds"] = round(time.time() - t0, 1)
        except Exception as e:
            m["status"] = "error"; m["error"] = str(e)
        m.pop("text_full", None); save(m)

threading.Thread(target=worker, daemon=True).start()
for m in all_items():                      # resume anything interrupted by a restart
    if m["status"] in ("queued", "working"):
        mp3_path(m["id"]).unlink(missing_ok=True); m["status"] = "queued"; save(m); jobs.put(m["id"])


# ---------- API ----------
@app.api_route("/api/add", methods=["GET", "POST"])
async def add(request: Request):
    check(request)
    data = dict(request.query_params)
    if request.method == "POST":
        try: data.update(await request.json())
        except Exception: data["text"] = (await request.body()).decode("utf-8", "ignore")
    url, text = (data.get("url") or "").strip(), (data.get("text") or "").strip()
    if not url and re.fullmatch(r"https?://\S+", text): url, text = text, ""   # URL pasted as text
    if not (url or text): raise HTTPException(400, "need url or text")
    i = hashlib.sha1((url or text).encode()).hexdigest()[:12] + data.get("voice", VOICE)[:3].replace("_", "")
    with lock:
        if meta_path(i).exists() and load(i)["status"] != "error":
            m = load(i)
        else:
            mp3_path(i).unlink(missing_ok=True)
            m = dict(id=i, url=url, text=text, title=data.get("title") or url or text[:60],
                     site=None, voice=data.get("voice", VOICE), speed=float(data.get("speed", 1.0)),
                     status="queued", created=time.time(), seconds=0)
            save(m); jobs.put(i)
    b = base(request)
    return {"id": i, "status": m["status"], "play_url": f"{b}/play/{i}{tq()}", "audio_url": f"{b}/audio/{i}.mp3{tq()}"}

@app.get("/api/items")
def items(request: Request):
    check(request)
    return [{k: v for k, v in m.items() if k != "text"} for m in all_items()]

@app.get("/audio/{i}.mp3")
async def audio(i: str, request: Request):
    check(request); m = load(i); p = mp3_path(i)
    if m["status"] == "done": return FileResponse(p, media_type="audio/mpeg")
    async def gen():                                  # tail the growing file
        pos = 0
        while True:
            await asyncio.sleep(0.2)
            if p.exists():
                with open(p, "rb") as f:
                    f.seek(pos); b = f.read()
                if b: pos += len(b); yield b
            st = load(i)["status"]
            if st == "error": return
            if st == "done":
                with open(p, "rb") as f: f.seek(pos); rest = f.read()
                if rest: yield rest
                return
    return StreamingResponse(gen(), media_type="audio/mpeg")

PAGE = """<!doctype html><meta name=viewport content="width=device-width,initial-scale=1">
<title>{title}</title><style>body{{font:17px -apple-system,system-ui;max-width:640px;margin:2em auto;padding:0 1em}}
audio{{width:100%}}li{{margin:.6em 0}}input,button{{font:inherit;padding:.5em}}input{{width:70%}}.s{{color:#888;font-size:14px}}</style>{body}"""

@app.get("/play/{i}", response_class=HTMLResponse)
def play(i: str, request: Request):
    check(request); m = load(i)
    t = html.escape(m["title"])
    body = f"""<h2>{t}</h2><p class=s>{html.escape(m.get('site') or '')} · {m['voice']} · {m['status']}</p>
<audio id=a controls autoplay src="/audio/{i}.mp3{tq()}"></audio>
<script>if('mediaSession' in navigator)navigator.mediaSession.metadata=new MediaMetadata({{title:{json.dumps(m['title'])},artist:'Read Aloud'}});
const a=document.getElementById('a');a.play().catch(()=>{{}});</script><p><a href="/{tq()}">← library</a></p>"""
    return PAGE.format(title=t, body=body)

@app.get("/", response_class=HTMLResponse)
def home(request: Request):
    check(request)
    li = "".join(f'<li><a href="/play/{m["id"]}{tq()}">{html.escape(m["title"][:90])}</a> '
                 f'<span class=s>{m["status"]} {int(m["seconds"]//60)}:{int(m["seconds"]%60):02d}</span></li>'
                 for m in all_items())
    body = f"""<h2>Read Aloud</h2><form onsubmit="fetch('/api/add{tq()}',{{method:'POST',body:JSON.stringify({{url:u.value}})}}).then(r=>r.json()).then(j=>location=j.play_url);return false">
<input id=u placeholder="https://…" type=url required> <button>Read</button></form><ul>{li}</ul>
<p class=s>Podcast feed: <code>/feed.xml{tq()}</code></p>"""
    return PAGE.format(title="Read Aloud", body=body)

@app.get("/feed.xml")
def feed(request: Request):
    check(request); b = base(request)
    its = "".join(f"""<item><title>{html.escape(m['title'])}</title><guid isPermaLink="false">{m['id']}</guid>
<pubDate>{format_datetime(datetime.fromtimestamp(m['created'], timezone.utc))}</pubDate>
<description>{html.escape(m.get('url') or '')}</description><itunes:duration>{int(m['seconds'])}</itunes:duration>
<enclosure url="{html.escape(b)}/audio/{m['id']}.mp3{tq()}" length="{mp3_path(m['id']).stat().st_size}" type="audio/mpeg"/></item>"""
                  for m in all_items() if m["status"] == "done")
    xml = f"""<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"><channel>
<title>Read Aloud</title><link>{b}</link><description>Articles read aloud</description><language>en</language>
<itunes:author>Read Aloud</itunes:author>{its}</channel></rss>"""
    return Response(xml, media_type="application/rss+xml")

@app.delete("/api/items/{i}")
def delete(i: str, request: Request):
    check(request); load(i)
    for p in (meta_path(i), mp3_path(i)): p.unlink(missing_ok=True)
    return {"ok": True}
