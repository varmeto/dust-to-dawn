# Dust to Dawn（星尘到黎明）

粒子倒计时工具：上传图片 → 取轮廓（照片用 rembg 抠图）→ 几十万颗粒子在多个图案之间变形 → 倒计时 → 零点烟花和结尾文字。有命令行和 MCP 接口，导出单个 HTML。

- 名字：发行包 `dust-to-dawn`，Python 包 `dust_to_dawn`，命令 `dtd`，MCP 服务名 `dust-to-dawn`。
- 许可证：MITNC-1.1（MIT + No Capture，https://github.com/the-shop/mitnc v1.1），`LICENSE` 是官方原文，只换了版权人，**条文一个字都不能改**。NC = No Capture，不是非商用。
- 生成的网页：`OUTPUT-EXCEPTION.md`（0BSD 输出例外，已定稿；不给 MITNC 被排除方）。打包时去掉源文件的许可证头，页面开头只留一行注释。
- 自己写的源文件（`dust_to_dawn/*.py`、`web/js/*.js`、`web/css/*.css`、`web/*.html`）开头两行：`SPDX-License-Identifier: LicenseRef-MITNC-1.1` 和 `Rights-Reserved: ...`，新文件也要加。第三方文件（`web/vendor/`、字体）不加。

## 怎么跑

```bash
.venv/bin/dtd -w example shape list           # 看示例工作区的图案和顺序
.venv/bin/dtd -w example shape add 图片.jpg     # 加图案（照片自动抠图）
.venv/bin/dtd -w example build                 # 出 example/dist/countdown.html
.venv/bin/dtd -w example studio                # 工作台 http://127.0.0.1:8931/ ，Ctrl+C 停
.venv/bin/dtd -w example mcp                   # MCP 服务（stdio）
```

- 装依赖：`uv pip install -p .venv/bin/python -e '.[all]'`（或 `pip install -e '.[all]'`）。
- rembg 模型默认在 `~/.cache/dust-to-dawn/rembg/`，可用 `U2NET_HOME` 改。
- 截图测试：无头 Chrome 只有约 8 帧/秒，用 `?capture` 模式手动推进帧：`window.__cd.step(1/60)`。

## 目录

| 路径 | 是什么 |
|---|---|
| `web/` | 前端运行时。`js/field2.js` 显卡粒子（WebGL2），`js/field.js` CPU 后备，`js/shapes.js` 通用剪影和取点，`js/countdown.js` 配置驱动的编排，`studio.html` + `js/studio.js` 工作台 |
| `dust_to_dawn/` | Python：`trace.py` 取轮廓/抠图，`svg.py` 导出 SVG，`build.py` 打包，`studio.py` 本机服务，`mcp_server.py`，`cli.py`，`ops.py` 三者共用的操作 |
| `web/js/trace.js` | 浏览器版取轮廓，规则和 `dust_to_dawn/trace.py` 一致，**改规则两边都改** |
| `web/vendor/` | imagetracerjs（Unlicense），浏览器导出 SVG |
| `music/` | 配乐乐谱源码 `score.py`，生成 `web/audio/` 的音频（见 `music/README.md`） |
| `example/` | 示例工作区：`countdown.config.json` + `shapes/` |
| `examples/inputs/` | 示例输入图（来源见 SOURCES.md） |
| `docs/选型和决定.md` | 选型和理由 |
| `CHANGELOG.md`、`CONTRIBUTING.md` | 版本记录、贡献说明 |
| `_work/` | 本地临时文件，不进 git |

工作区 = 任何一个放着 `countdown.config.json` 和 `shapes/` 的目录，用 `-w` 或环境变量 `DTD_WORKSPACE` 指定。

## 定过的决定

- 抠图用 rembg 当 Python 库，只用 CPU；不用 rembg-mcp、不用浏览器端 AGPL 抠图库。
- 取轮廓是栅格处理（Python 用 SciPy，浏览器用 `web/js/trace.js`）；浏览器导出 SVG 用 imagetracerjs，命令行用自己写的 `svg.py`。
- 依赖禁止 GPL / AGPL。
- 默认示例只用通用图案。
- 打包成单个 HTML，所有资源 data URI 内嵌（双击打开时画布取点不会被跨源拦）。
- 工作台只绑 127.0.0.1，默认端口 8931。
- 界面上不写没信息量的说明文字和标语。

## 踩过的坑

- uv 给 numba 选了预发布版 0.63.0b1，和 NumPy 2.6 冲突，rembg 导入就崩；升 numba ≥0.61 正式版解决。
- mcp 2.x 里 `FastMCP` 改名 `MCPServer`（`from mcp.server.mcpserver import MCPServer`）。
- 显卡粒子的形状按 key 缓存：同一个 key 换了图片不会重算，工作台预览每次用新 key。
- 剪影 PNG 的颜色通道存“淡出系数”（不是纯白），取点时按红色通道算密度；别把剪影统一刷成白色。
