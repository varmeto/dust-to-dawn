// SPDX-License-Identifier: LicenseRef-MITNC-1.1
// Rights-Reserved: TDM reserved under EU 2019/790 Art. 4(3), subject to LICENSE
// 粒子图案：代码画的通用剪影、文字、用户图片，画到离屏画布上再按透明度采样成点。
// 每个形状函数在 W×H 的画布上画白色实心剪影。
// mulberry32 随机数是公有领域的公开写法（Tommy Ettinger）。
(function () {
	"use strict";

	function star(ctx, x, y, r) {
		ctx.beginPath();
		for (let i = 0; i < 10; i++) {
			const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.42 : r;
			ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
		}
		ctx.closePath(); ctx.fill();
	}

	const cut = (ctx, fn) => { ctx.save(); ctx.globalCompositeOperation = "destination-out"; ctx.fillStyle = "#000"; ctx.strokeStyle = "#000"; fn(); ctx.restore(); };
	const ell = (ctx, x, y, rx, ry, rot = 0) => { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); ctx.fill(); };


	// 五角星
	function bigStar(ctx, W, H) { ctx.fillStyle = "#fff"; star(ctx, W / 2, H * 0.53, H * 0.48); }

	// 心形：两段三次曲线
	function heart(ctx, W, H) {
		const u = H / 500, cx = W / 2, top = H * 0.2; ctx.fillStyle = "#fff";
		ctx.beginPath();
		ctx.moveTo(cx, top + 40 * u);
		ctx.bezierCurveTo(cx - 40 * u, top - 70 * u, cx - 250 * u, top - 20 * u, cx - 200 * u, top + 140 * u);
		ctx.bezierCurveTo(cx - 170 * u, top + 230 * u, cx - 60 * u, top + 300 * u, cx, top + 370 * u);
		ctx.bezierCurveTo(cx + 60 * u, top + 300 * u, cx + 170 * u, top + 230 * u, cx + 200 * u, top + 140 * u);
		ctx.bezierCurveTo(cx + 250 * u, top - 20 * u, cx + 40 * u, top - 70 * u, cx, top + 40 * u);
		ctx.closePath(); ctx.fill();
	}

	// 圣诞树：三层锯齿树冠、树干、顶上一颗星，树冠上挖几颗圆球
	function tree(ctx, W, H) {
		const u = H / 600, cx = W / 2, g = H * 0.97; ctx.fillStyle = "#fff";
		ctx.fillRect(cx - 22 * u, g - 70 * u, 44 * u, 70 * u);
		const tiers = [[g - 60 * u, 190, 170], [g - 190 * u, 150, 150], [g - 310 * u, 110, 140]];
		for (const [y, hw, h] of tiers) {
			ctx.beginPath(); ctx.moveTo(cx, y - h * u);
			ctx.lineTo(cx + hw * u, y); ctx.quadraticCurveTo(cx, y - 26 * u, cx - hw * u, y);
			ctx.closePath(); ctx.fill();
		}
		star(ctx, cx, g - 470 * u, 44 * u);
		cut(ctx, () => { for (const [x, y] of [[-70, 110], [60, 150], [-20, 250], [50, 300], [-40, 380], [90, 90]]) ell(ctx, cx + x * u, g - y * u, 11 * u, 11 * u); });
	}

	// 礼物盒：盒身、盒盖、十字丝带和蝴蝶结
	function gift(ctx, W, H) {
		const u = H / 520, cx = W / 2, g = H * 0.97; ctx.fillStyle = "#fff";
		ctx.fillRect(cx - 170 * u, g - 260 * u, 340 * u, 260 * u);
		ctx.fillRect(cx - 190 * u, g - 330 * u, 380 * u, 74 * u);
		cut(ctx, () => { ctx.fillRect(cx - 190 * u, g - 262 * u, 380 * u, 8 * u); ctx.fillRect(cx - 36 * u, g - 254 * u, 8 * u, 254 * u); ctx.fillRect(cx + 28 * u, g - 254 * u, 8 * u, 254 * u); });
		for (const sd of [-1, 1]) {
			ctx.beginPath(); ctx.moveTo(cx, g - 336 * u);
			ctx.bezierCurveTo(cx + sd * 40 * u, g - 470 * u, cx + sd * 190 * u, g - 440 * u, cx + sd * 120 * u, g - 360 * u);
			ctx.quadraticCurveTo(cx + sd * 60 * u, g - 330 * u, cx, g - 336 * u); ctx.closePath(); ctx.fill();
		}
		cut(ctx, () => { for (const sd of [-1, 1]) ell(ctx, cx + sd * 80 * u, g - 385 * u, 22 * u, 12 * u, sd * -0.6); });
		ell(ctx, cx, g - 340 * u, 26 * u, 20 * u);
	}

	// 两只碰杯的香槟杯，杯口冒出几颗气泡
	function cheers(ctx, W, H) {
		const u = H / 560, g = H * 0.97; ctx.fillStyle = "#fff";
		for (const sd of [-1, 1]) {
			ctx.save(); ctx.translate(W / 2 + sd * 70 * u, g); ctx.rotate(sd * 0.22);
			ctx.beginPath(); ctx.moveTo(-58 * u, -470 * u); ctx.lineTo(58 * u, -470 * u);
			ctx.bezierCurveTo(62 * u, -330 * u, 30 * u, -260 * u, 8 * u, -250 * u); ctx.lineTo(8 * u, -40 * u);
			ctx.quadraticCurveTo(70 * u, -24 * u, 80 * u, 0); ctx.lineTo(-80 * u, 0); ctx.quadraticCurveTo(-70 * u, -24 * u, -8 * u, -40 * u);
			ctx.lineTo(-8 * u, -250 * u); ctx.bezierCurveTo(-30 * u, -260 * u, -62 * u, -330 * u, -58 * u, -470 * u); ctx.closePath(); ctx.fill();
			cut(ctx, () => ctx.fillRect(-60 * u, -440 * u, 120 * u, 9 * u));
			ctx.restore();
		}
		for (const [x, y, r] of [[0, 540, 13], [-28, 500, 9], [30, 512, 8], [8, 470, 6]]) ell(ctx, W / 2 + x * u, g - y * u, r * u, r * u);
	}

	// 雪花：六根主枝，每根两对小枝
	function flake(ctx, W, H) {
		const cx = W / 2, cy = H / 2, R = H * 0.46; ctx.strokeStyle = "#fff"; ctx.fillStyle = "#fff"; ctx.lineCap = "round";
		for (let k = 0; k < 6; k++) {
			ctx.save(); ctx.translate(cx, cy); ctx.rotate((k * Math.PI) / 3);
			ctx.lineWidth = R * 0.08; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -R); ctx.stroke();
			ctx.lineWidth = R * 0.06;
			for (const [p, l] of [[0.45, 0.28], [0.72, 0.2]]) for (const sd of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, -R * p); ctx.lineTo(sd * R * l, -R * (p + l * 0.9)); ctx.stroke(); }
			ctx.restore();
		}
		ell(ctx, cx, cy, R * 0.12, R * 0.12);
	}

	// 学士帽：斜看的方形帽顶、帽身、一根流苏垂下来
	function cap(ctx, W, H) {
		const u = W / 600; ctx.fillStyle = "#fff";
		const cx = W / 2, cy = H * 0.36;
		ctx.beginPath(); ctx.moveTo(cx, cy - 92 * u); ctx.lineTo(cx + 250 * u, cy); ctx.lineTo(cx, cy + 92 * u); ctx.lineTo(cx - 250 * u, cy); ctx.closePath(); ctx.fill();
		// 帽身
		ctx.beginPath(); ctx.moveTo(cx - 140 * u, cy + 30 * u); ctx.lineTo(cx - 140 * u, cy + 140 * u); ctx.quadraticCurveTo(cx, cy + 200 * u, cx + 140 * u, cy + 140 * u); ctx.lineTo(cx + 140 * u, cy + 30 * u); ctx.closePath(); ctx.fill();
		cut(ctx, () => { ctx.lineWidth = 9 * u; ctx.beginPath(); ctx.moveTo(cx - 150 * u, cy + 52 * u); ctx.quadraticCurveTo(cx, cy + 108 * u, cx + 150 * u, cy + 52 * u); ctx.stroke(); });
		// 流苏：从帽顶中心拉到右边垂下
		ctx.lineWidth = 7 * u; ctx.strokeStyle = "#fff"; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.quadraticCurveTo(cx + 150 * u, cy + 10 * u, cx + 205 * u, cy + 24 * u); ctx.lineTo(cx + 205 * u, cy + 150 * u); ctx.stroke();
		ell(ctx, cx, cy, 13 * u, 8 * u);
		ctx.beginPath(); ctx.moveTo(cx + 192 * u, cy + 150 * u); ctx.lineTo(cx + 218 * u, cy + 150 * u); ctx.lineTo(cx + 228 * u, cy + 230 * u); ctx.lineTo(cx + 182 * u, cy + 230 * u); ctx.closePath(); ctx.fill();
	}

	// 飞机：侧面的客机斜着往上飞，后面一串尾迹
	function plane(ctx, W, H) {
		const u = W / 700; ctx.fillStyle = "#fff";
		ctx.save(); ctx.translate(W * 0.58, H * 0.42); ctx.rotate(-0.26);
		// 机身
		ctx.beginPath(); ctx.moveTo(-230 * u, -8 * u); ctx.quadraticCurveTo(-240 * u, -26 * u, -205 * u, -26 * u); ctx.lineTo(170 * u, -24 * u); ctx.quadraticCurveTo(232 * u, -22 * u, 240 * u, 4 * u); ctx.quadraticCurveTo(232 * u, 24 * u, 170 * u, 24 * u); ctx.lineTo(-180 * u, 22 * u); ctx.closePath(); ctx.fill();
		// 主翼（伸向镜头一侧）
		ctx.beginPath(); ctx.moveTo(10 * u, 10 * u); ctx.lineTo(-70 * u, 120 * u); ctx.lineTo(-30 * u, 124 * u); ctx.lineTo(70 * u, 14 * u); ctx.closePath(); ctx.fill();
		// 另一侧机翼露出一截
		ctx.beginPath(); ctx.moveTo(20 * u, -18 * u); ctx.lineTo(-30 * u, -70 * u); ctx.lineTo(-8 * u, -72 * u); ctx.lineTo(60 * u, -20 * u); ctx.closePath(); ctx.fill();
		// 尾翼
		ctx.beginPath(); ctx.moveTo(-170 * u, -20 * u); ctx.lineTo(-215 * u, -98 * u); ctx.lineTo(-188 * u, -98 * u); ctx.lineTo(-120 * u, -22 * u); ctx.closePath(); ctx.fill();
		ctx.beginPath(); ctx.moveTo(-180 * u, 6 * u); ctx.lineTo(-222 * u, 40 * u); ctx.lineTo(-200 * u, 42 * u); ctx.lineTo(-150 * u, 10 * u); ctx.closePath(); ctx.fill();
		// 发动机
		ell(ctx, 0, 48 * u, 30 * u, 12 * u);
		// 舷窗
		cut(ctx, () => { for (let x = -150; x <= 150; x += 22) ell(ctx, x * u, -6 * u, 4.5 * u, 6 * u); ctx.beginPath(); ctx.moveTo(196 * u, -12 * u); ctx.lineTo(222 * u, -6 * u); ctx.lineTo(214 * u, 2 * u); ctx.lineTo(192 * u, 0); ctx.closePath(); ctx.fill(); });
		// 尾迹：一串由大到小的点
		for (let k = 0; k < 16; k++) ell(ctx, (-260 - k * 26) * u, (0 + k * 1.5) * u, (9 - k * 0.45) * u, (5 - k * 0.22) * u);
		ctx.restore();
	}

	// 文字（年份、短句）：拉丁用自带的 Anton，数字用 Rajdhani，中文用系统粗体
	function text(str) {
		const heavy = /^\d+[bh]$/.test(str), thick = /^\d+h$/.test(str); if (heavy) str = str.slice(0, -1); // h：最后一分钟的大数字，粗体再描一圈边，笔画约是常规体的 1.8 倍
		return function (ctx, W, H) {
			ctx.fillStyle = "#fff";
			ctx.textAlign = "center"; ctx.textBaseline = "middle";
			const latin = /^[\x20-\x7e]+$/.test(str);
			const digits = /^\d{1,4}$/.test(str); // 秒数和年份：中等粗细的 Rajdhani，比例修长
			let size = H * (digits ? 1.05 : latin ? 0.92 : 0.62);
			const fam = digits ? '"Rajdhani", sans-serif' : latin ? '"Anton", Impact, sans-serif' : '"PingFang SC", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif';
			ctx.font = `${digits ? (heavy ? 700 : 500) : latin ? 400 : 900} ${size}px ${fam}`;
			const w = ctx.measureText(str).width;
			if (w > W * 0.96) { size *= (W * 0.96) / w; ctx.font = `${digits ? (heavy ? 700 : 500) : latin ? 400 : 900} ${size}px ${fam}`; }
			ctx.fillText(str, W / 2, H * 0.53);
			if (thick) { ctx.strokeStyle = "#fff"; ctx.lineJoin = "round"; ctx.lineWidth = size * 0.045; ctx.strokeText(str, W / 2, H * 0.53); }
		};
	}

	// 把剪影画进 W×H 的画布，按透明度采样 n 个点，返回 [-0.5,0.5] 归一化坐标（y 向上），附上宽高比
	// 采样：线描的剪影按“有没有”取点；图片（照片）按透明度当密度取点，深的地方点密，顺带记下每个点的颜色
	// 分批取点：每取一批让出一次，显卡版在每帧的空闲里一点点算，换形状那一下不卡主线程
	function* sampleGen(draw, W, H, n, seed, weighted) {
		const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
		const ctx = cv.getContext("2d", { willReadFrequently: true });
		draw(ctx, W, H);
		const data = ctx.getImageData(0, 0, W, H).data;
		const cut = weighted ? 14 : 128;
		const inside = [];
		for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) if (data[(y * W + x) * 4 + 3] > cut) inside.push(x, y);
		const rnd = mulberry(seed || 7);
		const out = new Float32Array(n * 2), edge = new Uint8Array(n), cols = weighted ? new Float32Array(n * 3) : null;
		const m = inside.length / 2, R = Math.max(2, Math.round(H / 220));
		const solid = (x, y) => x >= 0 && y >= 0 && x < W && y < H && data[(y * W + x) * 4 + 3] > cut;
		yield;
		for (let i = 0; i < n; i++) {
			if ((i & 16383) === 16383) yield;
			let k, tries = 0;
			// 密度：照片按透明度；剪影按红色通道（代码画的形状全是白色 = 255；图片剪影被边缘切断的一侧变暗 = 淡出）
			do { k = Math.floor(rnd() * m) * 2; } while (tries++ < 12 && rnd() * 255 > data[(inside[k + 1] * W + inside[k]) * 4 + (weighted ? 3 : 0)]);
			const ex = inside[k], ey = inside[k + 1], o = (ey * W + ex) * 4;
			edge[i] = !weighted && data[o] < 250 ? 0 : !solid(ex + R, ey) || !solid(ex - R, ey) || !solid(ex, ey + R) || !solid(ex, ey - R) ? 1 : 0;
			out[i * 2] = (ex + rnd() * 2 - W / 2) / H;
			out[i * 2 + 1] = (H / 2 - ey - rnd() * 2) / H;
			if (cols) { cols[i * 3] = data[o] / 255; cols[i * 3 + 1] = data[o + 1] / 255; cols[i * 3 + 2] = data[o + 2] / 255; }
		}
		return { pts: out, edge, cols, aspect: W / H, area: m / (W * H / 4) }; // area：字形占画布的比例（数字换秒时按它把亮度拉平）
	}
	function sample(draw, W, H, n, seed, weighted) { const g = sampleGen(draw, W, H, n, seed, weighted); let r; while (!(r = g.next()).done); return r.value; }
	// 图片做的形状（用户上传、命令行生成的剪影 PNG）：先加载，加载好之前序列会跳过它
	// fill: "silhouette" 按“有没有”取点；"photo" 按透明度当密度取点，并记下每个点原来的颜色
	const imgSpecs = {};
	function loadImages(map) {
		return Promise.all(Object.entries(map || {}).map(([k, sp]) => new Promise((ok) => {
			const im = new Image();
			const photo = sp.fill === "photo";
			im.onload = () => { const sc = Math.max(1, Math.min(3, 1200 / Math.max(im.width, im.height))); imgSpecs[k] = { W: Math.round(im.width * sc), H: Math.round(im.height * sc), weighted: photo, draw: (ctx, W, H) => { ctx.imageSmoothingEnabled = true; ctx.drawImage(im, 0, 0, W, H); } }; ok(); };
			im.onerror = () => { console.warn("图案加载失败：", k); ok(); };
			im.src = sp.src;
		})));
	}
	function register(k, sp) { return loadImages({ [k]: sp }); }
	function mulberry(a) { return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

	window.CDShapes = {
		loadImages, register, imgSpecs,
		star: { draw: bigStar, W: 520, H: 520 },
		heart: { draw: heart, W: 560, H: 520 },
		tree: { draw: tree, W: 480, H: 600 },
		gift: { draw: gift, W: 520, H: 520 },
		cheers: { draw: cheers, W: 520, H: 560 },
		flake: { draw: flake, W: 520, H: 520 },
		cap: { draw: cap, W: 600, H: 480 },
		plane: { draw: plane, W: 900, H: 480 },
		text: (s, wide) => ({ draw: text(s), W: wide ? 1350 : Math.max(540, s.replace(/[bh]$/, "").length * 300), H: 450 }),
		builtins: ["star", "heart", "tree", "gift", "cheers", "flake", "cap", "plane"],
		sample, sampleGen, mulberry,
	};
})();
