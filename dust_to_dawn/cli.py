# SPDX-License-Identifier: LicenseRef-MITNC-1.1
# Rights-Reserved: TDM reserved under EU 2019/790 Art. 4(3), subject to LICENSE
"""命令行入口：dtd init / shape add|list|remove / target / set / build / studio / mcp。"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from . import ops
from . import workspace as W


def _ws(a) -> Path:
    return W.workspace(a.workspace)


def cmd_init(a):
    f = W.init(_ws(a), force=a.force)
    print(f"配置：{f}")


def cmd_shape_add(a):
    r = ops.add_shape(_ws(a), a.image, name=a.name, mode=a.mode, fill=a.fill, threshold=a.threshold,
                      invert=a.invert, fill_holes=a.fill_holes, thicken=a.thicken, model=a.model,
                      transition=a.transition, mood=a.mood, scale=a.scale, in_sequence=not a.no_sequence)
    print(f"已加图案 {r['name']} → {r['file']}（取形方式 {r['mode']}，占画面 {r['coverage']:.0%}）")
    for n in r["notes"]:
        print("  · " + n)


def cmd_shape_list(a):
    d = ops.list_shapes(_ws(a))
    print("自带：" + "、".join(d["builtin"]))
    print("自己加的：" + ("、".join(f"{k}（{v['fill']}）" for k, v in d["user"].items()) or "无"))
    print("播放顺序：" + " → ".join(s.get("shape", "cloud") for s in d["sequence"]))


def cmd_shape_remove(a):
    print("已删" if ops.remove_shape(_ws(a), a.name) else f"没有叫 {a.name} 的图案")


def cmd_shape_svg(a):
    from .svg import png_to_svg

    ws = _ws(a)
    sp = W.load(ws).get("shapes", {}).get(a.name)
    src = ws / sp["file"] if sp else Path(a.name)
    if not src.exists():
        raise FileNotFoundError(f"没有叫 {a.name} 的图案，也不是一个 PNG 文件")
    print(f"已导出 {png_to_svg(src, a.output)}")


def cmd_target(a):
    ws = _ws(a)
    cfg = W.load(ws)
    t = {"label": a.label or "", "time": a.time, "timezone": a.tz or ""}
    targets = cfg.get("targets", []) + [t] if a.add else [t]
    for x in ops.set_targets(ws, targets):
        print(f"{x['label'] or '（无名）'}：{x['time']} {x['timezone']}")


def cmd_set(a):
    kw = {"title": a.title, "finale": a.finale, "lang": a.lang}
    if a.after is not None:
        kw["afterTexts"] = [s for s in a.after.split(",") if s]
    if a.sound is not None:
        kw["sound"] = a.sound == "on"
    if a.palette:
        cfg = W.load(_ws(a))
        pal = cfg.get("palettes", {})
        for p in a.palette:
            k, _, v = p.partition("=")
            pal[k] = [c if c.startswith("#") else "#" + c for c in v.split(",") if c]
        kw["palettes"] = pal
    ops.set_fields(_ws(a), **kw)
    print("已保存")


def cmd_build(a):
    from .build import build

    sound = None if a.sound is None else a.sound == "on"
    out = build(_ws(a), Path(a.output) if a.output else None, sound=sound)
    print(f"已生成 {out}（{out.stat().st_size / 1e6:.1f} MB），双击就能打开")


def cmd_studio(a):
    from .studio import serve

    serve(_ws(a), port=a.port)


def cmd_mcp(a):
    from .mcp_server import run

    run(_ws(a))


def main(argv=None):
    p = argparse.ArgumentParser(prog="dtd", description="Dust to Dawn 粒子倒计时：图片取轮廓、编排图案、打包成静态页")
    p.add_argument("-w", "--workspace", help="工作区目录（默认当前目录，或环境变量 DTD_WORKSPACE）")
    sub = p.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("init", help="在工作区里建一份默认配置")
    s.add_argument("--force", action="store_true", help="已有配置也覆盖")
    s.set_defaults(fn=cmd_init)

    sh = sub.add_parser("shape", help="图案").add_subparsers(dest="sub", required=True)
    s = sh.add_parser("add", help="从图片生成图案并加进播放顺序")
    s.add_argument("image")
    s.add_argument("--name")
    s.add_argument("--mode", default="auto", choices=["auto", "clean", "photo"], help="auto 自动判断；clean 干净的图标/线稿；photo 照片先抠图")
    s.add_argument("--fill", default="silhouette", choices=["silhouette", "photo"], help="silhouette 单色实心剪影；photo 保留照片原色")
    s.add_argument("--threshold", type=int, default=48, help="干净图：和底色差多少算前景（0–255）")
    s.add_argument("--invert", action="store_true", help="干净图：前景背景反过来")
    s.add_argument("--fill-holes", action="store_true", help="把封闭轮廓里面填满（线稿常用）")
    s.add_argument("--thicken", type=int, default=0, help="线条加粗几像素")
    s.add_argument("--model", help="rembg 模型，默认 isnet-general-use")
    s.add_argument("--transition", default="bloom", choices=W.TRANSITIONS)
    s.add_argument("--mood", choices=W.MOODS)
    s.add_argument("--scale", type=float)
    s.add_argument("--no-sequence", action="store_true", help="只存图案，不加进播放顺序")
    s.set_defaults(fn=cmd_shape_add)
    s = sh.add_parser("list", help="列出图案和播放顺序")
    s.set_defaults(fn=cmd_shape_list)
    s = sh.add_parser("remove", help="删掉一个自己加的图案")
    s.add_argument("name")
    s.set_defaults(fn=cmd_shape_remove)

    s = sh.add_parser("svg", help="把图案导出成 SVG")
    s.add_argument("name", help="图案名，或一个剪影 PNG 的路径")
    s.add_argument("-o", "--output")
    s.set_defaults(fn=cmd_shape_svg)

    s = sub.add_parser("target", help="设零点（默认替换全部；--add 追加一个）")
    s.add_argument("time", help="当地时间，如 2027-01-01T00:00")
    s.add_argument("--tz", help="时区，如 Asia/Tokyo")
    s.add_argument("--label", help="显示在时钟上方的名字")
    s.add_argument("--add", action="store_true")
    s.set_defaults(fn=cmd_target)

    s = sub.add_parser("set", help="改标题、结尾文字、语言、配色、声音")
    s.add_argument("--title")
    s.add_argument("--finale", help="零点后拼出来的文字，如 2027")
    s.add_argument("--after", help="结尾文字之后依次浮出的几段字，逗号分开")
    s.add_argument("--lang")
    s.add_argument("--sound", choices=["on", "off"])
    s.add_argument("--palette", action="append", help="如 fog=#3857ff,#3d80ff；可选 fog/blue/fire/night/finale")
    s.set_defaults(fn=cmd_set)

    s = sub.add_parser("build", help="打包成一个能直接打开的 HTML")
    s.add_argument("-o", "--output")
    s.add_argument("--sound", choices=["on", "off"])
    s.set_defaults(fn=cmd_build)

    s = sub.add_parser("studio", help="在本机浏览器里上传图片、预览粒子")
    s.add_argument("--port", type=int, default=8931)
    s.set_defaults(fn=cmd_studio)

    s = sub.add_parser("mcp", help="以 MCP 服务运行（stdio），给 AI 用")
    s.set_defaults(fn=cmd_mcp)

    a = p.parse_args(argv)
    try:
        a.fn(a)
    except (FileNotFoundError, ValueError) as e:
        print(f"错误：{e}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
