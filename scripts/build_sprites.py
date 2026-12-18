# -*- coding: utf-8 -*-
"""把 scripts/art_raw_real 里的写实立绘处理成桌宠精灵图，并更新各宠物包 manifest。

流程：U2Net 抠掉纯白背景 → 裁剪 → 同一角色所有姿态（idle / happy / angry）共用一个缩放比例
（保证换姿态时体型不跳变）→ 脚底对齐到 400x480（逻辑画布 200x240 的 2x）→ 写出 packages/<id>/sprites/<pose>.png
同时把 sprites 字段与按立绘位置算出的 hotspots（摸头 / 捏脸 / 拖拽）写回 manifest.json。

用法：python scripts/build_sprites.py
"""
import json
import os
import tempfile
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "scripts" / "art_raw_real"
PKG = ROOT / "packages"

# 逻辑画布与摆放参数（2x 输出）
# 半身像构图：角色占满窗口宽度，底边贴窗口下沿；顶部留出跳跃/挤压余量，避免被裁切
CANVAS_W, CANVAS_H = 400, 480
MAX_W, MAX_H = 188 * 2, 190 * 2
BASE_Y = 478  # 半身像下沿贴窗口底部（留 1px 物理像素）

POSES = ("idle", "happy", "angry")

# 半身像：头部中心在立绘高度中的位置（从顶端往下算的比例）。
# 带高帽 / 鹿角 / 长翎子的角色头部位置更低。
HEAD_FRAC = {
    "ghost_captain": 0.36,
    "yuki_onna": 0.30,
    "jiangshi": 0.38,
    "dokkaebi": 0.36,
    "pontianak": 0.30,
    "vetala": 0.30,
    "jinn": 0.38,
    "vampire": 0.32,
    "tomte": 0.44,
    "wendigo": 0.42,
    "anansi": 0.30,
    "bunyip": 0.36,
    "caishen": 0.36,
    "qitian_dasheng": 0.44,
}


MODEL = Path(os.environ.get("FOLKPAW_MATTE_MODEL", Path(tempfile.gettempdir()) / "folkpaw_models" / "u2net.onnx"))
_session = None


def get_session():
    """U2Net 抠图模型（onnxruntime）。模型缺失时返回 None，退回纯泛洪抠图。"""
    global _session
    if _session is None and MODEL.exists():
        import onnxruntime as ort

        opts = ort.SessionOptions()
        opts.log_severity_level = 3
        _session = ort.InferenceSession(str(MODEL), opts, providers=["CPUExecutionProvider"])
    return _session


def flood_background(bgr: np.ndarray) -> np.ndarray:
    """从四条边向内泛洪，返回与背景相连的近白像素布尔图。"""
    h, w = bgr.shape[:2]
    work = bgr.copy()
    mask = np.zeros((h + 2, w + 2), np.uint8)
    # 沿四条边密集取种子：背景带轻微渐变，容差必须小（否则会漏进角色的浅色皮肤/白衣）
    seeds = []
    for x in range(0, w, 80):
        seeds += [(x, 0), (x, h - 1)]
    for y in range(0, h, 80):
        seeds += [(0, y), (w - 1, y)]
    seeds += [(w - 1, h - 1)]
    tol = (12, 12, 12)
    flags = 8 | cv2.FLOODFILL_MASK_ONLY | (255 << 8)
    for seed in seeds:
        cv2.floodFill(work, mask, seed, (0, 0, 0), loDiff=tol, upDiff=tol, flags=flags)
    return mask[1:-1, 1:-1] > 0


def key_out_white(bgr: np.ndarray) -> np.ndarray:
    """纯泛洪抠图（模型不可用时的降级方案），返回 alpha。"""
    bg = flood_background(bgr)
    alpha = np.where(bg, 0, 255).astype(np.uint8)
    near_white = (bgr.min(axis=2) > 236) & ((bgr.max(axis=2).astype(np.int16) - bgr.min(axis=2)) < 14)
    dil = cv2.dilate(bg.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
    alpha[near_white & dil] = 0
    soft = cv2.GaussianBlur(alpha, (0, 0), 0.9).astype(np.float32)
    return np.clip((soft - 60) * 1.5, 0, 255).astype(np.uint8)


def compute_alpha(bgr: np.ndarray) -> np.ndarray:
    """U2Net 抠图 + 白边清理，返回 alpha。白衣、雾化身体、浅色皮肤都能保住。"""
    sess = get_session()
    if sess is None:
        return key_out_white(bgr)
    h, w = bgr.shape[:2]
    # 四周补一圈灰边：角色贴满画幅时 U2Net 容易把整张图判成背景，补边后显著稳定
    pad = int(max(h, w) * 0.12)
    padded = cv2.copyMakeBorder(bgr, pad, pad, pad, pad, cv2.BORDER_CONSTANT, value=(128, 128, 128))
    rgb = cv2.cvtColor(padded, cv2.COLOR_BGR2RGB)
    inp = cv2.resize(rgb, (320, 320), interpolation=cv2.INTER_AREA).astype(np.float32) / 255.0
    mean = np.array([0.485, 0.456, 0.406], np.float32)
    std = np.array([0.229, 0.224, 0.225], np.float32)
    inp = ((inp - mean) / std).transpose(2, 0, 1)[None]
    out = sess.run(None, {sess.get_inputs()[0].name: inp})[0]
    m = out[0, 0] if out.ndim == 4 else out[0]
    m = (m - m.min()) / (m.max() - m.min() + 1e-8)
    m = cv2.resize(m, (padded.shape[1], padded.shape[0]), interpolation=cv2.INTER_LINEAR)
    m = m[pad:pad + h, pad:pad + w]
    # 边缘向内收约 1px，去掉半透明白色描边
    m = np.clip((m - 0.30) * 1.45, 0, 1)
    if float((m > 0.5).mean()) < 0.04:
        # 模型彻底失败时退回纯泛洪抠图
        return key_out_white(bgr)

    bg = flood_background(bgr)
    near_white = (bgr.min(axis=2) > 236) & ((bgr.max(axis=2).astype(np.int16) - bgr.min(axis=2)) < 14)
    # 贴着"确定是背景"的区域（matte 也很低）的近白像素：直接清零
    sure_bg = bg & (m < 0.5)
    fringe = cv2.dilate(sure_bg.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    m[near_white & fringe] = 0
    # 背景里被模型误判成前景的近白像素：也清零
    m[bg & near_white & (m < 0.97)] = 0
    return (m * 255).astype(np.uint8)


def load_cut(path: Path) -> Image.Image:
    bgr = cv2.imread(str(path), cv2.IMREAD_COLOR)
    if bgr is None:
        raise FileNotFoundError(path)
    alpha = compute_alpha(bgr)
    rgba = np.dstack([cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB), alpha])
    return Image.fromarray(rgba, "RGBA")


def bbox(img: Image.Image):
    box = img.getchannel("A").point(lambda v: 255 if v > 24 else 0).getbbox()
    return box


def main() -> None:
    ids = [p.name for p in sorted(PKG.iterdir()) if (p / "manifest.json").exists()]
    report = []
    for pid in ids:
        cuts = {}
        for pose in POSES:
            src = RAW / f"{pid}_{pose}.jpg"
            if not src.exists():
                report.append(f"[skip] {pid}: 缺少 {src.name}")
                break
            cut = load_cut(src)
            box = bbox(cut)
            if box is None:
                report.append(f"[fail] {pid}/{pose}: 抠图后为空")
                break
            cuts[pose] = (cut.crop(box), box[2] - box[0], box[3] - box[1])
        if len(cuts) != len(POSES):
            continue

        # 以 idle 的包围盒定基准缩放（所有姿态共用，避免换姿态时角色忽大忽小），
        # 再限制到画布内，保证动作姿态（张开手臂 / 跃起）不会被裁切
        _, iw, ih = cuts["idle"]
        scale = min(MAX_W / iw, MAX_H / ih)
        max_w = max(w for (_, w, _) in cuts.values())
        max_h = max(h for (_, _, h) in cuts.values())
        scale = min(scale, (CANVAS_W - 12) / max_w, (BASE_Y - 8) / max_h)
        out_dir = PKG / pid / "sprites"
        out_dir.mkdir(parents=True, exist_ok=True)
        placed = {}
        for pose, (im, w, h) in cuts.items():
            nw, nh = max(1, round(w * scale)), max(1, round(h * scale))
            im = im.resize((nw, nh), Image.LANCZOS)
            canvas = Image.new("RGBA", (CANVAS_W, CANVAS_H), (0, 0, 0, 0))
            x = (CANVAS_W - nw) // 2
            y = BASE_Y - nh
            canvas.alpha_composite(im, (x, y))
            canvas.save(out_dir / f"{pose}.png")
            placed[pose] = (x, y, nw, nh)

        # 按 idle 姿态的位置计算 hotspots（逻辑坐标）
        x, y, nw, nh = placed["idle"]
        lx, lw, lh = x / 2, nw / 2, nh / 2
        bottom = BASE_Y / 2
        head_y = y / 2 + lh * HEAD_FRAC.get(pid, 0.34)
        cx = 100
        # 半身像脸大：热区按立绘宽高比例给（逻辑像素）
        cheek_w = max(24, round(lw * 0.16))
        cheek_h = max(20, round(lh * 0.11))
        cheek_y = round(head_y + lh * 0.04)
        hotspots = [
            {"id": "cheek_l", "shape": "rect", "x": round(cx - lw * 0.22), "y": cheek_y, "w": cheek_w, "h": cheek_h, "action": "pinch"},
            {"id": "cheek_r", "shape": "rect", "x": round(cx + lw * 0.22 - cheek_w), "y": cheek_y, "w": cheek_w, "h": cheek_h, "action": "pinch"},
            {"id": "head", "shape": "ellipse", "x": cx, "y": round(head_y), "rx": max(40, round(lw * 0.34)), "ry": max(32, round(lh * 0.22)), "action": "pat"},
            {"id": "body", "shape": "rect", "x": round(lx + lw * 0.10), "y": round(bottom - lh * 0.42), "w": round(lw * 0.80), "h": round(lh * 0.42), "action": "drag"},
        ]

        mpath = PKG / pid / "manifest.json"
        manifest = json.loads(mpath.read_text(encoding="utf-8"))
        manifest["sprites"] = {pose: f"sprites/{pose}.png" for pose in POSES}
        manifest["hotspots"] = hotspots
        mpath.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

        # 同步更新 CREDITS 里的美术来源说明
        cpath = PKG / pid / "CREDITS.md"
        if cpath.exists():
            text = cpath.read_text(encoding="utf-8")
            old = "- 所有 PNG 由 `scripts/gen_all_pets.py` 程序化生成，为占位美术，不含第三方素材。"
            new = (
                "- `sprites/*.png` 为最终使用的立绘：FolkPaw 原创设计（基于公版民俗），由图像生成出图，"
                "`scripts/build_sprites.py` 负责抠图、裁剪与对齐，不含第三方素材。\n"
                "- 槽位分层 PNG（`base/`、`face/` 等）为分层模式备用占位图。"
            )
            if old in text:
                text = text.replace(old, new)
            elif "sprites/*.png" not in text:
                text = text.replace("## 美术素材\n", "## 美术素材\n" + new + "\n")
            cpath.write_text(text, encoding="utf-8")
        report.append(f"[ok] {pid}: scale={scale:.3f} idle={placed['idle'][2]}x{placed['idle'][3]} head_y={round(head_y)}")

    # 预览拼图：深色棋盘底，方便检查抠图与热点位置
    ids_ok = [line.split("]")[1].split(":")[0].strip() for line in report if line.startswith("[ok]")]
    if ids_ok:
        cols = 2
        rows = (len(ids_ok) + cols - 1) // cols
        cell_w = 200 * len(POSES)
        sheet = Image.new("RGBA", (cols * cell_w, rows * 240), (40, 42, 56, 255))
        tones = [(52, 54, 70, 255), (64, 66, 84, 255), (74, 60, 66, 255)]
        for i, pid in enumerate(ids_ok):
            for j, pose in enumerate(POSES):
                sp = PKG / pid / "sprites" / f"{pose}.png"
                if not sp.exists():
                    continue
                small = Image.open(sp).convert("RGBA").resize((200, 240), Image.LANCZOS)
                x = (i % cols) * cell_w + j * 200
                y = (i // cols) * 240
                bg = Image.new("RGBA", (200, 240), tones[j % len(tones)])
                sheet.alpha_composite(Image.alpha_composite(bg, small), (x, y))
        out = ROOT / "docs" / "sprites-preview.png"
        out.parent.mkdir(parents=True, exist_ok=True)
        sheet.save(out)
        report.append(f"preview -> {out}")

    print("\n".join(report))


if __name__ == "__main__":
    main()
