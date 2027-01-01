"""Invented posters for the boards along the streets: ten upright ones (192 x 272) and five wide ones (384 x 184), drawn here. None of these events or shops exists."""
import math, random; from PIL import Image, ImageDraw, ImageFont
K = 4; DIR = "/usr/share/fonts/opentype/inter/"; UP, WIDE = (192, 272), (384, 184)
def font(n, s): return ImageFont.truetype({"b": DIR + "Inter-ExtraBold.otf", "m": DIR + "Inter-Medium.otf", "s": "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf", "i": "/usr/share/fonts/truetype/liberation/LiberationSerif-Italic.ttf"}[n], int(s * K))
class P:                                                      # a sheet of paper; lengths in pixels of the finished poster
    def __init__(s, size, bg): s.w, s.h = size; s.im = Image.new("RGB", (size[0] * K, size[1] * K), bg); s.d = ImageDraw.Draw(s.im)
    def text(s, x, y, t, size, c, f="b", a="mm", turn=0):
        while s.d.textlength(t, font=font(f, size)) > (s.w - 12) * K: size -= 1
        if not turn: s.d.text((x * K, y * K), t, c, font(f, size), a); return
        q = Image.new("L", s.im.size); ImageDraw.Draw(q).text((x * K, y * K), t, 255, font(f, size), a); s.im.paste(Image.new("RGB", s.im.size, c), mask=q.rotate(turn, center=(x * K, y * K), resample=Image.BICUBIC)); s.d = ImageDraw.Draw(s.im)
    def box(s, x0, y0, x1, y1, c): s.d.rectangle([x0 * K, y0 * K, x1 * K, y1 * K], c)
    def disc(s, x, y, r, c, ry=None): ry = ry or r; s.d.ellipse([(x - r) * K, (y - ry) * K, (x + r) * K, (y + ry) * K], c)
    def poly(s, p, c): s.d.polygon([(x * K, y * K) for x, y in p], c)
    def line(s, p, w, c): s.d.line([(x * K, y * K) for x, y in p], c, int(w * K), "curve")
    def fade(s, y0, y1, a, b):
        for y in range(int(y0 * K), int(y1 * K)): t = (y / K - y0) / (y1 - y0); s.d.line([(0, y), (s.w * K, y)], tuple(round(p + (q - p) * t) for p, q in zip(a, b)))
    def done(s): return s.im.resize((s.w, s.h), Image.LANCZOS)
def market():
    p = P(UP, "#f6d9a8"); p.box(0, 0, 192, 70, "#b5372b"); p.text(96, 36, "Herbstmärt", 34, "#fff4dc"); r = random.Random(3)
    for i in range(26): x, y, q = 20 + r.random() * 152, 112 + r.random() * 86, 9 + r.random() * 10; p.disc(x, y, q, ["#d9692a", "#8fa23a", "#c23b2c", "#e8a530", "#7a3f5b"][i % 5]); p.line([(x, y - q), (x + 3, y - q - 5)], 2, "#5a3b22")
    p.box(0, 216, 192, 272, "#3c5a33"); p.text(96, 234, "Gemüse · Käse · Brot", 15, "#f6e9c8", "m"); p.text(96, 254, "jeden Freitag ab 7 Uhr", 15, "#f6e9c8", "m"); return p
def film():
    p = P(UP, "#10142c"); p.fade(0, 200, (14, 18, 50), (232, 106, 72)); p.disc(140, 108, 34, "#ffe2a0"); p.poly([(0, 200), (40, 150), (74, 182), (118, 134), (192, 196), (192, 272), (0, 272)], "#0c1024"); p.line([(20, 236), (60, 224), (120, 230), (172, 218)], 3, "#e8b26a"); p.text(96, 34, "NACHTZUG", 32, "#fff3dc", "b"); p.text(96, 60, "nach Nirgendwo", 21, "#ffd9a0", "i"); p.text(96, 250, "Ab Donnerstag im Kino", 13, "#e9e4f2", "m"); return p
def boat():
    p = P(UP, "#bfe3ec"); p.fade(0, 130, (122, 190, 220), (222, 240, 240)); p.box(0, 130, 192, 272, "#2f7f96"); p.poly([(0, 130), (50, 100), (104, 122), (150, 92), (192, 118), (192, 132), (0, 132)], "#6f9a72"); p.poly([(28, 168), (164, 168), (150, 192), (44, 192)], "#fbfbf6"); p.box(54, 148, 140, 168, "#f1ece0"); p.box(60, 153, 134, 161, "#315b6e"); p.box(88, 128, 98, 148, "#c23b2c")
    for i in range(7): p.line([(8 + i * 26, 206 + i % 2 * 9), (26 + i * 26, 206 + i % 2 * 9)], 2.4, "#9ccbd6")
    p.text(96, 26, "Hinaus aufs", 24, "#174254"); p.text(96, 52, "Wasser!", 34, "#174254"); p.text(96, 246, "Rundfahrten bei jedem Wetter", 13, "#eaf6f8", "m"); return p
def jazz():
    p = P(UP, "#f2b632"); p.disc(70, 150, 58, "#1e1b2e"); p.disc(70, 150, 22, "#d9442f"); p.disc(70, 150, 4, "#f2b632")
    for q in (30, 38, 46): p.d.arc([(70 - q) * K, (150 - q) * K, (70 + q) * K, (150 + q) * K], 200, 330, "#5a5570", K)
    p.line([(166, 70), (150, 128), (108, 158)], 5, "#1e1b2e"); p.text(96, 36, "JAZZ", 62, "#1e1b2e"); p.text(96, 236, "im Hinterhof", 24, "#1e1b2e", "i"); p.text(96, 257, "Eintritt frei, Kollekte", 12, "#1e1b2e", "m"); return p
def books():
    p = P(UP, "#e9efe6"); x = 20; r = random.Random(7)
    for i in range(11): w, h = 9 + r.random() * 8, 74 + r.random() * 44; p.box(x, 196 - h, x + w, 196, ["#2d5d7b", "#c2533a", "#e0a63a", "#577a4a", "#7b3f61"][i % 5]); p.box(x + 2, 196 - h + 10, x + w - 2, 196 - h + 14, "#f3eddc"); x += w + 2
    p.box(12, 196, 180, 202, "#6b4a30"); p.text(96, 32, "Bücher", 38, "#21394a", "s"); p.text(96, 62, "für einen Franken", 20, "#21394a", "i"); p.text(96, 228, "Grosser Flohmarkt", 17, "#21394a"); p.text(96, 250, "Samstag, 9 bis 16 Uhr", 13, "#21394a", "m"); return p
def bike():
    p = P(UP, "#1f8a70"); [p.d.ellipse([(x - 30) * K, (150 - 30) * K, (x + 30) * K, (150 + 30) * K], None, "#fdf6e3", 5 * K) for x in (52, 140)]; p.line([(52, 150), (80, 104), (122, 104), (140, 150)], 5, "#fdf6e3"); p.line([(80, 104), (96, 150), (122, 104)], 5, "#fdf6e3"); p.line([(52, 150), (96, 150)], 5, "#fdf6e3"); p.line([(122, 104), (118, 88), (134, 84)], 5, "#fdf6e3"); p.line([(80, 104), (76, 92)], 5, "#fdf6e3"); p.box(66, 88, 88, 93, "#f2b632")
    p.text(96, 34, "Platte Reifen?", 24, "#fdf6e3"); p.text(96, 212, "Flicktag", 36, "#f2b632"); p.text(96, 246, "Wir zeigen, wie es geht", 14, "#fdf6e3", "m"); return p
def choir():
    p = P(UP, "#5b2a63"); r = random.Random(1)
    for i in range(5): x, y = 28 + i * 34, 116 + (i % 2) * 26; p.disc(x, y, 9, "#f4cf6a", 7); p.line([(x + 8, y), (x + 8, y - 44), (x + 20, y - 36)], 3.4, "#f4cf6a")
    p.text(96, 34, "Singen Sie", 28, "#fff"); p.text(96, 62, "unter der Dusche?", 19, "#fff", "i"); p.text(96, 196, "Chor sucht", 26, "#f4cf6a"); p.text(96, 222, "Stimmen", 30, "#f4cf6a"); p.text(96, 252, "Probe jeden Dienstag", 13, "#fff", "m"); return p
def lido():
    p = P(UP, "#31b5d6"); [p.poly([(96, 96), (96 + 200 * math.cos(a), 96 + 200 * math.sin(a)), (96 + 200 * math.cos(a + .2), 96 + 200 * math.sin(a + .2))], "#52c6e2") for a in [i * .4 for i in range(16)]]; p.disc(96, 96, 32, "#ffd84d"); p.box(0, 176, 192, 272, "#1579a8"); p.disc(96, 178, 36, "#f4f4ef", 17); p.disc(96, 176, 20, "#1579a8", 8); p.d.arc([60 * K, 161 * K, 132 * K, 195 * K], 20, 60, "#e0452f", 11 * K); p.d.arc([60 * K, 161 * K, 132 * K, 195 * K], 200, 240, "#e0452f", 11 * K)
    p.text(96, 30, "SOMMER!", 40, "#fff"); p.text(96, 222, "Ab ins Wasser", 24, "#fff"); p.text(96, 250, "Kiosk und Liegewiese offen", 13, "#dff3fa", "m"); return p
def theatre():
    p = P(UP, "#8c1c2b"); [p.poly([(x, 0), (x + 16, 0), (x + 12, 272), (x + 4, 272)], "#a5283a") for x in range(0, 192, 24)]; p.disc(76, 132, 34, "#f7efe0", 42); p.disc(122, 150, 32, "#2a1620", 40)
    for x, y, c in ((64, 120, "#2a1620"), (88, 120, "#2a1620"), (111, 140, "#f7efe0"), (133, 140, "#f7efe0")): p.disc(x, y, 6, c, 4)
    p.d.arc([58 * K, 128 * K, 94 * K, 160 * K], 15, 165, "#2a1620", 4 * K); p.d.arc([104 * K, 160 * K, 140 * K, 190 * K], 195, 345, "#f7efe0", 4 * K); p.box(0, 210, 192, 272, "#2a1620"); p.text(96, 36, "Der vergessene", 23, "#fbe9c8", "s"); p.text(96, 62, "Schirm", 34, "#fbe9c8", "s"); p.text(96, 230, "Komödie in drei Akten", 14, "#fbe9c8", "m"); p.text(96, 252, "Laientheater", 14, "#fbe9c8", "i"); return p
def coffee():
    p = P(UP, "#efe4d2"); p.poly([(48, 120), (134, 120), (122, 186), (60, 186)], "#fff"); p.d.arc([120 * K, 128 * K, 156 * K, 164 * K], 270, 95, "#fff", 7 * K); p.disc(91, 120, 43, "#fff", 9); p.disc(91, 120, 37, "#4b2c1c", 6); p.disc(91, 192, 62, "#fff", 8)
    for x in (74, 92, 110): p.line([(x, 100), (x + 5, 88), (x - 3, 76), (x + 3, 64)], 3.4, "#b59a7c")
    p.text(96, 32, "Zuerst Kaffee.", 25, "#4b2c1c"); p.text(96, 226, "Dann der Zug.", 25, "#a8442a"); p.text(96, 254, "Guten Morgen!", 15, "#4b2c1c", "i"); return p
def hills():
    p = P(WIDE, "#f5b45a"); p.fade(0, 130, (247, 160, 92), (253, 226, 168)); p.disc(296, 70, 26, "#fff3cf"); p.poly([(0, 120), (70, 70), (150, 112), (230, 58), (330, 110), (384, 84), (384, 184), (0, 184)], "#5c7f5a"); p.poly([(0, 150), (120, 118), (260, 146), (384, 120), (384, 184), (0, 184)], "#35573f"); p.text(20, 26, "Morgen wird", 30, "#5a2a1a", a="lm"); p.text(20, 56, "ein guter Tag.", 30, "#5a2a1a", a="lm"); p.text(20, 166, "Wandern beginnt vor der Haustür", 14, "#f5efdc", "m", "lm"); return p
def pizza():
    p = P(WIDE, "#c8321f"); p.disc(300, 92, 74, "#e8b661"); p.disc(300, 92, 64, "#d8492b"); r = random.Random(4)
    for i in range(24): a, d = r.random() * 6.3, r.random() ** .5 * 55; p.disc(300 + d * math.cos(a), 92 + d * math.sin(a), 6 + r.random() * 5, ["#f6e7c0", "#f6e7c0", "#4f7a35", "#8f1f16"][i % 4])
    p.text(18, 48, "Hunger?", 46, "#fff3dc", a="lm"); p.text(18, 96, "Pizza!", 46, "#ffd45a", a="lm"); p.text(18, 148, "Auch zum Mitnehmen", 17, "#fff3dc", "m", "lm"); return p
def rail():
    p = P(WIDE, "#1c3f73"); [p.line([(192 + (x - 192) * .1, 84), (x, 184)], 3, "#6f93c4") for x in (60, 120, 264, 324)]; p.text(192, 44, "Ohne Stau ans Ziel.", 32, "#fff"); p.box(120, 92, 264, 150, "#e9edf2"); p.box(132, 102, 252, 122, "#22303f"); p.box(120, 136, 264, 150, "#cf2f2a"); p.disc(140, 143, 5, "#fff4c0"); p.disc(244, 143, 5, "#fff4c0"); return p
def circus():
    p = P(WIDE, "#173a5e"); [p.poly([(36 + i * 26, 150), (62 + i * 26, 150), (114, 46)], "#d8382e" if i % 2 else "#fbf1d8") for i in range(6)]; p.line([(114, 46), (114, 24)], 3, "#fbf1d8"); p.poly([(114, 24), (140, 31), (114, 38)], "#f2b632"); p.text(284, 54, "Zirkus", 42, "#f2b632", "s"); p.text(284, 92, "Pimpinello", 28, "#fbf1d8", "i"); p.text(284, 138, "Manege frei!", 17, "#fbf1d8", "m"); return p
def garden():
    p = P(WIDE, "#dfeccf"); r = random.Random(9)
    for i in range(20): x, h = 14 + i * 19, 40 + r.random() * 52; c = ["#d94f70", "#f2a93b", "#8b5fbf", "#e9574a", "#ffffff"][i % 5]; p.line([(x, 184), (x, 184 - h)], 3, "#4d7a3a"); [p.disc(x + 7 * math.cos(a), 184 - h + 7 * math.sin(a), 5.5, c) for a in [k * 1.2566 for k in range(5)]]; p.disc(x, 184 - h, 4, "#f7d64a")
    p.text(192, 30, "Setzlinge und Kräuter", 29, "#2f5426", "s"); p.text(192, 62, "Grosse Auswahl ab April", 17, "#2f5426", "m"); return p
def strip(width=2048):
    """one picture and where each poster lies on it: [x, y, w, h]"""
    im = Image.new("RGB", (width, UP[1] + WIDE[1] + 8), "#888"); at = []
    for L, y, w in ((( market, film, boat, jazz, books, bike, choir, lido, theatre, coffee), 0, UP[0]), ((hills, pizza, rail, circus, garden), UP[1] + 4, WIDE[0])):
        for i, f in enumerate(L): q = f().done(); im.paste(q, (4 + i * (w + 8), y)); at.append([4 + i * (w + 8), y, *q.size])
    return im, at
if __name__ == "__main__": import sys; strip()[0].save(sys.argv[1])
