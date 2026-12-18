# -*- coding: utf-8 -*-
"""生成 3 个模型演示宠物包（3D GLB / 3D VRM / Live2D），用来演示并验证模型渲染管线。
模型文件与许可说明见各包 CREDITS.md。

用法：python scripts/gen_demo_packages.py
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PKG = ROOT / "packages"

HOTSPOTS = [
    {"id": "cheek_l", "shape": "rect", "x": 78, "y": 62, "w": 16, "h": 14, "action": "pinch"},
    {"id": "cheek_r", "shape": "rect", "x": 106, "y": 62, "w": 16, "h": 14, "action": "pinch"},
    {"id": "head", "shape": "ellipse", "x": 100, "y": 62, "rx": 30, "ry": 24, "action": "pat"},
    {"id": "body", "shape": "rect", "x": 55, "y": 120, "w": 90, "h": 110, "action": "drag"},
]


def make_manifest(pid, zh, en, summary, license_name, tag, persona_prompt, extra):
    manifest = {
        "schemaVersion": "1.0",
        "id": pid,
        "name": {"zh-CN": zh, "en": en},
        "version": "1.0.0",
        "author": {"name": "FolkPaw"},
        "license": license_name,
        "minAppVersion": "0.1.0",
        "region": "DEMO",
        "tags": ["模型示例", tag],
        "summary": summary,
        "persona": {
            "personality": ["模型渲染演示角色，用来验证 3D / Live2D 管线与交互。"],
            "speechStyle": "简短直接",
            "dialect": "zh-CN",
            "greetings": {"morning": ["早上好，今天也试试新模型吧。"], "night": ["夜深了，模型也要休息。"], "default": ["点我试试互动。"]},
        },
        "canvas": {"width": 200, "height": 240, "anchor": [0.5, 1.0], "dpiScale": True},
        "slots": {},
        "animations": {
            "idle": {"file": "anim/idle.json", "loop": True, "fps": 30},
            "happy": {"file": "anim/happy.json", "loop": False, "next": "idle"},
            "annoyed": {"file": "anim/annoyed.json", "loop": False, "next": "idle"},
            "skill": {"file": "anim/skill.json", "loop": False, "next": "idle"},
            "sleep": {"file": "anim/sleep.json", "loop": True, "fps": 12},
        },
        "hotspots": HOTSPOTS,
        "energy": {"max": 100, "regenPerMinute": 8, "initial": 60},
        "skills": [
            {
                "id": f"{pid}_double_click",
                "name": "打个招呼",
                "gesture": "double_click",
                "cost": 15,
                "cooldown": 6,
                "animation": "skill",
                "fx": "sparkle",
                "duration": 2.0,
                "say": ["看，我动起来了吧？", "双击成功，再来一次！"],
                "mood": {"joy": "+0.1"},
                "desc": "跳一下并撒出星光。",
            },
            {
                "id": f"{pid}_long_press",
                "name": "转个圈",
                "gesture": "long_press",
                "cost": 25,
                "cooldown": 10,
                "animation": "skill",
                "fx": "golden",
                "duration": 2.2,
                "say": ["转圈圈——", "长按触发成功。"],
                "mood": {"joy": "+0.12"},
                "desc": "原地转圈并冒出金色粒子。",
            },
            {
                "id": f"{pid}_energy_full",
                "name": "大招",
                "gesture": "energy_full",
                "cost": 100,
                "cooldown": 40,
                "animation": "skill",
                "fx": "cloud",
                "duration": 2.6,
                "say": ["能量满了，放个大招！", "这才是完整形态。"],
                "mood": {"joy": "+0.2"},
                "desc": "能量蓄满自动释放。",
            },
        ],
        "behaviors": {"file": f"rules/{pid}.rules.yaml"},
        "llm": {
            "enabled": False,
            "personaPrompt": persona_prompt,
            "storyTags": ["示例"],
            "maxTokens": 180,
            "temperature": 0.9,
            "fallbackScripts": ["story/offline-1.md"],
        },
        "permissions": ["window.foreground", "system.idle", "system.battery"],
        "privacy": {"sendsWindowTitle": False, "sendsUserText": False},
    }
    manifest.update(extra)
    return manifest


def make_rules(pid, peek_line, pinch_line):
    return f"""schema: 1
petId: {pid}

rules:
  - id: pinch_react
    on: {{ event: pinch, count: 3, within: 20s }}
    do:
      - anim: annoyed
      - fx: sparkle
      - say: "{pinch_line}"
    weight: 0.99
    priority: 3
    cooldown: 0s
  - id: work_peek
    when:
      all:
        - window.process_in: ["Code.exe", "idea64.exe", "WindowsTerminal.exe", "Cursor.exe", "chrome.exe", "msedge.exe"]
        - pet.state: idle
    do:
      - anim: happy
      - say: "{peek_line}"
    weight: 0.35
    cooldown: 30m
    chance: 0.3
    requiresPermission: window.foreground
"""


def write_common(pid, manifest, rules_text, story_text, credits_text, license_text):
    d = PKG / pid
    (d / "rules").mkdir(parents=True, exist_ok=True)
    (d / "story").mkdir(parents=True, exist_ok=True)
    (d / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (d / "rules" / f"{pid}.rules.yaml").write_text(rules_text, encoding="utf-8")
    (d / "story" / "offline-1.md").write_text(story_text, encoding="utf-8")
    (d / "CREDITS.md").write_text(credits_text, encoding="utf-8")
    (d / "LICENSE").write_text(license_text, encoding="utf-8")


# 1) 3D GLB 示例：RobotExpressive（three.js 示例模型，CC0 1.0）
glb = make_manifest(
    "demo_3d_glb",
    "3D 示例 · 小机器人",
    "3D Demo · Robot",
    "3D 渲染管线演示：GLB 模型 + 内置骨骼动画片段（待机 / 跳跃 / 出拳 / 跳舞 / 坐下）。",
    "CC0-1.0",
    "3D",
    "你是 FolkPaw 的 3D 示例小机器人，用简短活泼的口吻回应，不超过 60 字。",
    {
        "model3d": {
            "file": "model/robot.glb",
            "format": "glb",
            "animations": {
                "idle": "Idle",
                "happy": "Jump",
                "annoyed": "Punch",
                "skill": "Dance",
                "sleep": "Sitting",
            },
        }
    },
)
write_common(
    "demo_3d_glb",
    glb,
    make_rules("demo_3d_glb", "写代码呢？我在旁边给你加油。", "别捏了，机器人也会生气的！"),
    "# 小机器人的故事\n\n它从一张示例模型里醒来，第一次学会跳、转圈和挥手。\n",
    "# CREDITS\n\n- 3D 模型：`RobotExpressive.glb`，作者 Tomás Laulhé，Don McCurdy 修改，来自 three.js 示例资源，许可 CC0 1.0（公有领域）。\n- 仅用于演示 3D GLB 渲染与动画片段播放。\n",
    "CC0 1.0 Universal (Public Domain Dedication)\n",
)

# 2) 3D VRM 示例：pixiv/three-vrm 示例模型（VRM 1.0）
vrm = make_manifest(
    "demo_3d_vrm",
    "3D 示例 · VRM 人形",
    "3D Demo · VRM Avatar",
    "3D 渲染管线演示：VRM 1.0 人形模型，支持表情、视线跟随与程序化骨骼动作。",
    "VRM-License",
    "VRM",
    "你是 FolkPaw 的 VRM 示例人形，用简短友善的口吻回应，不超过 60 字。",
    {"model3d": {"file": "model/sample.vrm", "format": "vrm"}},
)
write_common(
    "demo_3d_vrm",
    vrm,
    make_rules("demo_3d_vrm", "工作辛苦啦，起来活动一下。", "再捏我就要生气了哦。"),
    "# VRM 人形的故事\n\n这是一具用于验证 VRM 人形骨骼、表情与视线跟随的示例模型。\n",
    "# CREDITS\n\n- 3D 模型：`sample.vrm`（VRM1_Constraint_Twist_Sample.vrm），来自 pixiv/three-vrm 示例资源，VRM 1.0 许可：允许再分发与修改、无需署名、允许商用。\n- 渲染：`@pixiv/three-vrm`（MIT）。\n",
    "VRM 1.0 License (Allow Redistribution / Allow Modification / Commercial Usage Permitted / Credit Notation Not Required)\n",
)

# 3) Live2D 示例：Hiyori（Live2D CubismWebSamples 官方示例模型）
l2d = make_manifest(
    "demo_live2d",
    "Live2D 示例 · Hiyori",
    "Live2D Demo · Hiyori",
    "Live2D 渲染管线演示：Cubism 4 模型，支持待机动作、点击动作、眨眼与视线跟随。",
    "Live2D-Free-Material",
    "Live2D",
    "你是 FolkPaw 的 Live2D 示例角色 Hiyori，用简短友善的口吻回应，不超过 60 字。",
    {
        "live2d": {
            "model": "live2d/Hiyori.model3.json",
            "motions": {"idle": "Idle", "happy": "TapBody", "annoyed": "TapBody", "skill": "TapBody", "sleep": "Idle"},
        }
    },
)
write_common(
    "demo_live2d",
    l2d,
    make_rules("demo_live2d", "工作辛苦啦，记得喝水休息。", "别捏了，再捏我要生气了！"),
    "# Hiyori 的故事\n\n这是 Live2D Cubism 4 官方示例模型，用于验证 Live2D 渲染、动作与物理效果。\n",
    "# CREDITS\n\n- Live2D 模型：`Hiyori`，来自 Live2D 官方 `Live2D/CubismWebSamples` 示例资源，遵循 Live2D Free Material License（个人及年收入 1000 万日元以下小规模事业者可免费使用）。\n- Live2D Cubism Core：`packages/_lib/live2dcubismcore.min.js`，版权归 Live2D Inc. 所有，遵循 Live2D Proprietary Software License；本项目仅按官方允许的方式随应用加载。\n- 渲染插件：`pixi-live2d-display`（MIT）、`pixi.js` v6（MIT）。\n",
    "Live2D Free Material License / Live2D Proprietary Software License (Cubism Core)\n",
)

print("demo packages generated")
