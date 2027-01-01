// SPDX-License-Identifier: LicenseRef-MITNC-1.1
// Rights-Reserved: TDM reserved under EU 2019/790 Art. 4(3), subject to LICENSE
// 倒计时页的粒子（显卡版）：位置和速度存在浮点纹理里，每帧在显卡上更新（GPGPU），电脑 26 万颗、手机 6.5 万颗。
// 全部自己写，没有复制第三方代码。
// 对外的接口和旧版 field.js（CPU 版，留作后备）一样，countdown.js 不用分两套写。
(function () {
	"use strict";
	const S = window.CDShapes;
	const NSH = 24; // 同时最多几发烟花

	const QUAD_VS = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

	// 旋度噪声：三道旋转的正弦叠成向量势，取旋度，空间连续、没有散度，只会成股地流
	const CURL = `
vec3 pot(vec3 p, float t){
  return vec3(
    sin(1.7*p.y + 0.9*p.z + t*0.31) + 0.6*sin(2.9*p.z - 1.3*p.x + t*0.23 + 1.7),
    sin(1.3*p.z + 1.1*p.x - t*0.27 + 2.1) + 0.6*sin(3.1*p.x + 0.7*p.y - t*0.19),
    sin(1.9*p.x - 0.8*p.y + t*0.29 + 4.0) + 0.6*sin(2.3*p.y + 1.4*p.z + t*0.21 + 0.5));
}
vec3 curl(vec3 p, float t){
  const float e = 0.03;
  vec3 dx = vec3(e,0,0), dy = vec3(0,e,0), dz = vec3(0,0,e);
  vec3 px0 = pot(p-dx,t), px1 = pot(p+dx,t), py0 = pot(p-dy,t), py1 = pot(p+dy,t), pz0 = pot(p-dz,t), pz1 = pot(p+dz,t);
  return vec3((py1.z-py0.z) - (pz1.y-pz0.y), (pz1.x-pz0.x) - (px1.z-px0.z), (px1.y-px0.y) - (py1.x-py0.x)) / (2.0*e);
}
float hash(float n){ return fract(sin(n)*43758.5453); }
// 最后一分钟的大数字：每一位是一组固定的粒子（十位一组、个位一组），字形点位提前算好放在纹理数组里，一层一个数字 0–9。
// 换秒时只改 uniform：没变的那一位一颗粒子都不动；变了的那一位先散成一团旋着飘的金色星尘（0.25 秒），再从这团星尘里凝成新数字（0.35 秒），
// 两段都按角度一一对应、走弧线，任何一帧都不会同时看到旧字和新字叠在一起
uniform highp sampler2DArray uGly;
uniform float uDig, uFromTex, uChA, uChB, uT0d;
uniform vec4 uOA, uOB, uOA0, uOB0; uniform vec2 uFac, uFac0; uniform float uBoth;
vec3 gly(ivec2 c, vec4 o, out float e){ vec4 q = texelFetch(uGly, ivec3(c, int(o.w + 0.5)), 0); e = mod(max(q.w, 0.0), 2.0); return vec3(o.xy + q.xy * o.z, q.z); }
vec3 digitT(ivec2 c, vec3 prevTex, float seed, out float rimW, out float fac){
  float slotB = texelFetch(uGly, ivec3(c, 0), 0).w > 1.5 ? 1.0 : 0.0;
  vec4 o1 = slotB > 0.5 ? uOB : uOA, o0 = slotB > 0.5 ? uOB0 : uOA0; float ch = slotB > 0.5 ? uChB : uChA;
  float f1 = slotB > 0.5 ? uFac.y : uFac.x, f0 = slotB > 0.5 ? uFac0.y : uFac0.x;
  float e1, e0; vec3 P1 = gly(c, o1, e1); rimW = e1; fac = f1;
  if (ch < 0.5) return P1;
  fac = mix(f0, f1, smoothstep(0.0, 0.6, uT - uT0d)); // 亮度跟着字形面积慢慢变，“1”不会比“5”白一截
  vec3 P0 = uFromTex > 0.5 ? prevTex : gly(c, o0, e0); if (uFromTex > 0.5) e0 = 0.0;
  float s = uT - uT0d - slotB * uBoth * 0.08; // 两位一起变：第二位晚 0.08 秒开始
  vec2 Cc = uFromTex > 0.5 ? o1.xy : 0.5 * (o0.xy + o1.xy);
  float hs = hash(seed * 7.0), hz = hash(seed * 19.0);
  vec2 d0 = P0.xy - Cc, d1 = P1.xy - Cc;
  float a0 = atan(d0.y, d0.x), r0 = length(d0), a1 = atan(d1.y, d1.x), r1 = length(d1);
  // 星尘旋涡：三条旋臂，整团一直在转；每颗在旋涡里的半径和它要去的新位置有关，新字的中心不会空着等人
  // 旋涡里的半径跟旧位置、新位置都挂钩：靠近中心的粒子留在中心，旧字散开和新字凝聚时中间都不会空出一个黑洞
  float R = (uBoth > 0.5 ? 0.25 : 0.4) * o1.z, rr = 0.5 * (r0 + r1) + 0.5 * R * sqrt(hs) * smoothstep(0.0, 0.14 * o1.z, min(r0, r1)), lift = 0.05 * o1.z;
  if (uBoth > 0.5) rr *= 0.62; // 两位一起变：两团旋涡整体缩小、各收在自己那一格里，不互相叠（按比例缩，不硬截，边上不会堆出亮圈）
  float arm = floor(hash(seed * 41.0) * 3.0);
  const float T1 = 0.25, T2 = 0.35;
  float spin0 = arm * 2.0944 + 2.6 * rr / R + (hz - 0.5) * 0.45;
  float thT1 = spin0 + T1 * 3.0; // 散开结束那一刻在旋涡里的角度
  float k0 = 6.28318 * floor((a0 + 1.0 - thT1) / 6.28318 + 0.5); // 往逆时针方向接上，固定不变
  float th = spin0 + s * 3.0 + k0; // 旋涡随时间继续转
  float a1u = a1 + 6.28318 * floor((thT1 + k0 + 1.0 - a1) / 6.28318 + 0.5); // 收回时也接着往同一个方向旋
  if (s < T1) {
    float dl = (1.0 - e0) * 0.06 + 0.02 * hz; // 从边缘开始散
    float u = clamp((s - dl) / (T1 - dl), 0.0, 1.0); u = u * u * (3.0 - 2.0 * u);
    float a = mix(a0, th, u), r = mix(r0, rr * (1.0 + 0.25 * sin(3.14159 * u)), u); // 向外旋出去一点
    rimW = u; fac *= (1.0 - 0.2 * u) * (1.0 - 0.6 * uBoth * u); // rimW 这里借来表示“在星尘里”：画的时候点更小更利落
    vec2 pol = Cc + vec2(cos(a), sin(a) * mix(1.0, 0.85, u)) * r + vec2(0.0, lift * u);
    // 刚开始散时先沿直线化开（旧字均匀地变松，不会先在中间挖出一个洞），再卷进旋涡
    vec2 cEnd = Cc + vec2(cos(th), sin(th) * 0.85) * rr + vec2(0.0, lift);
    vec2 lin = mix(P0.xy, cEnd, u);
    return vec3(mix(lin, pol, smoothstep(0.15, 0.6, u)), mix(P0.z, (hz - 0.5) * 0.06, u));
  }
  float u = clamp((s - T1) / T2, 0.0, 1.0); u = 1.0 - pow(1.0 - u, 3.0); // 凝聚：先快后慢，最后轻轻落定
  float a = mix(th, a1u, u), r = mix(rr, r1, u);
  rimW = 1.0 - u; fac *= (1.0 - 0.2 * (1.0 - u)) * (1.0 - 0.4 * sin(3.14159 * u)) * (1.0 - 0.6 * uBoth * (1.0 - u)); // 两团缩小后粒子更挤：按挤的程度压暗，外沿不会亮成月牙 // 收拢途中粒子挤在一起，单颗压暗，不会亮成一团白
  vec2 pol = Cc + vec2(cos(a), sin(a) * mix(0.85, 1.0, u)) * r + vec2(0.0, lift * (1.0 - u));
  // 收尾改走直线落到新位置：新字是整体均匀地变实，中间不会空着一块等最后几颗粒子
  vec2 cStart = Cc + vec2(cos(th), sin(th) * 0.85) * rr + vec2(0.0, lift);
  vec2 lin = mix(cStart, P1.xy, u);
  return vec3(mix(pol, lin, smoothstep(0.35, 0.8, u)), mix((hz - 0.5) * 0.06, P1.z, u));
}`;

	// 速度：弹簧拉向目标（目标本身在慢慢流动、呼吸）+ 旋度流场 + 鼠标斥力 + 一震
	const VEL_FS = `#version 300 es
precision highp float;
uniform sampler2D uPos, uVel, uTgt, uAttr, uTgtPrev;
uniform float uT, uDt, uIdle, uQuiet, uTurb, uGather, uKick, uRamp, uK, uDamp, uTransit, uEsc, uSwirl, uSurf, uBlend;
uniform vec3 uPtr; uniform float uPtrV;
uniform vec3 uCenter;
uniform vec4 uAvoid[2];
out vec4 o;
${CURL}
void main(){
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec3 p = texelFetch(uPos, c, 0).xyz, v = texelFetch(uVel, c, 0).xyz;
  vec4 tg = texelFetch(uTgt, c, 0), at = texelFetch(uAttr, c, 0);
  float seed = at.g, dust = at.b > 0.5 ? 1.0 : 0.0, edge = tg.w;
  float since = uT - at.r;
  float ramp = uQuiet > 0.5 ? 1.0 : smoothstep(0.0, uRamp, since);
  // 目标本身从旧位置顺滑地挪到新位置（数字换秒用），粒子跟着一个连续移动的点走，不会被猛拽一下
  vec3 tgt = tg.xyz;
  if (uBlend > 0.0) tgt = mix(texelFetch(uTgtPrev, c, 0).xyz, tg.xyz, smoothstep(0.0, uBlend, since));
  float rimW = 0.0, fac = 1.0;
  if (uDig > 0.5 && dust < 0.5) { tgt = digitT(c, texelFetch(uTgtPrev, c, 0).xyz, seed, rimW, fac); edge = rimW; }
  // 目标在动：沿表面的慢流 + 呼吸；边缘的点流得更多
  vec3 rel = tgt - uCenter;
  tgt = uCenter + rel * (1.0 + 0.008 * sin(uT * 1.05));
  float surf = (0.0026 + 0.0026 * edge) * uSurf * (1.0 - uIdle); // 旋度在 ±5 左右，这里乘出来是画面高度的千分之几
  // 流场图案整体慢慢平移（不是原地来回晃）：形状里的粒子像水面、烟一样成片地缓缓流动，起伏约 0.3 赫兹
  tgt += curl(tgt * 2.2 + vec3(uT * 1.0, uT * 0.4, -uT * 0.25), uT * 0.3) * surf;
  // 偶尔几颗慢慢飘出去再飘回来：每颗有自己的相位，按正弦平方起落，被选中的那一刻正好在原位，不会一齐跳
  float ph = uT * 0.16 + hash(seed * 331.0) * 7.0;
  float esc = step(1.0 - uEsc * 5.0 * (0.4 + 2.0 * edge), hash(seed * 917.0 + floor(ph))) * pow(sin(3.14159 * fract(ph)), 2.0);
  tgt += normalize(rel + vec3(0.001)) * 0.06 * esc;
  // 最后一分钟：零散的尘埃往中心聚
  if (dust > 0.5) tgt = mix(tgt, uCenter + normalize(tgt - uCenter + vec3(0.001)) * (0.25 + 0.5 * seed), uGather * 0.85);
  float k = dust > 0.5 ? 0.5 : uK * ramp;
  vec3 a = (tgt - p) * k;
  float transit = 1.0 - ramp;
  float turb = uQuiet > 0.5 ? 0.0 : (dust > 0.5 ? 0.06 + 0.25 * uGather : uIdle * uTurb + uTransit * transit);
  a += curl(p * 1.6, uT * (0.12 + 0.5 * uGather)) * turb;
  // 过渡途中整体螺旋扭转，不会停在一个能认出来的怪形状上
  vec2 rr = p.xy - uCenter.xy; a.xy += vec2(-rr.y, rr.x) * uSwirl * transit * (1.0 - dust) * 2.2;
  // 鼠标：周围一片一起让开
  vec3 dp = p - uPtr; float d = length(dp.xy);
  if (d < 0.2) a.xy += normalize(dp.xy + 0.0001) * (1.0 - d / 0.2) * (1.0 - d / 0.2) * (2.0 + 22.0 * uPtrV);
  // 时钟周围留出空间
  for (int i = 0; i < 2; i++) { vec4 z = uAvoid[i]; if (z.z > 0.0) { vec2 q = (p.xy - z.xy) / z.zw; float d2 = dot(q, q); if (d2 < 1.0) a.xy += q * (1.0 - d2) * 6.0; } }
  float damp = dust > 0.5 ? 1.2 : 1.8 + uDamp * ramp;
  v += a * uDt; v *= exp(-damp * uDt);
  // 数字模式：粒子直接紧跟算好的弧线（时间常数约 1/40 秒），不靠弹簧追，凝聚收尾时不会有掉队的粒子留下一道缝
  if (uDig > 0.5 && dust < 0.5) v = (tgt - p) * (1.0 - exp(-40.0 * uDt)) / uDt;
  // 一震：从中心往外推一下（只在这一帧）
  if (uKick != 0.0) { vec3 r = p - uCenter; r.z *= 0.25; vec3 hd = vec3(hash(seed * 83.0) - 0.5, hash(seed * 89.0) - 0.5, (hash(seed * 97.0) - 0.5) * 0.3); v += normalize(r + hd * 0.05) * uKick * (0.6 + 0.8 * hash(seed * 41.0)) / (0.4 + length(r)); } // 挤在中心的点按自己的随机方向散开，不会排成一条线
  o = vec4(v, floor(clamp(fac, 0.0, 30.0) * 64.0) + clamp(rimW, 0.0, 1.0) * 0.99); // w 带给画的那一步：整数部分是亮度系数，小数部分是算不算字的边（上香槟金）
}`;
	const POS_FS = `#version 300 es
precision highp float;
uniform sampler2D uPos, uVel; uniform float uDt;
out vec4 o;
void main(){ ivec2 c = ivec2(gl_FragCoord.xy); vec3 p = texelFetch(uPos, c, 0).xyz + texelFetch(uVel, c, 0).xyz * uDt; p.z = clamp(p.z, -3.0, 2.4); o = vec4(p, 1.0); }`;
	// 换目标前先把“此刻实际的目标”（旧目标和更旧目标按进度混好的）存下来，新的过渡从这里出发，中途再换也不跳
	const BLEND_FS = `#version 300 es
precision highp float;
uniform sampler2D uTgt, uTgtPrev, uAttr; uniform float uT, uBlend;
out vec4 o;
${CURL}
void main(){ ivec2 c = ivec2(gl_FragCoord.xy); vec4 tg = texelFetch(uTgt, c, 0); vec3 q = tg.xyz; vec4 at = texelFetch(uAttr, c, 0);
  if (uBlend > 0.0) q = mix(texelFetch(uTgtPrev, c, 0).xyz, tg.xyz, smoothstep(0.0, uBlend, uT - at.r));
  if (uDig > 0.5 && at.b < 0.5) { float rw, fc; q = digitT(c, texelFetch(uTgtPrev, c, 0).xyz, at.g, rw, fc); }
  o = vec4(q, tg.w); }`;

	// 画：透视、整体转动、景深；烟花粒子在这里按抛物线直接算位置
	const DRAW_VS = `#version 300 es
precision highp float;
uniform sampler2D uPos, uVel, uAttr, uCol, uColPrev;
uniform int uS; uniform float uAnyRes; uniform float uVelGlow; uniform float uFwScale, uFwAlpha, uRain, uNsh, uEdge; uniform vec4 uTextBox; uniform float uT, uMix, uPx, uA, uAlpha, uBoost, uSize, uHalo, uYaw, uPitch, uTw, uWave, uShellFrac;
uniform vec3 uCenter; uniform vec3 uRim; uniform float uRimOn, uRimAmt;
uniform vec4 uSh[${NSH}]; uniform vec3 uShC[${NSH}];
out vec3 vC; out float vAl; out float vBlur;
float hash(float n){ return fract(sin(n)*43758.5453); }
void main(){
  int id = gl_VertexID; ivec2 c = ivec2(id % uS, id / uS);
  vec3 p = texelFetch(uPos, c, 0).xyz; vec3 v = texelFetch(uVel, c, 0).xyz; vec4 at = texelFetch(uAttr, c, 0);
  vec3 col = mix(texelFetch(uColPrev, c, 0).rgb, texelFetch(uCol, c, 0).rgb, uMix);
  float vw = texelFetch(uVel, c, 0).w, digFac = uRimOn > 0.5 && at.b < 0.5 ? floor(vw) / 64.0 : 1.0;
  float cld = uRimOn > 0.5 && at.b < 0.5 ? fract(vw) / 0.99 : 0.0; // 在星尘旋涡里：点小一点、利落一点
  col = mix(col, uRim, uRimAmt * cld * uRimOn);
  float seed = at.g, dust = at.b > 0.5 ? 1.0 : 0.0, edge = mod(at.a, 2.0), res = at.a > 1.5 ? 1.0 : 0.0;
  float al = uAlpha * (0.75 + 0.5 * hash(seed * 31.0)); al *= digFac;
  float spk = 0.0;
  if (uRimOn > 0.5 && at.b < 0.5) {
    // 厚度：前层亮、后层暗成琥珀色
    float dz = clamp(-p.z / 0.105, 0.0, 1.0);
    // 正面一层提成通透的暖白高光，侧面和背面留琥珀色
    float front = 1.0 - smoothstep(0.0, 0.4, dz);
    col = mix(col, vec3(1.0, 0.95, 0.84), 0.55 * front);
    col = mix(col, vec3(0.95, 0.6, 0.26), dz * 0.7); al *= 1.0 + 0.45 * front - 0.25 * dz;
    // 金箔高光：一道斜的柔光带每 4 秒从左往右扫一次（扫 1.6 秒），只提亮、往暖白偏一点
    float ph = mod(uT, 4.0), bx = -1.3 + ph * 1.6;
    float band = exp(-pow((p.x + 0.3 * (p.y - uCenter.y) - bx) * 4.5, 2.0)) * (1.0 - dz * 0.6);
    col = mix(col, vec3(1.0, 0.95, 0.84), 0.45 * band); al *= 1.0 + 0.6 * band;
    // 碎钻：每颗粒子各自的节奏，极少数偶尔亮一下（每 0.6 秒窗口里约万分之一点五），平滑起落，不会整片一起闪
    float sw = uT / 0.6 + hash(seed * 17.0), sid = floor(sw);
    if (hash(seed * 211.0 + sid * 7.31) > 0.99985) { float e = sin(3.14159 * fract(sw)); spk = e * e; }
    al *= 1.0 + 5.0 * spk; col = mix(col, vec3(1.0, 0.98, 0.92), spk * 0.7);
  }
  float sz = 1.0 + 0.5 * hash(seed * 7.0); sz *= (1.0 + 0.8 * spk) * (1.0 - 0.4 * cld);
  if (hash(seed * 13.0) > 0.995) { sz *= 2.1; al *= 1.8; } // 少量星点
  al *= 1.0 + uEdge * edge; sz *= 1.0 + 0.5 * uEdge * edge;
  al += min(0.3, length(v) * 0.35) * uAlpha * uVelGlow; // 动起来的更亮
  // 一闪一闪：亮度慢慢起伏，不动位置
  al *= 1.0 - uTw * 0.5 * (0.5 + 0.5 * sin(uT * (0.5 + 1.3 * hash(seed * 3.0)) + seed * 60.0)); // 最快约 0.3 赫兹，是呼吸不是闪
  // 光波从左往右扫过
  float wx = mod(uT * 0.42, 7.0) - 3.2;
  al *= 1.0 + uWave * 0.8 * exp(-pow((p.x - wx) * 4.0, 2.0));
  bool fw = false;
  // 烟花
  float shf = hash(seed * 101.0);
  if (res > 0.5 || (uAnyRes < 0.5 && shf < uShellFrac)) {
    int k = int(floor(hash(seed * 57.0) * uNsh));
    vec4 sh = uSh[k];
    float lt = uT - sh.z;
    if (sh.z > 0.0 && lt > 0.0 && lt < 4.4) {
      fw = true;
      vec3 burst = vec3(sh.x, sh.y, 0.0);
      float rise = 0.95;
      if (lt < rise) {
        // 升空：只有少数粒子画出一条尾巴
        float q = lt / rise; float e = 1.0 - (1.0 - q) * (1.0 - q);
        float lag = hash(seed * 5.0) * 0.18;
        float qe = max(0.0, e - lag);
        vec3 st = vec3(sh.x + (hash(sh.z * 7.3) - 0.5) * 0.6, -1.2, 0.0);
        p = mix(st, burst, qe);
        al = hash(seed * 77.0) < 0.05 ? 0.45 * pow(max(0.0, 1.0 - lag * 5.5), 2.0) : 0.0; // 弹头最亮，尾焰往后淡
        sz *= 0.7;
        p.z -= 0.5;
        col = vec3(1.0, 0.85, 0.6);
      } else {
        // 火星成束：每 600 个方向一束，束里的粒子按不同的延迟排在同一条轨迹上，看起来就是一道道拖尾
        float ds = floor(hash(seed * 11.0) * 600.0) / 600.0 + 0.0007;
        float lagT = hash(seed * 5.0) * 0.2;
        float dt0 = lt - rise - lagT;
        float dt = max(0.0, dt0);
        float u = hash(ds * 131.0) * 2.0 - 1.0, ph = hash(ds * 173.0) * 6.2832, r = sqrt(1.0 - u * u);
        vec3 dir = vec3(r * cos(ph), r * sin(ph), u);
        float kind = sh.w;
        // 牡丹（kind 0）快速炸开；柳（kind 1）慢、垂得长；都带重力和空气阻力
        bool willow = kind > 0.5;
        float sp = (willow ? 1.0 : 1.2) * (0.86 + 0.14 * hash(ds * 23.0)) * uFwScale;
        float dr = willow ? 1.0 : 1.6;
        p = burst + dir * sp * (1.0 - exp(-dr * dt)) / dr + vec3(0.0, -(willow ? 0.11 : 0.15) * dt * dt, 0.0);
        // 二次爆裂：四分之一的火星在 0.9 秒左右再炸一下，噼啪闪
        float crack = step(0.75, hash(seed * 61.0));
        float dt2 = max(0.0, dt - 0.9 - 0.3 * hash(seed * 67.0));
        vec3 d2 = normalize(vec3(hash(seed * 71.0) - 0.5, hash(seed * 73.0) - 0.5, hash(seed * 79.0) - 0.5));
        p += crack * d2 * 0.09 * (1.0 - exp(-4.0 * dt2));
        float life = willow ? 3.6 : 2.4;
        float f = clamp(1.0 - dt / life, 0.0, 1.0);
        // 颜色：亮白 → 本色 → 暗下去
        col = mix(uShC[k], vec3(1.0, 0.97, 0.9), exp(-dt * 5.0)) * (0.5 + 0.5 * f);
        al = uFwAlpha * f * (0.6 + 0.8 * hash(seed * 29.0)) * (1.0 - lagT * 4.0);
        al *= smoothstep(0.0, 0.28, dt0); // 炸开的第一帧也是放射的细火星，不会在炸点堆成一个实心球
        if (crack > 0.5 && dt2 > 0.0) al *= 1.0 + 1.6 * pow(0.5 + 0.5 * sin(uT * 9.0 + seed * 90.0), 3.0) * exp(-dt2 * 2.0); // 噼啪是连续的亮暗起伏，不是开关式频闪
        al *= 1.0 - smoothstep(3.9, 4.4, lt); // 到时间前先淡完，粒子回原位那一下看不见
        p.z -= 0.55; // 烟花在字的后面
        // 靠近文字的火星自动变暗，字始终完整可读
        if (uTextBox.z > 0.0) { vec2 tq = (p.xy - uTextBox.xy) / uTextBox.zw; float inside = 1.0 - smoothstep(0.55, 1.35, length(tq)); al *= 1.0 - 0.9 * inside; } // 柔和的椭圆遮罩，没有硬边
        sz *= 1.5;
      }
    }
  }
  // 零点后的金色亮片雨：零散的星尘慢慢落下、一闪一闪
  if (uRain > 0.0 && dust > 0.5 && !fw) {
    float fall = mod(seed * 2.2 - uT * (0.05 + 0.06 * hash(seed * 3.0)), 2.3) - 1.15;
    p = vec3((hash(seed * 19.0) * 2.0 - 1.0) * uA * 1.05 + 0.03 * sin(uT * 1.3 + seed * 40.0), fall, -0.2 + hash(seed * 43.0) * 0.6);
    col = mix(vec3(1.0, 0.8, 0.45), vec3(1.0, 0.95, 0.85), hash(seed * 47.0));
    float tw2 = 0.5 + 0.5 * sin(uT * (1.2 + 1.8 * hash(seed * 53.0)) + seed * 70.0);
    al = uRain * (0.15 + 0.55 * tw2 * tw2) * (uAlpha * 9.0);
    sz *= 1.3; fw = true;
  }
  // 整体转动（烟花不转）
  vec3 q = p;
  if (!fw) {
    vec3 r = p - uCenter;
    float cy = cos(uYaw), sy = sin(uYaw); r = vec3(cy * r.x + sy * r.z, r.y, -sy * r.x + cy * r.z);
    float cp = cos(uPitch), sp2 = sin(uPitch); r = vec3(r.x, cp * r.y - sp2 * r.z, sp2 * r.y + cp * r.z);
    q = uCenter + r;
  }
  float f = 3.2 / (3.2 - q.z);
  gl_Position = vec4(q.x * f / uA, q.y * f, 0.0, 1.0);
  float blur = clamp(abs(q.z) * 1.1, 0.0, 1.0);
  if (dust > 0.5) { blur = max(blur, 0.35); al *= 0.8; }
  vBlur = blur;
  sz = sz * uSize * f * (1.0 + blur * 2.2);
  al = al * uBoost / (1.0 + blur * 3.0);
  if (uHalo > 0.5) { if (fw) al = 0.0; sz *= 5.0; al *= 0.05; }
  gl_PointSize = max(1.0, sz * uPx);
  vC = col; vAl = al;
}`;
	const DRAW_FS = `#version 300 es
precision highp float;
in vec3 vC; in float vAl; in float vBlur;
uniform float uHalo;
out vec4 o;
void main(){
  vec2 c = gl_PointCoord * 2.0 - 1.0; float r2 = dot(c, c); if (r2 > 1.0) discard;
  float a = uHalo > 0.5 ? (1.0 - r2) * (1.0 - r2) : exp(-r2 * mix(3.5, 1.8, vBlur)) * (1.0 - r2);
  a *= vAl;
  // 透明度跟着亮度走：暗色的点不会把背景挡成黑块
  o = vec4(vC * a, a * 0.6 * max(vC.r, max(vC.g, vC.b)));
}`;
	const FADE_FS = `#version 300 es
precision mediump float; uniform float uA; out vec4 o; void main(){ o = vec4(0.0, 0.0, 0.0, uA); }`;

	function prog(gl, vs, fs) {
		const p = gl.createProgram();
		for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
			const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
			if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
			gl.attachShader(p, s);
		}
		gl.bindAttribLocation(p, 0, "p");
		gl.linkProgram(p);
		if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
		const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
		for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); const name = info.name.replace(/\[0\]$/, ""); u[name] = gl.getUniformLocation(p, info.name); }
		return { p, u };
	}
	// 按 x 为主、y 为辅的方向给点排序；把“键 × N + 下标”塞进一个双精度数里用原生排序，26 万个点几十毫秒
	// 用分桶计数排序（6.5 万个桶），线性时间，26 万个点几毫秒，换秒时不卡
	function sortedOrder(pts, N) {
		const B = 65536, key = new Float32Array(N); let lo = Infinity, hi = -Infinity;
		for (let i = 0; i < N; i++) { const k = pts[i * 2] + pts[i * 2 + 1] * 0.35; key[i] = k; if (k < lo) lo = k; if (k > hi) hi = k; }
		const sc = (B - 1) / Math.max(1e-6, hi - lo), cnt = new Uint32Array(B + 1), bk = new Uint16Array(N);
		for (let i = 0; i < N; i++) { const b = Math.floor((key[i] - lo) * sc); bk[i] = b; cnt[b + 1]++; }
		for (let b = 0; b < B; b++) cnt[b + 1] += cnt[b];
		const o = new Uint32Array(N); for (let i = 0; i < N; i++) o[cnt[bk[i]]++] = i;
		return o;
	}
	const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

	class Field {
		constructor(canvas, opt = {}) {
			this.cv = canvas; this.quiet = !!opt.quiet;
			const gl = canvas.getContext("webgl2", { premultipliedAlpha: true, alpha: true, antialias: false, preserveDrawingBuffer: true });
			if (!gl) throw new Error("no webgl2");
			if (!gl.getExtension("EXT_color_buffer_float")) throw new Error("no float rt");
			this.gl = gl;
			const small = Math.min(innerWidth, innerHeight) < 620;
			const q = new URLSearchParams(location.search);
			this.S = opt.size || (small ? 256 : 512);
			this.N = this.S * this.S; this.drawN = this.N;
			this.dprCap = small ? 1.5 : 2;
			this.pSim = prog(gl, QUAD_VS, VEL_FS); this.pPos = prog(gl, QUAD_VS, POS_FS);
			this.pDraw = prog(gl, DRAW_VS, DRAW_FS); this.pFade = prog(gl, QUAD_VS, FADE_FS); this.pBlend = prog(gl, QUAD_VS, BLEND_FS);
			this.quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
			gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
			this.vao = gl.createVertexArray();
			this.alloc();
			this.t = 0; this.boost = 1; this.sizeMul = 1; this.fade = 0.5; this.turbBase = 0.05; this.idle = false; this.colorRate = 0.6;
			this.layout = { cy: 0.12, h: 1.3 }; this.center = [0, 0]; this.cache = {}; this.mood = { tw: 0, turb: 0.05, drift: 0 };
			this.shells = new Float32Array(NSH * 4); this.shellC = new Float32Array(NSH * 3); this.shellIdx = 0; this.shellFrac = 0;
			this.kickNow = 0; this.kickLeft = 0; this.blend = 0; this.prepQ = []; this.rain = 0; this.transitTurb = 1.1; this.gather = 0; this.ramp = 0.9; this.kK = 26; this.kDamp = 6.4; this.yaw = 0; this.pitch = 0; this.pv = [0, 0];
			this.mixT = 1; this.mixFrom = 0; this.mixDur = 1;
			this.resize(); addEventListener("resize", () => this.resize());
			const mv = (e) => { const r = this.cv.getBoundingClientRect(); const x = ((e.clientX - r.left) / r.width * 2 - 1) * this.A, y = 1 - (e.clientY - r.top) / r.height * 2; const now = performance.now(); if (this.ptr) { const dt = Math.max(16, now - this.ptr.at); this.ptrV = Math.min(1, Math.hypot(x - this.ptr.x, y - this.ptr.y) / dt * 60); } this.ptr = { x, y, at: now }; this.pv = [(e.clientX / innerWidth - 0.5), (e.clientY / innerHeight - 0.5)]; };
			addEventListener("pointermove", mv, { passive: true }); addEventListener("pointerdown", mv, { passive: true });
			this.cloud(0);
		}
		// 零点前的那一个亮点：所有粒子收进中心一个小球
		dot(cy) {
			this.textBox = null;
			const rnd = S.mulberry(5), pts = new Float32Array(this.N * 2);
			for (let i = 0; i < this.N; i++) { const a = rnd() * 6.2832, r = Math.pow(rnd(), 2) * 0.018; pts[i * 2] = Math.cos(a) * r; pts[i * 2 + 1] = Math.sin(a) * r; }
			this.lastShape = "dot"; this.idle = false;
			this.applyTargets({ pts, order: null }, 1, { style: "snap", cy, flat: true });
		}

		// 零点炸开：从中心那个亮点炸成一个大大的星尘球壳，1.6 秒后再拼结尾文字
		burstShell(cy) {
			const rnd = S.mulberry(9), pts = new Float32Array(this.N * 2), R = Math.min(1, this.A * 0.8);
			// 一圈冲击波 + 几十道放射的光线，像星芒
			for (let i = 0; i < this.N; i++) {
				const q = rnd();
				if (q < 0.45) { const a = rnd() * 6.2832, r = 0.9 + (rnd() - 0.5) * 0.05; pts[i * 2] = Math.cos(a) * r * R; pts[i * 2 + 1] = Math.sin(a) * r * 0.92 * R; }
				else { const a = Math.floor(rnd() * 48) / 48 * 6.2832 + (rnd() - 0.5) * 0.012, r = 0.08 + Math.pow(rnd(), 0.7) * 1.1; pts[i * 2] = Math.cos(a) * r * R; pts[i * 2 + 1] = Math.sin(a) * r * 0.92 * R; }
			}
			this.lastShape = "burst"; this.idle = true; this.turbBase = 0.25;
			this.applyTargets({ pts, order: null }, 1, { style: "none", cy });
			this.ramp = 0.6; this.kK = 9; this.kDamp = 2.5; this.transitTurb = 0.6;
		}
		tex(data) {
			const gl = this.gl, t = gl.createTexture();
			gl.bindTexture(gl.TEXTURE_2D, t);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, this.S, this.S, 0, gl.RGBA, gl.FLOAT, data);
			for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
			return t;
		}
		fbo(t) { const gl = this.gl, f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return f; }
		alloc() {
			const N = this.N, rnd = S.mulberry(2027);
			const pos = new Float32Array(N * 4), attr = new Float32Array(N * 4), col = new Float32Array(N * 4);
			this.seed = new Float32Array(N); this.dust = new Uint8Array(N);
			for (let i = 0; i < N; i++) {
				pos[i * 4] = (rnd() * 2 - 1) * 1.6; pos[i * 4 + 1] = rnd() * 2 - 1; pos[i * 4 + 2] = (rnd() - 0.5) * 1.5; pos[i * 4 + 3] = 1;
				this.seed[i] = rnd(); this.dust[i] = rnd() < 0.05 ? 1 : 0;
				attr[i * 4 + 1] = this.seed[i]; attr[i * 4 + 2] = this.dust[i];
				col[i * 4] = 0.5; col[i * 4 + 1] = 0.6; col[i * 4 + 2] = 1; col[i * 4 + 3] = 1;
			}
			this.attrData = attr; this.tgtData = new Float32Array(N * 4); this.colData = col; this.edge = new Uint8Array(N); this.far = new Uint8Array(N); this.layerB = new Uint8Array(N); this.sc = null;
			this.posT = [this.tex(pos), this.tex(pos)]; this.velT = [this.tex(null), this.tex(null)];
			this.posF = this.posT.map((t) => this.fbo(t)); this.velF = this.velT.map((t) => this.fbo(t));
			const gl = this.gl; for (const f of this.velF) { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			this.tgtT = this.tex(this.tgtData); this.attrT = this.tex(attr); this.colT = this.tex(col); this.colPrevT = this.tex(col);
			this.glyT = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.glyT);
			gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA32F, this.S, this.S, 10);
			for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
			this.glyReady = 0; this.dig = null;
			this.tgtPT = [this.tex(this.tgtData), this.tex(this.tgtData)]; this.tgtPF = this.tgtPT.map((t) => this.fbo(t)); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			// 每颗粒子按下标的两个固定哈希，只算一次（原来每次换形状都要算 52 万次正弦）
			this.hh = new Float32Array(N); this.hk = new Float32Array(N);
			for (let i = 0; i < N; i++) { const hi = Math.sin(i * 12.9898 + 78.233) * 43758.5453, hj = Math.sin(i * 39.3468 + 11.135) * 24634.6345; this.hh[i] = hi - Math.floor(hi); this.hk[i] = hj - Math.floor(hj); }
			this.cur = 0;
		}
		upload(t, data) { const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.S, this.S, gl.RGBA, gl.FLOAT, data); }

		resize() {
			const dpr = Math.min(devicePixelRatio || 1, this.dprCap) * (this.lowRes ? 0.7 : 1);
			const w = this.cv.clientWidth || innerWidth, h = this.cv.clientHeight || innerHeight;
			this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr); this.dpr = dpr;
			this.A = w / h; this.pxPerUnit = (h * dpr) / 2;
			if (this.lastShape && this.lastShape !== "cloud") this.morph(this.lastShape, { style: "none" });
		}

		// ── 颜色 ──
		setColor(rgb, glow, now) { this.setPalette([rgb], glow, null, now ? 50 : this.colorRate); }
		setPalette(base, glow, rim, rate, fromShape, amb) {
			this.pal = { base, rim: rim || null, fromShape: fromShape || null, glow, amb: amb || null };
			if (rate) this.colorRate = rate;
			this.recolorPending = true; // 下一帧统一算一次（同一帧里先换色再换形状时只算一遍）
		}
		recolor(animate) {
			const p = this.pal; if (!p) return;
			this.recolorPending = false;
			const N = this.N, col = this.colData, T = this.tgtData;
			const SEED = this.seed, FAR = this.far, EDGE = this.edge, LAYB = this.layerB, SC = this.sc, base = p.base, nb = base.length - 1, amb = p.amb, fromShape = p.fromShape, rim = p.rim;
			for (let i = 0; i < N; i++) {
				const s = SEED[i], u = s * nb, a = Math.floor(u), f = u - a;
				const c0 = base[a], c1 = base[a < nb ? a + 1 : nb], fr = FAR[i];
				let r = c0[0] + (c1[0] - c0[0]) * f, g = c0[1] + (c1[1] - c0[1]) * f, b = c0[2] + (c1[2] - c0[2]) * f;
				if (amb && fr) { const c = amb[Math.floor(s * 997) % amb.length]; r = c[0]; g = c[1]; b = c[2]; }
				else if (fromShape && SC) { const c = fromShape(SC[i * 3], SC[i * 3 + 1], SC[i * 3 + 2], s); r = c[0]; g = c[1]; b = c[2]; }
				else if (rim && EDGE[i]) { r += (rim[0] - r) * 0.7; g += (rim[1] - g) * 0.7; b += (rim[2] - b) * 0.7; }
				const y = (T[i * 4 + 1] + 1) / 2;
				const hgt = (0.9 + 0.2 * (y < 0 ? 0 : y > 1 ? 1 : y)) * (fr === 1 ? 0.2 : fr === 2 ? 0.55 : 1) * (LAYB[i] && !fr ? 0.35 : 1); // 远处的星尘暗一些，不抢形状
				col[i * 4] = r * hgt; col[i * 4 + 1] = g * hgt; col[i * 4 + 2] = b * hgt;
			}
			// 颜色慢慢过渡：旧颜色挪到 colPrev，新颜色写进 col，uMix 从 0 走到 1
			const tmp = this.colPrevT; this.colPrevT = this.colT; this.colT = tmp;
			if (this.mixT < 1) { /* 上一次还没过渡完：直接从当前混合态开始也看不出跳变 */ }
			this.upload(this.colT, col);
			this.mixFrom = this.t; this.mixDur = animate ? 1 / Math.max(0.05, this.colorRate) * 2.2 : 0.001; this.mixT = 0;
		}

		shapeGen(key) {
			let spec = S.imgSpecs[key] || S[key];
			if (!spec) spec = S.text(key.replace(/^text:/, ""));
			return (S.sampleGen ? S.sampleGen : function* (...a) { return S.sample(...a); })(spec.draw, spec.W, spec.H, this.N, key.length * 131 + 7, spec.weighted);
		}
		shapePts(key) {
			if (this.cache[key]) return this.cache[key];
			// 正在后台分批算的就接着算完，不重算
			const q = this.prepQ.find((x) => x.key === key);
			const g = q ? q.g : this.shapeGen(key); if (q) this.prepQ.splice(this.prepQ.indexOf(q), 1);
			let r; while (!(r = g.next()).done); const s = r.value;
			// 按同一个方向给点排好序：每颗粒子的排位固定，换形状时左边的去左边，成片流过去
			s.order = sortedOrder(s.pts, this.N);
			return (this.cache[key] = s);
		}
		// 提前在每帧的空闲里分批算好下一个形状（每帧最多花 4 毫秒），真换的时候直接用
		prefetch(key, first) {
			if (!key || this.cache[key] || this.prepQ.some((x) => x.key === key)) return;
			if (/^(cloud|ring|dot)$/.test(key)) return;
			if (!S.imgSpecs[key] && S[key] == null && !/^text:/.test(key)) return;
			const job = { key, g: this.shapeGen(key) };
			if (first && !(this.prepQ[0] && this.prepQ[0].started)) this.prepQ.unshift(job); else this.prepQ.push(job);
		}
		prepWork(budget) {
			const t0 = performance.now();
			while (this.prepQ.length && performance.now() - t0 < budget) {
				const q = this.prepQ[0]; q.started = true; const r = q.g.next();
				if (r.done) { this.prepQ.shift(); r.value.order = sortedOrder(r.value.pts, this.N); this.cache[q.key] = r.value; }
			}
		}
		// 粒子的排位：按种子排一次，固定不变
		rank() {
			if (this._rank) return this._rank;
			const N = this.N, r = new Uint32Array(N); for (let i = 0; i < N; i++) r[i] = i;
			const key = new Float32Array(N); for (let i = 0; i < N; i++) key[i] = this.seed[(i * 7919) % N];
			// 用初始位置的 x 排，让一开始的云团和第一个形状也对得上
			const pk = new Float64Array(N); for (let i = 0; i < N; i++) pk[i] = Math.floor(this.seed[i] * 1e7) * N + i; pk.sort(); for (let i = 0; i < N; i++) r[i] = pk[i] % N;
			return (this._rank = r);
		}

		cloud(delay = 0) {
			this.lastShape = "cloud"; this.idle = true;
			const rnd = S.mulberry(99), pts = new Float32Array(this.N * 2);
			for (let i = 0; i < this.N; i++) {
				const u = rnd() * 2 - 1, g = (rnd() + rnd() + rnd() - 1.5) / 1.5;
				pts[i * 2] = u * this.A * 1.05; pts[i * 2 + 1] = 0.12 + Math.sin(u * 2.4 + 0.6) * 0.22 + g * (0.12 + 0.1 * Math.abs(u));
			}
			this.applyTargets({ pts, order: null }, 1, { style: "wave", delay, cy: 0 });
			this.turbBase = 0.35;
		}
		ring(opts) { // 留着兼容旧调用：改成一团往中心聚的星尘
			this.cloud(0); this.lastShape = "ring";
		}

		morph(key, opts = {}) {
			if (key === "digit") return; // 数字模式由 digit() 每秒自己摆，窗口变了下一秒就按新尺寸摆
			this.lastShape = key;
			if (opts.mood) this.mood = { tw: 0, turb: 0.05, drift: 0, ...opts.mood };
			if (key === "cloud") return this.cloud();
			if (key === "ring") return this.ring(opts);
			this.idle = false;
			const s = this.shapePts(key), L = this.layout;
			let h = opts.h || L.h;
			const maxW = this.A * 2 * (opts.wFrac || L.wFrac || 0.86);
			if (h * s.aspect > maxW) h = maxW / s.aspect;
			this.applyTargets(s, h, opts);
			this.textBox = /^text:/.test(key) && opts.reserve ? { x: 0, y: opts.cy == null ? L.cy : opts.cy, w: h * s.aspect * 0.56, h: h * 0.42, at: this.t } : null; // 只有结尾文字成形以后才压暗身后的烟花
			this.turbBase = this.mood.turb;
		}

		// s: { pts, edge, cols, order }；opts: style / delay / cy / flat / reserve / zFar / dir
		applyTargets(s, h, opts) {
			if (opts.zFar) this.textBox = null;
			if (s instanceof Float32Array) s = { pts: s, order: null };
			const N = this.N, t = this.t, L = this.layout, rnd = Math.random;
			const style = opts.style || "wave";
			const cx = 0, cy = opts.cy == null ? L.cy : opts.cy;
			const T = this.tgtData, A = this.attrData;
			const pts = s.pts, order = s.order, rank = this.rank();
			const drops = []; if (style === "bloom") for (let q = 0; q < 5; q++) { const k = Math.floor(Math.random() * N); drops.push([pts[k * 2], pts[k * 2 + 1]]); }
			const thick = opts.flat || /^text:/.test(this.lastShape || "") ? 0.02 : 0.12; // 字很薄，转动时不会出现前后两层描边
			const sc = s.cols ? new Float32Array(N * 3) : null;
			this.anyRes = !!opts.reserve;
			// 循环里只用局部变量（原来每颗粒子都去对象上取属性，26 万颗要 28 毫秒，换秒那一帧会卡）
			const SEED = this.seed, DUST = this.dust, HH = this.hh, HK = this.hk, EDGE = this.edge, FAR = this.far, LAYB = this.layerB, sEdge = s.edge, cols = s.cols;
			const AR = this.A, reserve = opts.reserve || 0, zFar = !!opts.zFar, layer = opts.layer || 0, delay = opts.delay || 0, aspect = s.aspect || 2.6;
			const ST = { wave: 1, roll: 2, burst: 3, snap: 4, flow: 5, spiral: 6, grow: 7, rain: 8, sweep: 9, tiles: 10, bloom: 11, strokes: 12, converge: 13, none: 14 }[style] || 0;
			for (let n = 0; n < N; n++) {
				const i = rank[n], k = order ? order[n] : n, j = i * 4;
				const sd = SEED[i];
				// 用下标做哈希（不能用种子：种子和排位有关，按种子挑会挑出一道道斜条纹）
				const hh = HH[i], hk = HK[i];
				const res = reserve > 0 && hh < reserve;
				if (DUST[i] || res || zFar) {
					// 远处的星尘每颗有固定的落脚点（按下标哈希），换形状时不会全体重新乱跳
					const f1 = hh * 7.13 - Math.floor(hh * 7.13), f2 = hk * 3.71 - Math.floor(hk * 3.71);
					// 按深度放大落脚范围，透视缩小后正好铺满整屏、边在屏外（原来远的一层只占屏幕中间六成，零点后变亮时露出一块直边的方形灰雾）
					const zt = -0.9 - f2 * 1.3, ks = (3.2 - zt) / 3.2;
					T[j] = (hk * 2 - 1) * AR * 1.12 * ks; T[j + 1] = (f1 * 2.16 - 1.08) * ks; T[j + 2] = zt; T[j + 3] = 0;
					EDGE[i] = 0; FAR[i] = DUST[i] ? 2 : 1;
				} else {
					FAR[i] = 0;
					T[j] = cx + pts[k * 2] * h; T[j + 1] = cy + pts[k * 2 + 1] * h;
					const lb = layer > 0 && hk < layer ? 1 : 0; LAYB[i] = lb;
					if (lb) { T[j] += 0.006 * h; T[j + 1] -= 0.008 * h; }
					const ek = sEdge ? sEdge[k] : 0;
					T[j + 2] = (sd * 2 - 1) * thick * 0.5 * (ek ? 1 : 0.8) - (lb ? 0.08 : 0); T[j + 3] = sEdge && !lb ? ek : 0;
					EDGE[i] = T[j + 3];
				}
				if (sc) { sc[i * 3] = cols[k * 3]; sc[i * 3 + 1] = cols[k * 3 + 1]; sc[i * 3 + 2] = cols[k * 3 + 2]; }
				const px = pts[k * 2], py = pts[k * 2 + 1], along = n / N;
				let d = 0;
				switch (ST) {
					case 1: d = along * 1.5; break;
					case 2: d = 0.15 + along * 0.6 + sd * 0.35; break;
					case 3: d = 0.35 + sd * 0.5; break;
					case 4: d = sd * 0.12; break;
					case 5: d = (0.5 - py) * 0.08 + sd * 0.06; break; // 按高低和各自的种子错开出发，成片地流过去
					case 6: d = 0.1 + Math.min(1, Math.hypot(px, py) * 1.9) * 1.3 + sd * 0.2; break;
					case 7: d = (py + 0.5) * 2.1 + sd * 0.25; break;
					case 8: d = (0.5 - py) * 2.4 + sd * 0.5; break;
					case 9: d = (px + 0.8) * 1.4 + sd * 0.08; break;
					case 10: { const hsh = Math.sin(Math.floor((px + 1) * 7) * 12.99 + Math.floor((py + 1) * 7) * 78.23) * 43758.5; d = (hsh - Math.floor(hsh)) * 2.2; break; }
					case 11: { let m = 9; for (let q = 0; q < drops.length; q++) m = Math.min(m, Math.hypot(px - drops[q][0], py - drops[q][1])); d = m * 4.2 + sd * 0.15; break; }
					case 12: { const g = Math.floor(Math.min(3.999, Math.max(0, (px / aspect + 0.5) * 4))); d = g * 0.22 + (0.5 - py) * 0.25 + sd * 0.05; break; }
					case 13: d = 0.05 + sd * 0.35 + Math.abs(px) * 0.25; break;
					case 14: d = -10; break;
				}
				A[j] = t + delay + d; A[j + 3] = T[j + 3] + (res ? 2 : 0);
			}
			this.sc = sc;
			this.center = [cx, cy];
			this.style = style;
			this.swirl = ["wave", "burst", "grow", "rain", "sweep", "tiles", "bloom", "roll"].includes(style) ? 2 : style === "spiral" ? 2.4 : 0;
			if (style === "strokes") this.swirl = 0;
			this.transitTurb = style === "strokes" ? 0.05 : style === "flow" ? 0.06 : style === "snap" ? 0.3 : style === "converge" ? 0.12 : 1.1;
			this.ramp = style === "strokes" ? 0.4 : style === "converge" ? 1.1 : style === "flow" ? 0.08 : style === "snap" ? 0.28 : 0.9; this.kK = style === "strokes" ? 70 : style === "flow" ? 120 : style === "snap" ? 70 : 26; this.kDamp = style === "strokes" ? 12 : style === "flow" ? 20 : style === "snap" ? 13 : 6.4;
			// 记下“此刻实际的目标”，再换上新目标；数字换秒、亮点从这里顺滑地挪过去
			this.snapTargets(); this.dig = null; // 离开数字模式：上面这一步已经把数字此刻的位置存成了出发点
			this.blend = opts.blend != null ? opts.blend : style === "flow" ? 0.6 : style === "snap" ? 0.3 : 0;
			this.upload(this.tgtT, T); this.upload(this.attrT, A);
			this.recolorPending = true; // 颜色放到下一帧再算，和换目标分开，单帧的活少一半
		}
		snapTargets() {
			const gl = this.gl, P = this.pBlend, dst = this.tgtPF[1], src = this.tgtPT[0];
			gl.viewport(0, 0, this.S, this.S); gl.disable(gl.BLEND); gl.useProgram(P.p); gl.bindFramebuffer(gl.FRAMEBUFFER, dst);
			gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
			this.bindTex(P, { uTgt: this.tgtT, uTgtPrev: src, uAttr: this.attrT, uGly: this.glyT });
			gl.uniform1f(P.u.uT, this.t); gl.uniform1f(P.u.uBlend, this.blend || 0); this.digUniforms(P);
			gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			this.tgtPT.reverse(); this.tgtPF.reverse();
		}

		shell(x, y, colors, opts = {}) {
			const k = this.shellIdx++ % 12, c = colors[Math.floor(Math.random() * colors.length)];
			this.shells[k * 4] = x; this.shells[k * 4 + 1] = y; this.shells[k * 4 + 2] = opts.now ? this.t - 0.9 : this.t; this.shells[k * 4 + 3] = opts.kind != null ? opts.kind : Math.random() < 0.2 ? 1 : 0;
			this.shellC[k * 3] = c[0]; this.shellC[k * 3 + 1] = c[1]; this.shellC[k * 3 + 2] = c[2];
		}
		kick(f) { this.kickLeft += f; } // 一震分到约 0.15 秒里推完，不是一帧里猛推

		step(dt) {
			dt = Math.max(1 / 240, Math.min(dt, 1 / 30)); this.t += dt;
			if (this.kickLeft) { const k = this.kickLeft * Math.min(1, dt / 0.05); this.kickNow += k; this.kickLeft -= k; if (Math.abs(this.kickLeft) < 0.01) { this.kickNow += this.kickLeft; this.kickLeft = 0; } }
			if (this.recolorPending) this.recolor(true);
			else if (this.glyReady < 10 && this.t > 1.5) { if (!this.glyGen) this.glyGen = this.glyphJob(); const t0 = performance.now(); while (this.glyReady < 10 && performance.now() - t0 < 4) this.glyGen.next(); }
			else if (this.prepQ.length) this.prepWork(4);
			const gl = this.gl, S2 = this.S, a = this.cur, b = 1 - a;
			gl.viewport(0, 0, S2, S2); gl.disable(gl.BLEND);
			gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
			// 速度
			let P = this.pSim; gl.useProgram(P.p); gl.bindFramebuffer(gl.FRAMEBUFFER, this.velF[b]);
			this.bindTex(P, { uPos: this.posT[a], uVel: this.velT[a], uTgt: this.tgtT, uAttr: this.attrT, uTgtPrev: this.tgtPT[0], uGly: this.glyT }); gl.uniform1f(P.u.uBlend, this.blend || 0);
			const pr = this.ptr && performance.now() - this.ptr.at < 150 ? this.ptr : null;
			gl.uniform1f(P.u.uT, this.t); gl.uniform1f(P.u.uDt, dt); gl.uniform1f(P.u.uIdle, this.idle ? 1 : 0); gl.uniform1f(P.u.uQuiet, this.quiet ? 1 : 0);
			gl.uniform1f(P.u.uTurb, this.turbBase); gl.uniform1f(P.u.uGather, this.gather); gl.uniform1f(P.u.uKick, this.kickNow);
			gl.uniform1f(P.u.uRamp, this.ramp); gl.uniform1f(P.u.uTransit, this.transitTurb); gl.uniform1f(P.u.uEsc, this.esc || 0.0003); gl.uniform1f(P.u.uSwirl, this.swirl || 0); gl.uniform1f(P.u.uSurf, this.dig ? 0.12 : /^text:/.test(this.lastShape || "") ? 0.3 : 1); gl.uniform1f(P.u.uK, this.kK); gl.uniform1f(P.u.uDamp, this.kDamp);
			gl.uniform3f(P.u.uPtr, pr ? pr.x : 99, pr ? pr.y : 99, 0); gl.uniform1f(P.u.uPtrV, pr ? this.ptrV || 0 : 0);
			gl.uniform3f(P.u.uCenter, this.center[0], this.center[1], 0);
			const av = new Float32Array(8); (this.avoid || []).slice(0, 2).forEach((z, n) => { av[n * 4] = z.x; av[n * 4 + 1] = z.y; av[n * 4 + 2] = z.rx; av[n * 4 + 3] = z.ry; });
			gl.uniform4fv(P.u.uAvoid, av);
			this.digUniforms(P);
			gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
			this.kickNow = 0;
			// 位置
			P = this.pPos; gl.useProgram(P.p); gl.bindFramebuffer(gl.FRAMEBUFFER, this.posF[b]);
			this.bindTex(P, { uPos: this.posT[a], uVel: this.velT[b] });
			gl.uniform1f(P.u.uDt, dt); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			this.cur = b;
			this.mixT = Math.min(1, (this.t - this.mixFrom) / this.mixDur);
			// 整体慢慢转 + 鼠标视差
			// 文字不转：转动加上拖尾，会在字边拖出一圈错开的描边
			const isText = /^text:/.test(this.lastShape || "");
			let tgtYaw = this.quiet || isText ? 0 : 0.12 * Math.sin(this.t * 0.14) + this.pv[0] * 0.18, tgtPitch = this.quiet || isText ? 0 : 0.04 * Math.sin(this.t * 0.11 + 1) + this.pv[1] * 0.1;
			// 数字：很慢地轻轻转、轻轻倾（约 ±5 度、±2.5 度，七八秒一个来回），电脑上再跟鼠标走一点视差
			if (this.dig && !this.quiet) { tgtYaw = 0.09 * Math.sin(this.t * 0.8) + this.pv[0] * 0.1; tgtPitch = 0.045 * Math.sin(this.t * 0.55 + 1) + this.pv[1] * 0.06; }
			this.yaw += (tgtYaw - this.yaw) * Math.min(1, dt * 2); this.pitch += (tgtPitch - this.pitch) * Math.min(1, dt * 2);
			// 烟花用的那部分粒子：最近 4.4 秒里有烟花才借出来
			let live = false; for (let k = 0; k < NSH; k++) if (this.shells[k * 4 + 2] > 0 && this.t - this.shells[k * 4 + 2] < 4.4) live = true;
			this.shellFrac = live ? 0.4 : 0;
		}
		bindTex(P, m) { const gl = this.gl; let u = 0; for (const [name, t] of Object.entries(m)) { gl.activeTexture(gl.TEXTURE0 + u); if (t === this.glyT) { gl.bindTexture(gl.TEXTURE_2D, null); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); } else { gl.bindTexture(gl.TEXTURE_2D_ARRAY, null); gl.bindTexture(gl.TEXTURE_2D, t); } gl.uniform1i(P.u[name], u); u++; } }
		// 数字模式的 uniform（换秒时只改这些，不重算、不上传任何东西）
		digUniforms(P) {
			const gl = this.gl, D = this.dig;
			gl.uniform1f(P.u.uDig, D ? 1 : 0);
			if (!D) return;
			gl.uniform1f(P.u.uFromTex, D.fromTex ? 1 : 0); gl.uniform1f(P.u.uChA, D.chA ? 1 : 0); gl.uniform1f(P.u.uChB, D.chB ? 1 : 0); gl.uniform1f(P.u.uT0d, D.t0);
			gl.uniform4fv(P.u.uOA, D.oA); gl.uniform4fv(P.u.uOB, D.oB); gl.uniform4fv(P.u.uOA0, D.oA0); gl.uniform4fv(P.u.uOB0, D.oB0);
			if (P.u.uFac) { gl.uniform2fv(P.u.uFac, D.fac); gl.uniform2fv(P.u.uFac0, D.fac0); }
			if (P.u.uBoth) gl.uniform1f(P.u.uBoth, D.chA && D.chB && !D.fromTex && Math.abs(D.oA[0] - D.oB[0]) > 1e-4 && Math.abs(D.oA0[0] - D.oA[0]) < 1e-4 ? 1 : 0);
		}
		// 0–9 的字形点位：页面加载后在每帧空闲里分批算（每帧最多 4 毫秒），一个数字一层放进显卡。粒子按固定的哈希分成十位、个位两组，
		// 每组在每个字形上按绕字中心的角度排好，同一颗粒子在每个数字上都落在“同一个角度”的位置
		*glyphJob() {
			const N = this.N, gl = this.gl, rank = this.rank(), HH = this.hh, DUST = this.dust, SEED = this.seed;
			const A = [], B = [];
			// 按下标顺序排（下标和种子无关）；不能按种子排：颜色按种子渐变，按种子排会让字上出现一条颜色断开的“裂缝”
			for (let i = 0; i < N; i++) { if (DUST[i]) continue; (HH[i] < 0.5 ? A : B).push(i); }
			// 再打乱一次：光晕只画在下标靠前的四分之一粒子上，按下标排会让每个字的下半边带光晕、上半边没有，分界处就是一道“裂缝”
			for (const grp of [A, B]) { const rnd = S.mulberry(grp.length); for (let k = grp.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); const t = grp[k]; grp[k] = grp[j]; grp[j] = t; } }
			const cv = document.createElement("canvas").getContext("2d"); cv.font = '700 472.5px "Rajdhani", sans-serif';
			this.glyAdv = cv.measureText("00").width / 2 / 450;
			const data = new Float32Array(N * 4);
			for (let g = 0; g < 10; g++) {
				const gen = this.shapeGen("text:" + g + "b"); let r; while (!(r = gen.next()).done) yield;
				const pts = r.value.pts, edge = r.value.edge; (this.glyArea || (this.glyArea = []))[g] = r.value.area || 0.3;
				for (let i = 0; i < N; i++) { data[i * 4] = 0; data[i * 4 + 1] = 0; data[i * 4 + 2] = 0; data[i * 4 + 3] = -1; }
				let base = 0;
				for (const [grp, slot] of [[A, 0], [B, 2]]) {
					const M = grp.length; let cx = 0, cy = 0;
					for (let k = 0; k < M; k++) { cx += pts[(base + k) * 2]; cy += pts[(base + k) * 2 + 1]; }
					cx /= M; cy /= M;
					const BK = 4096, cnt = new Uint32Array(BK + 1), bk = new Uint16Array(M);
					for (let k = 0; k < M; k++) { const q = base + k; const an = Math.atan2(pts[q * 2 + 1] - cy, pts[q * 2] - cx); const b2 = Math.min(BK - 1, Math.floor((an + Math.PI) / (2 * Math.PI) * BK)); bk[k] = b2; cnt[b2 + 1]++; }
					for (let b2 = 0; b2 < BK; b2++) cnt[b2 + 1] += cnt[b2];
					const ord = new Uint32Array(M); for (let k = 0; k < M; k++) ord[cnt[bk[k]]++] = base + k;
					for (let k = 0; k < M; k++) { const i = grp[k], q = ord[k], j = i * 4; data[j] = pts[q * 2]; data[j + 1] = pts[q * 2 + 1]; data[j + 2] = -0.035 * Math.floor(this.hk[i] * 4) + (SEED[i] - 0.5) * 0.01; /* 纵深分四层：笔画有厚度，转动时看得出立体 */ data[j + 3] = (edge[q] ? 1 : 0) + slot; }
					base += M; yield;
				}
				gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.glyT); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, g, this.S, this.S, 1, gl.RGBA, gl.FLOAT, data); gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
				this.glyReady = g + 1; yield;
			}
		}
		// 换到数字 n（最后一分钟每秒调一次）：只算两组粒子各自的位置、大小、用哪一层，变了的那组走一次散开再凝聚
		digit(n, L) {
			if (this.glyReady < 10) { if (!this.glyGen) this.glyGen = this.glyphJob(); while (!this.glyGen.next().done); } // 刚好直接跳进最后一分钟、还没算完：一次算完（只会发生一次）
			const two = n >= 10, narrow = this.A < 1;
			let h = two ? L.hGather : L.hFinal; const cy = two ? L.cyGather : L.cyFinal;
			const asp = two ? 600 / 450 : 540 / 450, maxW = this.A * 2 * (L.wFrac || 0.86);
			if (h * asp > maxW) h = maxW / asp;
			const adv = this.glyAdv || 0.26;
			const oA = two ? [-adv / 2 * h, cy, h, Math.floor(n / 10)] : [0, cy, h, n], oB = two ? [adv / 2 * h, cy, h, n % 10] : [0, cy, h, n];
			const same = (x, y) => x && x.every((v, k) => Math.abs(v - y[k]) < 1e-6);
			// 每组粒子的亮度系数：字形面积 × 字高²，相对于两位数时一个平均数字；一位数时两组叠在同一个字上，各减半
			const ar = this.glyArea || [], mean = ar.length ? ar.reduce((x, y) => x + y, 0) / ar.length : 0.3, hG = Math.min(L.hGather, maxW / (600 / 450));
			const fz = (o) => Math.max(0.25, Math.min(4, (ar[o[3]] || mean) * o[2] * o[2] / (0.15 * hG * hG) * (two ? 1 : 0.5)));
			const fac = [fz(oA), fz(oB)];
			const D = this.dig;
			if (!D) {
				this.snapTargets(); // 从眼下的形状出发
				this.dig = { fromTex: true, chA: true, chB: true, oA, oB, oA0: oA, oB0: oB, t0: this.t, fac, fac0: fac };
				this.lastShape = "digit"; this.idle = false; this.textBox = null; this.center = [0, cy];
				this.style = "digit"; this.swirl = 0; this.transitTurb = 0; this.ramp = 0.05; this.kK = 900; this.kDamp = 58; this.blend = 0; // 弹簧很紧：粒子几乎贴着算好的弧线走，凝聚时不拖尾、不发糊
				this.turbBase = 0;
				return;
			}
			if (D.t0 > this.t - 0.62 && D.fromTex) { /* 上一次还在从别的形状过来：等它走完再换（只在刚进最后一分钟时） */ }
			this.dig = { fromTex: false, chA: !same(D.oA, oA), chB: !same(D.oB, oB), oA, oB, oA0: D.oA, oB0: D.oB, t0: this.t, fac, fac0: D.fac };
			this.center = [0, cy];
		}

		render() {
			const gl = this.gl;
			gl.viewport(0, 0, this.cv.width, this.cv.height);
			gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
			// 拖尾：上一帧按比例淡掉
			gl.enable(gl.BLEND); gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
			gl.useProgram(this.pFade.p); gl.uniform1f(this.pFade.u.uA, this.quiet ? 1 : this.fade); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
			gl.disableVertexAttribArray(0);
			// 加色发光
			gl.blendFunc(gl.ONE, gl.ONE);
			const P = this.pDraw; gl.useProgram(P.p);
			this.bindTex(P, { uPos: this.posT[this.cur], uVel: this.velT[this.cur], uAttr: this.attrT, uCol: this.colT, uColPrev: this.colPrevT });
			gl.uniform1i(P.u.uS, this.S); gl.uniform1f(P.u.uT, this.t); gl.uniform1f(P.u.uMix, smooth(this.mixT));
			gl.uniform1f(P.u.uPx, (this.pxPerUnit / this.dpr) * 0.0058 * this.dpr); gl.uniform1f(P.u.uA, this.A);
			const small = this.S <= 256;
			gl.uniform1f(P.u.uAlpha, (small ? 0.075 : 0.03) * (this.quiet ? 1.9 : 1) * (this.drawN < this.N ? this.N / this.drawN : 1)); gl.uniform1f(P.u.uBoost, this.boost); gl.uniform1f(P.u.uSize, this.sizeMul);
			gl.uniform1f(P.u.uYaw, this.yaw); gl.uniform1f(P.u.uPitch, this.pitch); gl.uniform1f(P.u.uTw, this.mood.tw || 0.15); gl.uniform1f(P.u.uWave, this.idle ? 0 : 1);
			gl.uniform1f(P.u.uShellFrac, this.shellFrac); gl.uniform1f(P.u.uVelGlow, small ? 2.2 : 4.5); gl.uniform1f(P.u.uFwScale, Math.max(0.62, Math.min(1, this.A * 0.9))); gl.uniform1f(P.u.uFwAlpha, small ? 0.5 : 0.5); gl.uniform1f(P.u.uRain, (this.rain || 0) * (small ? 0.45 : 1)); gl.uniform1f(P.u.uNsh, 12); gl.uniform1f(P.u.uEdge, this.textBox ? 0.15 : 0.6); const tb = this.textBox && this.t > this.textBox.at ? this.textBox : null; gl.uniform4f(P.u.uTextBox, tb ? tb.x : 0, tb ? tb.y : 0, tb ? tb.w : 0, tb ? tb.h : 0); gl.uniform1f(P.u.uAnyRes, this.anyRes ? 1 : 0); gl.uniform3f(P.u.uCenter, this.center[0], this.center[1], 0);
			gl.uniform4fv(P.u.uSh, this.shells); gl.uniform3fv(P.u.uShC, this.shellC);
			const rim = this.rimGPU || [1, 0.7, 0.32]; gl.uniform3f(P.u.uRim, rim[0], rim[1], rim[2]); gl.uniform1f(P.u.uRimOn, this.dig ? 1 : 0);
			gl.uniform1f(P.u.uRimAmt, 0); // 数字不再给边描深一圈：内轮廓（4 的横杠、8 和 9 的中间）会被描成红褐色的点和“裂缝”
			if (this.dig) gl.uniform1f(P.u.uVelGlow, 0); // 数字换秒时不按速度加亮：飞得快的粒子不会糊成发白的光团
			gl.uniform1f(P.u.uHalo, 0); gl.drawArrays(gl.POINTS, 0, this.drawN);
			if (!this.noHalo) { gl.uniform1f(P.u.uHalo, 1); gl.drawArrays(gl.POINTS, 0, Math.min(this.drawN, this.N >> 2)); }
		}

		// 自动降档：连续掉帧就减粒子、关光晕、降分辨率；还不行就告诉外面退回旧版
		// 画质只定一次：开头跳过 1 秒热身，再量 2.5 秒；慢就一次降到位（太慢直接换旧版），之后不再变，粒子数不会一会儿多一会儿少
		watch(dt) {
			if (this.tierSet) return;
			this.fpsWarm = (this.fpsWarm || 0) + dt; if (this.fpsWarm < 1) return;
			this.fpsAcc = (this.fpsAcc || 0) + dt; this.fpsN = (this.fpsN || 0) + 1;
			if (this.fpsAcc < 2.5) return;
			const avg = this.fpsAcc / this.fpsN; this.tierSet = true;
			if (avg > 0.045 && this.onTooSlow) { this.onTooSlow(); return; }
			if (avg > 0.021) { this.noHalo = true; this.drawN = Math.floor(this.N * (avg > 0.03 ? 0.4 : 0.6)); }
		}
		start(onFrame) {
			let last = performance.now();
			const loop = (now) => {
				const dt = (now - last) / 1000; last = now;
				if (!document.hidden) { if (onFrame) onFrame(dt); this.step(dt); this.render(); this.watch(dt); }
				this.raf = requestAnimationFrame(loop);
			};
			this.raf = requestAnimationFrame(loop);
		}
		stop() { cancelAnimationFrame(this.raf); }
	}
	window.CDField2 = Field;
})();
