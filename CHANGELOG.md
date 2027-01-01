# Changelog

格式参照 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号按 [语义化版本](https://semver.org/lang/zh-CN/)。

## [0.1.0] - 2027-01-01

第一个公开版本。

### 新增

- 粒子运行时：WebGL2 显卡版（电脑 26 万颗、手机 6.5 万颗），不支持时退回 CPU 版；12 种过渡、4 种气氛配色、最后一分钟粒子数字、零点烟花和结尾文字。
- 配置驱动：`countdown.config.json` 写任意个零点（各带时区）、图案顺序、结尾文字、配色、声音开关。
- 取轮廓：透明底、纯色底图标、白底线稿直接取；照片用 rembg 抠图（只用 CPU）；主体被画面切断的一侧粒子淡出；Python 和浏览器各一份实现。
- 导出：单个自包含 HTML（双击打开）；图案导出 SVG。
- 命令行 `dtd`：`init`、`shape add|list|remove|svg`、`target`、`set`、`build`、`studio`、`mcp`。
- 本机工作台 `dtd studio`（只绑 127.0.0.1）；`web/studio.html` 也能不起服务直接打开。
- MCP 服务（stdio），10 个工具。
- 8 个自带通用图案；配乐和音效由 `music/score.py` 用代码合成。
- 许可证：MITNC-1.1；生成的页面按输出例外以 0BSD 放开。

### 已知限制

- 网页运行时在仓库的 `web/` 里，目前只支持从源码 `pip install -e` 安装。
- 没测 Safari / iPhone；没有自动化测试。
