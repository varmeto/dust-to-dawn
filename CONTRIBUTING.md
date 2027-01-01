# 参与贡献

欢迎提 issue 和 pull request。

## 开发环境

```bash
python -m venv .venv
.venv/bin/pip install -e '.[all]'
.venv/bin/dtd -w example build     # 生成 example/dist/countdown.html，浏览器打开检查
.venv/bin/dtd -w example studio    # 工作台 http://127.0.0.1:8931/
```

本机预览页（127.0.0.1）支持 `?t=<ISO 时间>` 假装当前时间、`?jump=final` 跳到零点前一分钟。

## 约定

- 自己写的源文件（`dust_to_dawn/*.py`、`web/js/*.js`、`web/css/*.css`、`web/*.html`）开头保留两行许可证标识：
  ```
  SPDX-License-Identifier: LicenseRef-MITNC-1.1
  Rights-Reserved: TDM reserved under EU 2019/790 Art. 4(3), subject to LICENSE
  ```
  第三方文件（`web/vendor/`、字体）不加。
- 不引入 GPL / AGPL 依赖；新依赖要写进 `THIRD_PARTY.md`。
- 取轮廓规则在 `dust_to_dawn/trace.py` 和 `web/js/trace.js` 各有一份，改规则两边一起改。
- 提交前不要带进密钥、个人照片或其他私人信息；示例素材要写清来源和许可证（见 `examples/inputs/SOURCES.md`）。

## 许可证

提交贡献即表示你同意它按 [MITNC-1.1](LICENSE) 发布，并适用 [输出例外](OUTPUT-EXCEPTION.md)。
