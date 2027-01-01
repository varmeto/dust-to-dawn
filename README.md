# Dust to Dawn（星尘到黎明）

[![License: MITNC-1.1](https://img.shields.io/badge/License-MITNC--1.1-red.svg)](https://github.com/the-shop/mitnc/blob/v1.1/LICENSE)

**许可证一句话：** 工具本身按 [MITNC-1.1](LICENSE) 发布，NC 是 **No Capture（不准圈占）**，不是“不准商用”，除许可证第 2 条定义的“被排除方”以外，谁都能免费用、改、商用；**普通人用它生成的倒计时网页随便用**，连同页面里的代码按 0BSD 放开（只有 MITNC 第 2 条的被排除方不在此列），见 [OUTPUT-EXCEPTION.md](OUTPUT-EXCEPTION.md)。MITNC-1.1 不是 OSI 认可的开源许可证，准确说是“源码公开”（source-available），GitHub 上显示为 Other。

用你自己的图片做粒子倒计时页：几十万颗粒子在多个图案之间流动变形，零点时炸开、放烟花、拼出结尾文字。导出的页面是一个 HTML 文件，双击就能打开，也能放到任何静态托管上。

![倒计时：照片抠图后拼成的粒子剪影](docs/screenshot.png)

![零点：粒子拼出结尾文字，四周放烟花](docs/screenshot-zero.png)

## 能做什么

- **图片变图案**：透明底 PNG、纯色底的图标、白底线稿直接取轮廓；随手拍的照片先用 [rembg](https://github.com/danielgatis/rembg) 抠出主体再取轮廓（只用 CPU）。主体被照片边缘切断的那一侧，粒子自然淡出。可导出 SVG。
- **粒子效果**：WebGL2 在显卡上算粒子（电脑 26 万颗、手机 6.5 万颗），不支持就退回 CPU 版。12 种过渡、4 种气氛配色、零点烟花、最后一分钟粒子数字。
- **配置驱动**：一个 JSON 写零点（可以多个，各带时区）、图案顺序、结尾文字、配色。
- **三种用法**：浏览器工作台、命令行、MCP 服务。

## 安装

需要 Python 3.10+。目前从源码安装（网页运行时在仓库的 `web/` 目录里，所以要用 `-e` 可编辑安装）：

```bash
git clone https://github.com/varmeto/dust-to-dawn.git
cd dust-to-dawn
python -m venv .venv
.venv/bin/pip install -e '.[all]'      # 只要干净图取轮廓、不抠照片：pip install -e .
```

照片抠图用的 rembg 模型第一次会自动下载；网络不通时手动下 `isnet-general-use.onnx` 放进 `U2NET_HOME` 指向的目录。

## 快速开始

```bash
dtd -w my-countdown init                                   # 建一个工作区（默认配置）
dtd -w my-countdown shape add examples/inputs/grace-hopper.jpg --name hopper
dtd -w my-countdown target 2027-01-01T00:00 --tz Asia/Tokyo --label 东京
dtd -w my-countdown build                                  # 双击 my-countdown/dist/countdown.html
```

## 用法

### 工作台

```bash
dtd -w my-countdown init
dtd -w my-countdown studio            # 打开 http://127.0.0.1:8931/
```

![工作台](docs/studio.png)

上传图片 → 选“自动 / 干净图 / 照片抠图”、“剪影 / 原色” → 右边实时看粒子效果 → 加进去 → 打包。

工作台也能不起服务直接打开（`web/studio.html`，或放到任何静态网站）：干净图和透明底照样取轮廓、预览、下载 PNG / SVG；照片抠图和保存到配置需要 `dtd studio`。

### 命令行

```bash
dtd -w my-countdown shape add lighthouse.jpg --transition grow
dtd -w my-countdown shape add logo.png --mode clean --fill-holes
dtd -w my-countdown target 2027-01-01T00:00 --tz Asia/Tokyo --label 东京
dtd -w my-countdown target 2027-01-01T00:00 --tz America/New_York --label 纽约 --add
dtd -w my-countdown set --finale 2027 --palette fog=#3857ff,#3d80ff,#4cb3ff
dtd -w my-countdown shape svg lighthouse    # 导出 SVG
dtd -w my-countdown build             # → my-countdown/dist/countdown.html
```

`dtd --help`、`dtd shape add --help` 看全部参数。

### MCP

```json
{
  "mcpServers": {
    "dust-to-dawn": {
      "command": "/path/to/.venv/bin/dtd",
      "args": ["-w", "/path/to/my-countdown", "mcp"]
    }
  }
}
```

工具：`get_config`、`list_shapes`、`preview_shape`、`add_shape`、`remove_shape`、`set_targets`、`set_sequence`、`set_options`、`export_svg`、`build`。

## 配置

`countdown.config.json`：

```json
{
  "title": "Countdown",
  "lang": "zh-CN",
  "targets": [
    { "label": "东京", "time": "2027-01-01T00:00:00", "timezone": "Asia/Tokyo" }
  ],
  "finale": "2027",
  "afterTexts": [],
  "shapes": { "lighthouse": { "file": "shapes/lighthouse.png", "fill": "silhouette" } },
  "sequence": [
    { "shape": "star", "transition": "bloom", "mood": "fog" },
    { "shape": "lighthouse", "transition": "grow", "mood": "blue", "scale": 0.9 },
    { "shape": "text:Hello", "transition": "wave", "mood": "fire" },
    { "shape": "cloud", "mood": "fog", "hold": 8 }
  ],
  "palettes": { "fog": ["#3857ff", "#3d80ff"] },
  "sound": true
}
```

- 自带图案：`star` `heart` `tree` `gift` `cheers` `flake` `cap` `plane`；`cloud` 是散开的星云；`text:任意文字`。
- 过渡：`bloom` `grow` `rain` `spiral` `tiles` `sweep` `burst` `wave` `roll` `flow` `strokes` `converge`。
- 气氛：`fog` `blue` `fire` `photo`（照片原色）。
- 配色可改：`fog` `blue` `fire` `night` `finale`。

本机预览时（127.0.0.1）可以加 `?t=2026-12-31T14:59:50Z` 假装当前时间，`?jump=final` 跳到第一个零点前一分钟。

## 许可证

- 工具本身（源码、Python 包、命令行、MCP 服务、工作台）：[MITNC-1.1](LICENSE)，版权人 varmeto。
- 生成的倒计时网页：按 [输出例外](OUTPUT-EXCEPTION.md) 以 0BSD 随便用，不用带任何声明；例外不给 MITNC 第 2 条的被排除方。页面里内嵌的字体仍是 OFL 1.1。
- 用 AI 工具没问题：你可以照常用 Claude、ChatGPT 或任何 AI 工具来读、改、使用这个项目。MITNC 官方项目 README（[the-shop/mitnc v1.1](https://github.com/the-shop/mitnc/blob/v1.1/README.md)）原话是 “Your AI tools still work. A non-Excluded user may paste the Work into any AI service for their own purposes.”，对应许可证条文第 2(d) 条；AI 服务只能为你这次使用临时处理，拿不到留存或训练的权利。被排除的只是符合许可证第 2 条的那类 AI 公司本身。

## 第三方

字体 Anton、Rajdhani、JetBrains Mono 是 SIL OFL 1.1，许可证在 `web/fonts/`。其他见 [THIRD_PARTY.md](THIRD_PARTY.md)。配乐和音效是用代码写谱合成的原创作品，乐谱源码在 [`music/score.py`](music/README.md)，可以从它重新生成 `web/audio/` 里的音频。

## 其他

- 版本记录：[CHANGELOG.md](CHANGELOG.md)
- 参与贡献：[CONTRIBUTING.md](CONTRIBUTING.md)
