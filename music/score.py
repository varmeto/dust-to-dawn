# SPDX-License-Identifier: LicenseRef-MITNC-1.1
# Rights-Reserved: TDM reserved under EU 2019/790 Art. 4(3), subject to LICENSE
# 倒计时页配乐：全部用代码合成，不用采样、不用网上的歌。
# 用法：python music/score.py [输出目录]（默认 music/out）；python music/score.py fx [输出目录] 只重做烟花两个文件。需要 numpy、scipy 和 ffmpeg。
# 输出：loop（安静空灵、可无缝循环）、final（最后 10 秒）、zero（零点）、chime（成形铃音 3 个）、tick（最后十秒每秒一下）、pop（远处烟花）。
# 调：D 大调五声为主（D E F# A B），66 BPM，4/4。循环 16 小节 ≈ 58.2 秒。
import numpy as np, os, json, subprocess, sys

SR = 48000
_args = [a for a in sys.argv[1:] if a != "fx"]
OUT = os.path.abspath(_args[0]) if _args else os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(2027)
BPM = 66
BEAT = 60 / BPM
BAR = 4 * BEAT

def midi_hz(m): return 440.0 * 2 ** ((m - 69) / 12)
def env_adsr(n, a, d, s, r, sr=SR):
    t = np.arange(n) / sr; dur = n / sr
    e = np.where(t < a, t / max(a, 1e-4), np.where(t < a + d, 1 - (1 - s) * (t - a) / max(d, 1e-4), s))
    rel = np.clip((dur - t) / max(r, 1e-4), 0, 1)
    return e * rel

# ── 音色 ──
def pad(freq, dur, amp=0.12):
    """暖垫：几层稍微失谐的正弦和三角，慢起慢收，像远处的合唱"""
    n = int(dur * SR); t = np.arange(n) / SR
    out = np.zeros(n)
    for det, w in [(-0.11, 0.5), (0.0, 1.0), (0.13, 0.5), (12, 0.18), (19.02, 0.06)]:
        f = freq * 2 ** (det / 12)
        ph = rng.uniform(0, 2 * np.pi)
        lfo = 1 + 0.002 * np.sin(2 * np.pi * (0.13 + rng.uniform(0, 0.1)) * t + ph)
        out += w * np.sin(2 * np.pi * f * lfo * t + ph)
    return amp * out * env_adsr(n, min(2.4, dur * 0.4), 0.5, 0.85, min(2.8, dur * 0.45))

def bell(freq, dur, amp=0.2, bright=1.0):
    """玻璃铃 / 八音盒：FM（载波:调制 = 1:3.5），起音清脆、尾巴长"""
    n = int(dur * SR); t = np.arange(n) / SR
    idx = bright * 2.2 * np.exp(-t * 3.2)
    mod = np.sin(2 * np.pi * freq * 3.5 * t) * idx
    car = np.sin(2 * np.pi * freq * t + mod)
    car += 0.25 * np.sin(2 * np.pi * freq * 2.0 * t) * np.exp(-t * 2.2)
    e = np.exp(-t * (2.0 / max(dur, 0.5) * 2.4)) * np.minimum(1, t / 0.004)
    return amp * car * e

def sub(freq, dur, amp=0.1):
    n = int(dur * SR); t = np.arange(n) / SR
    return amp * np.sin(2 * np.pi * freq * t) * env_adsr(n, 0.8, 0.3, 0.9, 1.5)

def noise_burst(dur, amp, lp=6000, hp=400, decay=6):
    from scipy.signal import butter, sosfilt
    n = int(dur * SR); t = np.arange(n) / SR
    x = rng.standard_normal(n) * np.exp(-t * decay)
    sos = butter(2, [hp, lp], btype="band", fs=SR, output="sos")
    return amp * sosfilt(sos, x)

def place(buf, x, at, gain=1.0, pan=0.0):
    i = int(at * SR)
    if i >= buf.shape[0]: return
    j = min(buf.shape[0], i + len(x)); seg = x[: j - i] * gain
    l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
    buf[i:j, 0] += seg * l * 1.41; buf[i:j, 1] += seg * r * 1.41

def reverb(st, mix=0.32, room=2.6):
    """轻混响：几条梳状 + 全通（Schroeder），左右错开，不要大厅"""
    out = np.zeros_like(st)
    for ch in range(2):
        x = st[:, ch]; y = np.zeros_like(x)
        for k, d in enumerate([1557, 1617, 1491, 1422, 1277, 1356]):
            d = int(d * (1.0 + 0.07 * ch) * room / 2.6)
            g = 0.82
            yy = x.copy()
            for i in range(d, len(x), d): pass
            # 向量化的梳状：用 lfilter
            from scipy.signal import lfilter
            a = np.zeros(d + 1); a[0] = 1; a[d] = -g
            y += lfilter([1], a, x) * (0.16)
        for d in [225, 556, 441]:
            from scipy.signal import lfilter
            g = 0.5; b = np.zeros(d + 1); b[0] = -g; b[d] = 1; a = np.zeros(d + 1); a[0] = 1; a[d] = -g
            y = lfilter(b, a, y)
        out[:, ch] = y
    return st * (1 - mix) + out * mix

def lufs(st):
    """简化的 K 加权响度（ITU-R BS.1770）"""
    from scipy.signal import lfilter
    b1, a1 = [1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585]
    b2, a2 = [1, -2, 1], [1, -1.99004745483398, 0.99007225036621]
    y = lfilter(b2, a2, lfilter(b1, a1, st, axis=0), axis=0)
    blk = int(0.4 * SR); hop = int(0.1 * SR); ms = []
    for i in range(0, len(y) - blk, hop): ms.append(np.mean(y[i:i + blk] ** 2, axis=0).sum())
    ms = np.array(ms); ms = ms[ms > 0]
    L = -0.691 + 10 * np.log10(ms)
    g1 = ms[L > -70]; Lr = -0.691 + 10 * np.log10(g1.mean()) - 10
    g2 = g1[(-0.691 + 10 * np.log10(g1)) > Lr]
    return -0.691 + 10 * np.log10(g2.mean())

def master(st, target):
    st = st - st.mean(axis=0)
    g = 10 ** ((target - lufs(st)) / 20); st = st * g
    pk = np.abs(st).max()
    if pk > 0.89: st = np.tanh(st / 0.89 * 1.2) * 0.89 / np.tanh(1.2)  # 软限幅，真峰值留余量
    return st

def save(name, st, kbps=40):
    wav = os.path.join(OUT, name + ".wav")
    import wave
    x = (np.clip(st, -1, 1) * 32767).astype(np.int16)
    with wave.open(wav, "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(x.tobytes())
    for ext, args in [("ogg", ["-c:a", "libopus", "-b:a", f"{kbps}k"]), ("m4a", ["-c:a", "aac", "-b:a", f"{int(kbps * 1.6)}k"])]:
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", wav, *args, os.path.join(OUT, f"{name}.{ext}")], check=True)
    return {"name": name, "sec": round(len(st) / SR, 3), "lufs": round(lufs(st), 1), "peak_db": round(20 * np.log10(np.abs(st).max() + 1e-9), 1)}

# ── 和声与旋律（D 大调五声：D E F# A B；和弦里允许 G、C# 作色彩音） ──
D, E, Fs, G, A, B, Cs = 62, 64, 66, 67, 69, 71, 73
PENTA = {0, 2, 4, 7, 9}  # 相对 D：D E F# A B
CHORDS = [  # 每个两小节；(低音, 和弦音)
    (38, [D, Fs, A, E + 12]),          # Dadd9
    (35, [B - 12, D, Fs, A]),          # Bm7
    (43, [G - 12, B - 12, D, Fs]),     # Gmaj7
    (45, [A - 12, Cs - 12, E, B]),     # Aadd9（C# 只在垫子里，旋律不用）
]
# 主旋律（八音盒），音符：(小节, 拍, 音高, 时值拍)；稀疏、留白多
MEL = [
    (0, 0, A + 12, 2), (0, 2.5, Fs + 12, 1.5), (1, 0, E + 12, 3),
    (2, 1, D + 12, 1), (2, 2, Fs + 12, 1), (2, 3, A + 12, 2), (3, 1, B + 12, 3),
    (4, 0, B + 12, 1.5), (4, 1.5, A + 12, 1.5), (4, 3, Fs + 12, 2), (5, 2, E + 12, 2),
    (6, 0, D + 12, 2), (6, 2, E + 12, 1), (6, 3, Fs + 12, 1), (7, 0, E + 12, 4),
    (8, 0, A + 12, 2), (8, 2.5, B + 12, 1.5), (9, 0, D + 24, 3),
    (10, 1, B + 12, 1), (10, 2, A + 12, 1), (10, 3, Fs + 12, 2), (11, 1, A + 12, 3),
    (12, 0, Fs + 12, 1.5), (12, 1.5, E + 12, 1.5), (12, 3, D + 12, 2), (13, 2, B, 2),
    (14, 0, D + 12, 2), (14, 2, E + 12, 2), (15, 0, D + 12, 4),
]

def check_scale():
    bad = [m for (_, _, m, _) in MEL if (m - 62) % 12 not in PENTA]
    return len(bad)

def build_loop():
    bars = 16; L = bars * BAR; tail = 6.0
    st = np.zeros((int((L + tail) * SR), 2))
    for b in range(0, bars, 2):
        bass, ch = CHORDS[(b // 2) % 4]
        t0 = b * BAR
        for k, m in enumerate(ch): place(st, pad(midi_hz(m), 2 * BAR + 1.2, 0.05), t0, pan=(k - 1.5) * 0.35)
        place(st, sub(midi_hz(bass), 2 * BAR + 0.8, 0.07), t0)
    for (bar, beat, m, dur) in MEL:
        place(st, bell(midi_hz(m), max(2.5, dur * BEAT * 2.2), 0.085), bar * BAR + beat * BEAT, pan=rng.uniform(-0.3, 0.3))
    # 星光：高音区稀疏的小铃，固定种子，听起来随机但每轮一样
    for k in range(26):
        at = rng.uniform(0, L - 0.5); m = 62 + 24 + int(rng.choice([0, 2, 4, 7, 9, 12]))
        place(st, bell(midi_hz(m), 2.2, 0.022, bright=0.6), at, pan=rng.uniform(-0.8, 0.8))
    st = reverb(st, 0.38)
    # 无缝循环：尾巴叠回开头
    n = int(L * SR); out = st[:n].copy(); out[: len(st) - n] += st[n:]
    return out

def build_final():
    """最后 10 秒：垫子一路升上去，八度上叠，底下一根越来越亮的长音；正好 10 秒，零点那一拍交给 zero"""
    L = 10.0; st = np.zeros((int(L * SR) + SR, 2)); t = np.arange(int(L * SR)) / SR
    for k, m in enumerate([D - 12, A - 12, D, Fs, A, D + 12]):
        x = pad(midi_hz(m), L + 0.6, 0.06)
        x[: len(t)] *= (0.25 + 0.75 * (t / L) ** 1.6)
        place(st, x, 0, pan=(k - 2.5) * 0.3)
    # 上行的闪光：越来越密
    at = 0.2
    while at < L - 0.2:
        m = 74 + int(rng.choice([0, 2, 4, 7, 9, 12, 14, 16]))
        place(st, bell(midi_hz(m), 1.6, 0.03 + 0.04 * at / L, bright=0.8), at, pan=rng.uniform(-0.9, 0.9))
        at += max(0.07, 0.6 * (1 - at / L) ** 1.5)
    # 呼吸：最后半秒收一下，留给零点
    n = int(L * SR); fade = np.ones(len(st)); i0 = int((L - 0.35) * SR); fade[i0:n] = np.linspace(1, 0.15, n - i0); fade[n:] = 0.15
    st *= fade[:, None]
    st = reverb(st, 0.3)
    return st[: int(L * SR)]

def build_zero():
    """零点：一记大钟（D 大三和弦跨三个八度）、远远近近的烟花爆响和噼啪声、明亮的垫子展开，约 22 秒"""
    L = 22.0; st = np.zeros((int(L * SR), 2))
    for k, m in enumerate([D - 24, D - 12, A - 12, D, Fs, A, D + 12, Fs + 12]):
        place(st, bell(midi_hz(m), 9.0, 0.11 if k < 3 else 0.07, bright=1.3), 0, pan=(k - 3.5) * 0.22)
    place(st, noise_burst(1.2, 0.35, lp=900, hp=40, decay=4), 0)  # 低沉的“轰”
    for k, m in enumerate([D - 12, A - 12, D, Fs, A, E + 12]):
        x = pad(midi_hz(m), 18, 0.055); place(st, x, 0.4, pan=(k - 2.5) * 0.35)
    st = reverb(st, 0.35, room=3.0)
    # 烟花：远处的“咻—嘭—噼啪”，单独一个声部，响度压在钟声和垫子下面
    fw = fireworks_stem(L, zero_shows(np.random.default_rng(31)))
    st = st + fw * FW_GAIN
    n = len(st); f = np.ones(n); i0 = int((L - 4) * SR); f[i0:] = np.linspace(1, 0, n - i0)
    return st * f[:, None]

def mono_to_st(x): return np.stack([x, x], axis=1)

# ── 远处的烟花 ──
# 咻（可有可无的上升哨音）→ 圆而低沉的“嘭”（能量在 60–200 赫兹，20 毫秒渐起，1.5 千赫以上滤掉）→ 城市楼宇间的回声尾巴 → 金柳落下的细碎噼啪
def _lp(x, fc, order=4):
    from scipy.signal import butter, sosfilt
    return sosfilt(butter(order, fc, btype="low", fs=SR, output="sos"), x)
def _bp(x, lo, hi, order=2):
    from scipy.signal import butter, sosfilt
    return sosfilt(butter(order, [lo, hi], btype="band", fs=SR, output="sos"), x)
def _rise(n, a):  # 半余弦渐起，a 秒
    k = max(1, int(a * SR)); e = np.ones(n); m = min(k, n); e[:m] = 0.5 - 0.5 * np.cos(np.pi * np.arange(m) / k); return e
def firework(far, whistle, rnd):
    """一朵烟花（单声道）。far：0 近 1 远；远的更闷、更小、更晚。返回 (信号, 爆点在信号里的秒数)"""
    pre = rnd.uniform(0.4, 0.8) if whistle else 0.0
    L = pre + 4.0; n = int(L * SR); x = np.zeros(n)
    if whistle:  # 咻：很轻的上升哨音，带一点气声
        m = int(pre * SR); t = np.arange(m) / SR
        f = 700 + 900 * (t / pre) ** 1.4
        ph = 2 * np.pi * np.cumsum(f) / SR
        w = np.sin(ph) * (0.6 + 0.4 * (t / pre)) * _rise(m, 0.15) * np.minimum(1, (pre - t) / 0.03)
        air = _bp(rnd.standard_normal(m), 900, 2200) * 0.25
        x[:m] += 0.035 * (1 - 0.5 * far) * (w + air)
    i0 = int(pre * SR); m = n - i0; t = np.arange(m) / SR
    att = rnd.uniform(0.018, 0.028)
    # 嘭：往下滑的低频正弦 + 低通过的噪声体
    f0 = rnd.uniform(70, 95) * (1 - 0.15 * far)
    fq = f0 * (1 + 0.6 * np.exp(-t * 18))
    thump = np.sin(2 * np.pi * np.cumsum(fq) / SR) * np.exp(-t * (5.5 + 2 * far)) * _rise(m, att)
    body = _lp(rnd.standard_normal(m), 1100 - 500 * far, 4) * np.exp(-t * (7 + 3 * far)) * _rise(m, att)
    boom = 0.55 * thump + 0.5 * body / (np.abs(body).max() + 1e-9)
    boom = _lp(boom, 1500 - 600 * far, 4)
    x[i0:] += boom * (0.32 * (1 - 0.55 * far))
    # 噼啪：很多很轻的小颗粒，1–2 秒里散开、渐弱
    nc = int(rnd.uniform(60, 110) * (1 - 0.4 * far)); spread = rnd.uniform(1.0, 2.0)
    for _ in range(nc):
        u = rnd.uniform(0, 1) ** 1.6; tt = 0.25 + u * spread
        g = 0.012 * (1 - u) ** 1.2 * (1 - 0.6 * far) * rnd.uniform(0.4, 1)
        gl = int(rnd.uniform(0.004, 0.012) * SR)
        grain = _bp(rnd.standard_normal(gl), 1500, 4500 - 1500 * far) * np.hanning(gl)
        j = i0 + int(tt * SR); k = min(n, j + gl)
        if j < n: x[j:k] += grain[: k - j] * g * 6
    return x, pre

def city_reverb(st, sec=2.4, mix=0.45, rnd=None):
    """楼宇间的回声：一段指数衰减的低通噪声当混响冲激响应，尾巴 sec 秒"""
    from scipy.signal import fftconvolve
    rnd = rnd or np.random.default_rng(7)
    n = int(sec * SR); t = np.arange(n) / SR
    out = np.zeros_like(st)
    for ch in range(2):
        ir = _lp(rnd.standard_normal(n), 1800, 2) * np.exp(-t * 6.9 / sec) * _rise(n, 0.012)
        ir[: int(0.03 * SR)] *= np.linspace(0, 1, int(0.03 * SR))  # 回声比直达声晚一点
        ir /= np.sqrt((ir ** 2).sum())
        out[:, ch] = fftconvolve(st[:, ch], ir)[: len(st)]
    return st * (1 - mix) + out * mix * 1.4

def fireworks_stem(L, shows, seed=2027):
    """shows：[(爆点秒, 远近, 左右, 有没有咻)]。返回立体声烟花声部"""
    rnd = np.random.default_rng(seed); st = np.zeros((int(L * SR), 2))
    for at, far, pan, wh in shows:
        x, pre = firework(far, wh, rnd)
        delay = 0.08 + 0.35 * far  # 远的晚一点到
        place(st, x, max(0, at + delay - pre), gain=1.0, pan=pan)
    return city_reverb(st, sec=2.0 + 1.0 * np.mean([s[1] for s in shows]) if shows else 2.4)

def zero_shows(rnd):
    shows = []; t = 0.35
    for k in range(13):
        shows.append((t, rnd.uniform(0.25, 1.0), rnd.uniform(-0.85, 0.85), rnd.uniform() < 0.4))
        t += rnd.uniform(0.9, 1.6)  # 间隔开：同一时刻最多三四朵在响
    return shows

def build_chime(variant):
    seqs = [[D + 24, A + 12], [Fs + 24, B + 12, D + 24], [A + 24, E + 24]]
    st = np.zeros((int(2.6 * SR), 2))
    for k, m in enumerate(seqs[variant]): place(st, bell(midi_hz(m), 2.2, 0.06, bright=0.7), k * 0.09, pan=(k - 1) * 0.4)
    return reverb(st, 0.35)

def build_tick():
    st = np.zeros((int(1.0 * SR), 2))
    place(st, bell(midi_hz(D + 12), 0.9, 0.12, bright=0.5), 0)
    place(st, sub(midi_hz(D - 12), 0.35, 0.09) * np.exp(-np.arange(int(0.35 * SR)) / SR * 9), 0)
    return reverb(st, 0.25)

FW_GAIN = 1.0
def build_pop():
    """零点以后每朵烟花各放一声（页面里随机改音高、音量、左右）"""
    return fireworks_stem(4.0, [(0.0, 0.55, 0.0, False)], seed=11)

if __name__ == "__main__" and len(sys.argv) > 1 and sys.argv[1] == "fx":
    # 只重做烟花相关的两个文件（零点、单朵），其余配乐不动
    rep = {"files": []}
    rep["files"].append(save("zero", master(build_zero(), -17), 56))
    rep["files"].append(save("pop", master(build_pop(), -27), 40))
    print(json.dumps(rep, ensure_ascii=False, indent=1)); sys.exit(0)

if __name__ == "__main__":
    rep = {"音阶外的旋律音": check_scale(), "files": []}
    # 循环比普通歌低：约 −24 LUFS；高潮段 −18；音效按各自用途
    rep["files"].append(save("loop", master(build_loop(), -24), 40))
    rep["files"].append(save("final", master(build_final(), -19), 48))
    rep["files"].append(save("zero", master(build_zero(), -17), 56))
    for v in range(3): rep["files"].append(save(f"chime{v}", master(build_chime(v), -26), 40))
    rep["files"].append(save("tick", master(build_tick(), -20), 40))
    rep["files"].append(save("pop", master(build_pop(), -26), 40))
    print(json.dumps(rep, ensure_ascii=False, indent=1))
