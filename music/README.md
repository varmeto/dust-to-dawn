# 配乐乐谱

`score.py` 用代码写谱、合成 `web/audio/` 里的全部配乐和音效：不用采样，也不用现成的歌。

| 文件 | 用途 |
|---|---|
| `loop` | 倒计时时循环播放的配乐，16 小节，约 58 秒 |
| `final` | 最后 10 秒 |
| `zero` | 零点：钟声和烟花 |
| `chime0`–`chime2` | 图案成形时的铃音 |
| `tick` | 最后十秒每秒一下 |
| `pop` | 零点后每朵烟花的一声 |

## 重新生成

需要 Python 3.10+、NumPy、SciPy，以及命令行里的 `ffmpeg`（带 libopus）。

```bash
python music/score.py music/out        # 生成全部 8 段：WAV、OGG（Opus）、M4A（AAC）
python music/score.py fx music/out     # 只重做 zero 和 pop 两段
# 两条要按这个顺序跑：fx 模式会覆盖默认模式生成的 zero 和 pop
cp music/out/*.ogg music/out/*.m4a web/audio/
```

随机数种子是固定的，同一台机器上每次生成的 WAV 逐字节相同。

`web/audio/` 里现在的文件是这样生成的：`zero` 和 `pop` 用 `fx` 模式生成，其余 6 段用默认模式。用这两条命令重做出来的 WAV，和当初生成这些音频时的 WAV 逐字节一致。`loop` 的两个压缩文件后来又按更低的码率重新压过一次，所以文件比脚本直接输出的小；解码出来的声音和脚本生成的一样，相关系数 0.99。OGG 和 M4A 的字节会随 ffmpeg 版本有细微差别，听感没有区别。
