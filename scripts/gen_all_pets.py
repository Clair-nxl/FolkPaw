"""
一键生成 14 只首发角色的宠物包（试水版）：
- 12 只全球民俗怪谈 + 财神爷 + 齐天大圣
- 占位美术：200×240 逻辑，输出 400×480 透明 PNG（按角色配色/帽子/道具/氛围区分）
- 同时写出 manifest.json / anim/*.json / rules/*.yaml / story / CREDITS / LICENSE
用法：python scripts/gen_all_pets.py
"""
import json, math, shutil
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

W, H, K, OUT = 200, 240, 4, 2
ROOT = Path(__file__).resolve().parent.parent / "packages"
WORK = ["Code.exe", "idea64.exe", "WindowsTerminal.exe", "Cursor.exe", "pycharm64.exe", "devenv.exe", "winword.exe", "EXCEL.EXE", "wps.exe", "chrome.exe", "msedge.exe"]


def font(size):
    for n in ("msyhbd.ttc", "msyh.ttc", "simhei.ttf"):
        p = Path("C:/Windows/Fonts") / n
        if p.exists():
            return ImageFont.truetype(str(p), size)
    return ImageFont.load_default()


class L:
    def __init__(self):
        self.img = Image.new("RGBA", (W * K, H * K), (0, 0, 0, 0))
        self.d = ImageDraw.Draw(self.img)

    def el(self, x0, y0, x1, y1, fill=None, outline=None, width=0):
        self.d.ellipse([x0 * K, y0 * K, x1 * K, y1 * K], fill=fill, outline=outline, width=int(width * K))

    def rr(self, x0, y0, x1, y1, r, fill=None, outline=None, width=0):
        self.d.rounded_rectangle([x0 * K, y0 * K, x1 * K, y1 * K], radius=r * K, fill=fill, outline=outline, width=int(width * K))

    def poly(self, pts, fill=None, outline=None, width=0):
        self.d.polygon([(x * K, y * K) for x, y in pts], fill=fill, outline=outline, width=int(width * K))

    def line(self, pts, fill, width):
        self.d.line([(x * K, y * K) for x, y in pts], fill=fill, width=int(width * K), joint="curve")

    def arc(self, x0, y0, x1, y1, s, e, fill, width):
        self.d.arc([x0 * K, y0 * K, x1 * K, y1 * K], start=s, end=e, fill=fill, width=int(width * K))

    def star(self, cx, cy, r, fill):
        k = r * 0.28
        self.poly([(cx, cy - r), (cx + k, cy - k), (cx + r, cy), (cx + k, cy + k), (cx, cy + r), (cx - k, cy + k), (cx - r, cy), (cx - k, cy - k)], fill=fill)

    def save(self, pid, rel):
        p = ROOT / pid / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        self.img.resize((W * OUT, H * OUT), Image.LANCZOS).save(p)


def rgba(c, g=None, b=None, a=255):
    if isinstance(c, (tuple, list)):
        return (c[0], c[1], c[2], a)
    if g is not None and b is not None:
        return (c, g, b, a)
    return (c, c, c, a)


def make_art(s):
    """按配色 + 头饰/道具/氛围生成占位图层"""
    pid, p = s["id"], s["pal"]
    out, main, trim, hair, skin, eye, aura = [rgba(c) for c in (p["out"], p["main"], p["trim"], p["hair"], p["skin"], p["eye"], p["aura"])]

    # —— body ——
    l = L()
    # 披风/后发/光环
    l.poly([(58, 130), (142, 130), (166, 226), (34, 226)], fill=main, outline=out, width=2.2)
    l.rr(34, 210, 166, 236, 12, fill=main, outline=out, width=2.2)
    l.poly([(70, 132), (100, 160), (130, 132), (130, 142), (100, 172), (70, 142)], fill=trim)
    # 头
    l.el(62, 58, 138, 132, fill=skin, outline=out, width=2.4)
    # 耳朵
    l.el(56, 90, 66, 104, fill=skin, outline=out, width=2)
    l.el(134, 90, 144, 104, fill=skin, outline=out, width=2)
    l.save(pid, "base/body.png")

    # —— face base / mouths / eyes / blush ——
    l = L(); l.arc(95, 104, 105, 112, 40, 140, rgba(p["out"], 160), 1.8); l.save(pid, "face/base.png")
    l = L(); l.line([(95, 117), (105, 117)], rgba(p["out"]), 2.2); l.save(pid, "face/mouth-neutral.png")
    l = L(); l.arc(89, 111, 111, 124, 20, 160, rgba(p["out"]), 2.6); l.save(pid, "face/mouth-smile.png")
    l = L(); l.arc(92, 120, 108, 128, 200, 340, rgba(p["out"]), 2.6); l.save(pid, "face/mouth-angry.png")
    # 睁眼：发光眼
    l = L()
    for cx in (84, 116):
        l.el(cx - 6, 93, cx + 6, 107, fill=(22, 18, 26, 255), outline=out, width=1.6)
        l.el(cx - 4, 96, cx + 4, 104, fill=eye)
        l.el(cx - 1.5, 98, cx + 1.5, 102, fill=(255, 255, 255, 230))
    l.save(pid, "face/eyeOpen-1.png")
    # 闭眼
    l = L()
    for cx in (84, 116):
        l.arc(cx - 7, 95, cx + 7, 107, 200, 340, out, 2.4)
    l.save(pid, "face/eyeOpen-0.png")
    # 腮红（同时输出 blush-0 空图层与 blush-1 供 range 参数混合，避免缺图告警）
    L().save(pid, "face/blush-0.png")
    l = L(); l.el(66, 106, 84, 117, fill=rgba(aura, 90)); l.el(116, 106, 134, 117, fill=rgba(aura, 90)); l.save(pid, "face/blush.png"); l.save(pid, "face/blush-1.png")

    # —— hair + hat ——
    l = L()
    l.el(62, 52, 138, 90, fill=hair, outline=out, width=2)
    # 刘海止于眉毛上方，保证眼睛（y≈93..107）完全露出
    l.poly([(64, 94), (68, 76), (82, 84), (100, 72), (118, 84), (132, 76), (136, 94), (126, 88), (114, 82), (100, 86), (86, 82), (74, 88)], fill=hair, outline=out, width=1.8)
    # 两侧鬓发
    l.poly([(62, 92), (72, 96), (72, 138), (66, 146), (60, 118)], fill=hair, outline=out, width=1.8)
    l.poly([(138, 92), (128, 96), (128, 138), (134, 146), (140, 118)], fill=hair, outline=out, width=1.8)
    l.save(pid, "hair/hair.png")

    l = L()
    h = s["hat"]
    if h == "captain":
        l.poly([(56, 58), (144, 58), (132, 34), (68, 34)], fill=rgba(p["hair"]), outline=out, width=2.2)
        l.el(90, 40, 110, 60, fill=rgba(220, 220, 220), outline=out, width=1.8)
        l.el(95, 47, 99, 51, fill=out); l.el(101, 47, 105, 51, fill=out)
    elif h == "ice":
        l.poly([(70, 58), (84, 20), (100, 48), (116, 20), (130, 58)], fill=rgba((205, 240, 255)), outline=out, width=2)
    elif h == "official":
        l.rr(64, 40, 136, 62, 8, fill=rgba((30, 30, 40)), outline=out, width=2.2)
        l.rr(30, 50, 72, 60, 5, fill=rgba((30, 30, 40)), outline=out, width=2)
        l.rr(128, 50, 170, 60, 5, fill=rgba((30, 30, 40)), outline=out, width=2)
        l.el(95, 50, 105, 60, fill=trim)
        # 符纸
        l.rr(88, 58, 112, 88, 2, fill=(242, 227, 160, 255), outline=(184, 154, 74, 255), width=1.4)
        l.line([(94, 64), (106, 80)], (179, 38, 30, 255), 1.8); l.line([(106, 64), (94, 80)], (179, 38, 30, 255), 1.8)
    elif h == "horns":
        l.poly([(74, 60), (58, 26), (88, 52)], fill=trim, outline=out, width=2)
        l.poly([(126, 60), (142, 26), (112, 52)], fill=trim, outline=out, width=2)
        l.rr(70, 54, 130, 66, 5, fill=rgba(p["hair"]), outline=out, width=2)
    elif h == "veil":
        l.poly([(60, 70), (140, 70), (148, 150), (128, 170), (100, 150), (72, 170), (52, 150)], fill=rgba(p["hair"]), outline=out, width=2)
        l.el(78, 96, 122, 124, fill=rgba((255, 255, 255), 18))  # 半透面纱
    elif h == "crown":
        l.el(64, 30, 136, 66, fill=rgba((210, 190, 150)), outline=out, width=2)
        for x in (76, 90, 104, 118):
            l.el(x - 4, 44, x + 4, 52, fill=eye)
    elif h == "turban":
        l.rr(62, 34, 138, 66, 16, fill=trim, outline=out, width=2.2)
        l.el(94, 42, 106, 54, fill=eye)
        l.poly([(100, 34), (100, 18), (110, 30)], fill=trim, outline=out, width=1.8)
    elif h == "collar":
        l.poly([(56, 120), (40, 44), (72, 76)], fill=rgba((30, 12, 20)), outline=out, width=2)
        l.poly([(144, 120), (160, 44), (128, 76)], fill=rgba((30, 12, 20)), outline=out, width=2)
        l.poly([(68, 60), (100, 42), (132, 60)], fill=rgba((30, 12, 20)), outline=out, width=2)
    elif h == "cap":
        l.poly([(66, 64), (100, 24), (134, 64)], fill=trim, outline=out, width=2.2)
        l.el(92, 20, 108, 36, fill=(255, 255, 255, 255), outline=out, width=1.6)
    elif h == "antlers":
        for sx in (-1, 1):
            cx = 100 + sx * 26
            l.line([(cx, 56), (cx + sx * 10, 24), (cx + sx * 26, 10)], rgba((200, 230, 250)), 4)
            l.line([(cx + sx * 8, 32), (cx - sx * 2, 14)], rgba((200, 230, 250)), 3)
    elif h == "tophat":
        l.rr(70, 22, 130, 60, 5, fill=rgba((24, 20, 30)), outline=out, width=2.2)
        l.rr(56, 56, 144, 64, 3, fill=rgba((24, 20, 30)), outline=out, width=2)
        l.rr(74, 44, 126, 52, 2, fill=trim)
        for x, y in ((66, 74), (134, 74), (74, 88), (126, 88)):
            l.el(x - 3, y - 3, x + 3, y + 3, fill=eye)
    elif h == "reeds":
        l.el(88, 18, 112, 44, fill=rgba(p["main"]), outline=out, width=2)
        l.line([(100, 20), (92, 4)], rgba(p["trim"]), 2.4); l.line([(104, 20), (112, 4)], rgba(p["trim"]), 2.4)
        l.line([(80, 44), (70, 30)], rgba(p["trim"]), 2.4); l.line([(120, 44), (130, 30)], rgba(p["trim"]), 2.4)
    elif h == "caishen":
        l.rr(64, 40, 136, 64, 8, fill=rgba((34, 34, 44)), outline=out, width=2.2)
        l.rr(34, 52, 72, 62, 5, fill=rgba((34, 34, 44)), outline=out, width=2)
        l.rr(128, 52, 166, 62, 5, fill=rgba((34, 34, 44)), outline=out, width=2)
        l.rr(64, 56, 136, 66, 5, fill=trim, outline=out, width=1.6)
        l.el(88, 38, 112, 56, fill=rgba((255, 214, 90)), outline=out, width=1.8)
        l.el(96, 42, 104, 50, fill=rgba((255, 240, 180)))
    elif h == "monkey":
        l.rr(68, 52, 132, 64, 5, fill=rgba((255, 206, 74)), outline=out, width=2)
        l.poly([(100, 50), (100, 14), (116, 34)], fill=rgba((214, 58, 46)), outline=out, width=1.8)
        l.poly([(100, 50), (100, 20), (88, 36)], fill=rgba((240, 190, 60)), outline=out, width=1.8)
    l.save(pid, "hat/hat.png")

    # —— top ——
    l = L()
    l.poly([(86, 132), (114, 132), (120, 200), (80, 200)], fill=rgba(p["main"]), outline=out, width=1.8)
    l.poly([(88, 132), (100, 150), (112, 132), (112, 140), (100, 158), (88, 140)], fill=trim)
    l.rr(76, 172, 124, 184, 4, fill=rgba(p["hair"]), outline=out, width=1.8)
    l.el(92, 170, 108, 186, fill=trim, outline=out, width=1.6)
    l.el(50, 188, 72, 212, fill=rgba(p["skin"]), outline=out, width=2)
    l.el(128, 188, 150, 212, fill=rgba(p["skin"]), outline=out, width=2)
    l.save(pid, "top/robe.png")

    # —— prop ——
    l = L()
    pr = s["prop"]
    if pr == "lantern":
        l.line([(140, 200), (156, 150)], rgba((120, 84, 48)), 3.5)
        l.rr(142, 116, 170, 156, 8, fill=rgba(p["aura"], 210), outline=out, width=2)
        l.el(150, 128, 162, 144, fill=(255, 255, 255, 235))
        l.star(156, 106, 6, rgba(p["aura"]))
    elif pr == "icicle":
        l.poly([(144, 110), (162, 190), (126, 190)], fill=rgba((200, 240, 255), 230), outline=out, width=2)
        l.line([(144, 118), (144, 180)], rgba((255, 255, 255)), 2)
    elif pr == "talisman":
        l.rr(142, 128, 166, 186, 3, fill=(242, 227, 160, 255), outline=(184, 154, 74, 255), width=2)
        l.line([(148, 140), (160, 172)], (179, 38, 30, 255), 2.4); l.line([(160, 140), (148, 172)], (179, 38, 30, 255), 2.4)
    elif pr == "club":
        l.line([(146, 212), (166, 140)], rgba((110, 74, 40)), 6)
        l.el(156, 124, 176, 144, fill=rgba((255, 206, 74)), outline=out, width=1.8)
    elif pr == "umbrella":
        l.line([(152, 214), (152, 130)], rgba((120, 84, 48)), 3.2)
        l.arc(120, 112, 184, 170, 180, 360, rgba(p["main"]), 8)
        l.line([(152, 112), (152, 142)], rgba(p["trim"]), 2)
    elif pr == "lamp":
        l.poly([(138, 176), (170, 176), (162, 196), (146, 196)], fill=rgba((220, 170, 70)), outline=out, width=2)
        l.el(146, 140, 162, 166, fill=rgba(p["aura"], 230), outline=out, width=1.6)
        l.star(154, 126, 5, rgba(p["aura"]))
    elif pr == "scroll":
        l.rr(138, 130, 172, 182, 4, fill=(238, 226, 190, 255), outline=out, width=2)
        l.line([(146, 144), (164, 144)], out, 2); l.line([(146, 156), (164, 156)], out, 2); l.line([(146, 168), (160, 168)], out, 2)
    elif pr == "axe":
        l.line([(146, 214), (164, 142)], rgba((120, 84, 48)), 4)
        l.poly([(154, 128), (184, 140), (176, 164), (150, 150)], fill=rgba((190, 196, 206)), outline=out, width=2)
    elif pr == "web":
        for a in range(0, 181, 30):
            r = math.radians(a)
            l.line([(158, 168), (158 + math.cos(r) * 30, 168 + math.sin(r) * 30)], rgba(p["trim"]), 1.6)
        l.arc(140, 150, 176, 186, 180, 360, rgba(p["trim"]), 2)
        l.el(154, 164, 162, 172, fill=out)
    elif pr == "tentacle":
        l.line([(156, 220), (170, 180), (150, 150), (172, 126)], rgba(p["aura"]), 7)
        l.el(164, 118, 180, 134, fill=rgba(p["aura"]), outline=out, width=1.6)
    elif pr == "staff":
        l.rr(152, 104, 166, 222, 5, fill=rgba((255, 206, 74)), outline=out, width=2)
        l.rr(150, 100, 168, 114, 4, fill=rgba((255, 236, 160)), outline=out, width=1.6)
        l.rr(150, 212, 168, 226, 4, fill=rgba((255, 236, 160)), outline=out, width=1.6)
    elif pr == "ingot":
        l.poly([(132, 190), (140, 208), (172, 208), (180, 190), (174, 214), (138, 214)], fill=rgba((255, 206, 74)), outline=out, width=2)
        l.el(136, 180, 176, 198, fill=rgba((255, 236, 160)), outline=out, width=2)
    l.save(pid, "prop/prop.png")

    # —— fx（默认氛围层） ——
    l = L()
    fx = s["fx"]
    if fx in ("fog", "smoke", "sand"):
        for i in range(6):
            l.el(10 + i * 30, 150 + (i % 2) * 18, 70 + i * 26, 210 + (i % 2) * 18, fill=rgba(aura, 18))
    elif fx == "moon":
        l.el(26, 26, 86, 86, fill=rgba(aura, 60)); l.el(36, 36, 76, 76, fill=rgba(aura, 120))
    elif fx == "frost":
        for x, y, r in ((34, 40, 6), (164, 56, 5), (44, 150, 4), (158, 168, 6), (100, 18, 4)):
            l.star(x, y, r, rgba(aura, 220))
    elif fx in ("fire", "ghostfire"):
        for x, y, r in ((44, 190, 8), (156, 180, 6), (60, 150, 5)):
            l.el(x - r, y - r, x + r, y + r, fill=rgba(aura, 150))
    elif fx == "web":
        for a in range(0, 91, 22):
            rad = math.radians(a)
            l.line([(0, 0), (math.cos(rad) * 70, math.sin(rad) * 70)], rgba(aura, 150), 1.2)
    elif fx == "water":
        for i in range(4):
            l.arc(10 + i * 30, 190, 80 + i * 30, 236, 180, 360, rgba(aura, 160), 3)
    elif fx == "bats":
        for x, y in ((36, 60), (158, 44), (168, 130), (30, 150)):
            l.poly([(x, y), (x - 8, y - 4), (x - 4, y + 3), (x, y), (x + 4, y + 3), (x + 8, y - 4)], fill=rgba(aura, 200))
    elif fx == "eyes":
        for x, y in ((36, 120), (164, 96), (150, 164)):
            l.el(x - 5, y - 3, x + 5, y + 3, fill=rgba(aura, 210)); l.el(x - 1.5, y - 3, x + 1.5, y + 3, fill=out)
    else:  # golden / sparkle / coins / ingots / runes / moon 等
        for x, y, r in ((34, 60, 5), (166, 84, 4), (48, 150, 4), (156, 164, 5), (100, 20, 3)):
            l.star(x, y, r, rgba(aura, 210))
    l.save(pid, "fx/aura.png")


def write_json(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=2), encoding="utf-8")


def make_anims(s):
    pid = s["id"]
    d = ROOT / pid / "anim"
    d.mkdir(parents=True, exist_ok=True)
    write_json(d / "idle.json", {"name": "idle", "duration": 3.0, "loop": True,
        "procedural": {"type": "breath", "period": 3.0, "scaleY": 0.016, "scaleX": 0.007, "y": -2},
        "tracks": [
            {"target": "hair", "pivot": [100, 96], "keys": [{"t": 0, "r": -0.02}, {"t": 1.5, "r": 0.02}, {"t": 3.0, "r": -0.02}]},
            {"target": "prop", "pivot": [152, 200], "keys": [{"t": 0, "r": 0.03}, {"t": 1.5, "r": -0.02}, {"t": 3.0, "r": 0.03}]},
            {"target": "fx", "keys": [{"t": 0, "alpha": 0.6}, {"t": 1.5, "alpha": 1.0}, {"t": 3.0, "alpha": 0.6}]},
        ]})
    write_json(d / "happy.json", {"name": "happy", "duration": 0.9, "loop": False,
        "morphs": {"mouth": "smile", "eyeOpen": 0.25, "blush": 0.8},
        "tracks": [
            {"target": "root", "keys": [{"t": 0, "y": 0, "sx": 1, "sy": 1}, {"t": 0.12, "y": 5, "sx": 1.06, "sy": 0.93}, {"t": 0.32, "y": -22, "sx": 0.95, "sy": 1.06}, {"t": 0.52, "y": 0, "sx": 1.06, "sy": 0.94}, {"t": 0.7, "y": -7, "sx": 0.98, "sy": 1.02}, {"t": 0.9, "y": 0, "sx": 1, "sy": 1}]},
            {"target": "hair", "pivot": [100, 96], "keys": [{"t": 0, "r": 0}, {"t": 0.32, "r": 0.07}, {"t": 0.52, "r": -0.05}, {"t": 0.9, "r": 0}]},
            {"target": "prop", "pivot": [152, 200], "keys": [{"t": 0, "r": 0}, {"t": 0.32, "r": -0.18}, {"t": 0.52, "r": 0.1}, {"t": 0.9, "r": 0}]},
        ]})
    write_json(d / "annoyed.json", {"name": "annoyed", "duration": 0.8, "loop": False,
        "morphs": {"mouth": "angry", "eyeOpen": 0.9, "blush": 0.9},
        "tracks": [
            {"target": "root", "keys": [{"t": 0, "x": 0, "r": 0}, {"t": 0.08, "x": -5, "r": -0.05}, {"t": 0.2, "x": 5, "r": 0.05}, {"t": 0.32, "x": -4, "r": -0.03}, {"t": 0.44, "x": 4, "r": 0.03}, {"t": 0.6, "x": -2, "r": -0.015}, {"t": 0.8, "x": 0, "r": 0}]},
            {"target": "hair", "pivot": [100, 96], "keys": [{"t": 0, "r": 0}, {"t": 0.1, "r": -0.08}, {"t": 0.24, "r": 0.08}, {"t": 0.44, "r": -0.04}, {"t": 0.8, "r": 0}]},
            {"target": "prop", "pivot": [152, 200], "keys": [{"t": 0, "r": 0}, {"t": 0.12, "r": 0.14}, {"t": 0.28, "r": -0.09}, {"t": 0.8, "r": 0}]},
        ]})
    write_json(d / "sleep.json", {"name": "sleep", "duration": 3.8, "loop": True,
        "procedural": {"type": "breath", "period": 3.8, "scaleY": 0.022, "scaleX": 0.01, "y": -3},
        "morphs": {"mouth": "neutral", "eyeOpen": 0.0, "blush": 0.35},
        "tracks": [
            {"target": "root", "keys": [{"t": 0, "y": 6, "r": 0.025}, {"t": 3.8, "y": 6, "r": 0.025}]},
            {"target": "hair", "pivot": [100, 96], "keys": [{"t": 0, "r": 0.04}, {"t": 1.9, "r": 0.02}, {"t": 3.8, "r": 0.04}]},
            {"target": "fx", "keys": [{"t": 0, "alpha": 0.3}, {"t": 1.9, "alpha": 0.6}, {"t": 3.8, "alpha": 0.3}]},
        ]})
    write_json(d / "skill.json", {"name": "skill", "duration": 0.9, "loop": False,
        "morphs": {"mouth": "smile", "eyeOpen": 0.35, "blush": 0.75},
        "tracks": [
            {"target": "root", "keys": [{"t": 0, "y": 0, "r": 0, "sx": 1, "sy": 1}, {"t": 0.14, "y": 5, "r": -0.04, "sx": 1.07, "sy": 0.93}, {"t": 0.4, "y": -22, "r": 0.08, "sx": 0.95, "sy": 1.06}, {"t": 0.62, "y": 0, "r": -0.03, "sx": 1.05, "sy": 0.95}, {"t": 0.9, "y": 0, "r": 0, "sx": 1, "sy": 1}]},
            {"target": "hair", "pivot": [100, 96], "keys": [{"t": 0, "r": 0}, {"t": 0.4, "r": -0.1}, {"t": 0.65, "r": 0.05}, {"t": 0.9, "r": 0}]},
            {"target": "prop", "pivot": [152, 200], "keys": [{"t": 0, "r": 0}, {"t": 0.3, "r": -0.4}, {"t": 0.6, "r": 0.16}, {"t": 0.9, "r": 0}]},
            {"target": "fx", "keys": [{"t": 0, "alpha": 0.5}, {"t": 0.35, "alpha": 1.0}, {"t": 0.9, "alpha": 0.5}]},
        ]})


def make_manifest(s):
    pid = s["id"]
    skills = []
    for (name, gesture, fx, dur, says, gentle, gore_fx, mood, desc) in s["skills"]:
        sk = {"id": f"{pid}_{gesture}", "name": name, "gesture": gesture, "cost": 15 if gesture == "double_click" else 25 if gesture == "long_press" else 100,
              "cooldown": 6 if gesture == "double_click" else 12 if gesture == "long_press" else 45,
              "animation": "skill", "fx": fx, "duration": dur, "say": says, "mood": mood, "desc": desc}
        if gentle: sk["gentleSay"] = gentle
        if gore_fx: sk["goreFx"] = gore_fx
        skills.append(sk)
    m = {
        "schemaVersion": "1.0", "id": pid, "name": {"zh-CN": s["zh"], "en": s["en"]}, "version": "1.0.0",
        "author": {"name": "FolkPaw", "url": "https://github.com/folkpaw/folkpaw"}, "license": "CC-BY-4.0",
        "minAppVersion": "0.1.0", "region": s["region"], "tags": s["tags"], "summary": s["summary"],
        "folklore_origin": s["origin"], "content_warning": s["warn"], "gore_level": s.get("gore", 1),
        "style_variants": {
            "folklore_dark": {"label": "暗黑原味", "saturation": 1.0, "brightness": 1.0, "goreFx": False, "desc": "保留民俗原本的怪谈气质"},
            "gothic_gore": {"label": "恐怖猎奇", "saturation": 1.25, "brightness": 0.92, "goreFx": True, "desc": "更浓烈阴冷，解锁猎奇特效"},
            "cute_counter": {"label": "反差萌", "saturation": 1.35, "brightness": 1.12, "goreFx": False, "desc": "提亮配色，弱化恐怖感"},
        },
        "persona": {"personality": s["persona"], "speechStyle": s["speech"], "dialect": "zh-CN", "greetings": {"morning": [s["greet_day"]], "night": [s["greet_night"]]}},
        "canvas": {"width": 200, "height": 240, "anchor": [0.5, 1.0], "dpiScale": True},
        "slots": {
            "body": {"layers": ["base/body.png"], "z": 10},
            "face": {"layers": ["face/base.png"], "z": 20, "morph": ["mouth", "blush", "eyeOpen"]},
            "hair": {"layers": ["hair/hair.png"], "z": 30, "optional": True},
            "hat": {"layers": ["hat/hat.png"], "z": 40, "optional": True},
            "top": {"layers": ["top/robe.png"], "z": 50},
            "prop": {"layers": ["prop/prop.png"], "z": 60, "optional": True},
            "fx": {"layers": ["fx/aura.png"], "z": 70, "blend": "screen", "optional": True},
        },
        "skin_slots": ["hat", "top", "prop", "fx"],
        "morph": {"mouth": {"type": "enum", "values": {"neutral": 0, "smile": 1, "angry": 2}},
                  "blush": {"type": "range", "min": 0, "max": 1, "default": 0.25},
                  "eyeOpen": {"type": "range", "min": 0, "max": 1, "default": 1}},
        "animations": {"idle": {"file": "anim/idle.json", "loop": True, "fps": 30}, "sleep": {"file": "anim/sleep.json", "loop": True, "fps": 12},
                       "happy": {"file": "anim/happy.json", "loop": False, "next": "idle"}, "annoyed": {"file": "anim/annoyed.json", "loop": False, "next": "idle"},
                       "skill": {"file": "anim/skill.json", "loop": False, "next": "idle"}},
        "hotspots": [
            {"id": "cheek_l", "shape": "rect", "x": 64, "y": 102, "w": 26, "h": 24, "action": "pinch"},
            {"id": "cheek_r", "shape": "rect", "x": 110, "y": 102, "w": 26, "h": 24, "action": "pinch"},
            {"id": "head", "shape": "ellipse", "x": 100, "y": 92, "rx": 44, "ry": 40, "action": "pat"},
            {"id": "body", "shape": "rect", "x": 34, "y": 130, "w": 132, "h": 106, "action": "drag"},
        ],
        "energy": {"max": 100, "regenPerMinute": s.get("regen", 6), "initial": 45},
        "skills": skills,
        "behaviors": {"file": f"rules/{pid}.rules.yaml"},
        "llm": {"enabled": False, "personaPrompt": s["llm"], "storyTags": s["tags"], "maxTokens": 180, "temperature": 0.9, "fallbackScripts": ["story/offline-1.md"]},
        "permissions": ["window.foreground", "system.idle", "system.battery"],
        "privacy": {"sendsWindowTitle": False, "sendsUserText": False},
    }
    write_json(ROOT / pid / "manifest.json", m)


def make_rules(s):
    """由角色字段拼装 rules.yaml：角色专属时段规则 + 专注规则 + 捏脸/摸头事件 + 深夜"""
    pid = s["id"]
    y = ["schema: 1", f"petId: {pid}", "", "intents:", "  rest:      { interrupt: soft }", "  celebrate: { interrupt: hard }", "  talk:      { interrupt: soft }", "", "rules:"]
    for r in s["rules"]:
        y.append(f"  - id: {r['id']}")
        if "when" in r:
            y.append("    when:")
            y.append(f"      all:")
            for atom in r["when"]:
                y.append(f"        - {atom}")
        if "on" in r:
            y.append(f"    on: {r['on']}")
        y.append("    do:")
        for act in r["do"]:
            y.append(f"      - {act}")
        for k in ("weight", "priority", "cooldown", "chance", "intent", "requiresPermission"):
            if k in r:
                y.append(f"    {k}: {r[k]}")
    (ROOT / pid / "rules").mkdir(parents=True, exist_ok=True)
    (ROOT / pid / "rules" / f"{pid}.rules.yaml").write_text("\n".join(y) + "\n", encoding="utf-8")


def make_texts(s):
    pid = s["id"]
    d = ROOT / pid
    (d / "story").mkdir(parents=True, exist_ok=True)
    (d / "story" / "offline-1.md").write_text(f"# {s['zh']}的离线怪谈\n\n{s['story']}\n\n—— 离线故事 · 一\n", encoding="utf-8")
    (d / "LICENSE").write_text(f"本宠物包（{pid}）的美术、动画与文本采用\nCreative Commons Attribution 4.0 International（CC-BY-4.0）许可。\n\n完整许可文本：https://creativecommons.org/licenses/by/4.0/legalcode\n\n你可以自由复制、分发、改编本包内容，包括商业用途，\n但必须保留署名（见 CREDITS.md）并注明是否做了修改。\n", encoding="utf-8")
    (d / "CREDITS.md").write_text(f"# CREDITS · {pid}（{s['zh']}）\n\n## 民俗出处\n- {s['origin']}（公版民俗概念，无版权限制）。\n- 本包的人物造型、配色、技能设计与文案为 FolkPaw 原创，不搬用任何游戏/动漫/商业 IP 的具体造型。\n- 内容分级：默认暗黑怪谈（gore_level=1），支持防吓模式（0）与恐怖猎奇（2）；猎奇特效可单独关闭。\n\n## 美术素材\n- 所有 PNG 由 `scripts/gen_all_pets.py` 程序化生成，为占位美术，不含第三方素材。\n- 许可：CC-BY-4.0（与 manifest.json 一致）。\n\n## 文本与规则\n- `anim/*.json`、`rules/{pid}.rules.yaml`、`story/offline-1.md` 均为 FolkPaw 原创。\n", encoding="utf-8")


from pet_data import PETS  # noqa: E402


def main():
    ids = []
    for s in PETS:
        pid = s["id"]
        ids.append(pid)
        if (ROOT / pid).exists():
            shutil.rmtree(ROOT / pid)
        (ROOT / pid).mkdir(parents=True, exist_ok=True)
        make_art(s)
        make_anims(s)
        make_manifest(s)
        make_rules(s)
        make_texts(s)
        print(f"  generated {pid} ({s['zh']})")
    write_json(ROOT / "index.json", {"pets": ids})
    print(f"共生成 {len(ids)} 个宠物包")


if __name__ == "__main__":
    main()
