// 背景の茨と灰。茨は白黒コピーで刷ったように描く。
// 茨の形は滑らかに動かし、刷る段階（読み取りのぼけ → トナーが乗るかの閾値）で崩す。
// 1回刷った紙を数フレーム見せてから次を刷り、刷る間隔は動きが速いほど短くする。

const COPY = {
  blur: 1.2,       // 読み取りのぼけ（px）
  density: .7,     // 濃度。上げるとトナーが乗りやすく、線が太り潰れる
  grain: .35,      // トナーの乗りむら
  holdSlow: .1,    // 静かなときに1枚を見せる秒数
  holdFast: .05,   // 速く動いているときに1枚を見せる秒数
  jitter: .3,      // 紙送りのずれ（px）
};
// 範囲は [最小, 最大] で、その間から乱数で選ぶ
const VINE = {
  spacing: 220,         // 根の間隔（px）。画面幅をこれで割った数だけ生やす
  minCount: 4,          // 根の最少本数
  lenCenter: .3,        // 中央の茨の長さ（画面の高さに対する割合）
  lenEdge: .9,          // 端の茨の長さ。中央は短く端は長くして、本文の背後を空ける
  lenRandom: [.8, 1.2], // 長さのばらつき（倍率）
  rootAngle: .4,        // 根の向きのばらつき（真下からのラジアン）
  width: [5, 9],        // 根元の太さ（px）
  curl: .14,            // 節ごとの曲がりのばらつき（ラジアン）
  hang: .05,            // 真下へ垂れる強さ。枝分かれするたびに半分になる
  depth: 2,             // 枝分かれの深さ。節の数が掛け算で増えるので重さに最も効く
  kids: [1, 3],         // 1本の枝から出る子の枝の数
  kidAt: [.15, .7],     // 子の枝が出る位置（親の長さに対する割合）
  kidLen: [.3, .55],    // 子の枝の長さ（親の長さに対する割合）
  kidAngle: [.5, .95],  // 子の枝の開き（ラジアン）
  thornGap: [2, 5],     // 棘の間隔（節の数）
  thornAngle: [.8, 1.3],// 棘の開き（ラジアン）
};
const MOTION = {
  growSec: 2,           // 伸びきるまでの秒数
  swaySpeed: [.25, .45],// 揺れの速さ
  sway: .012,           // 節ごとの揺れの大きさ（ラジアン）。先端へ積み重なる
  mouseRadius: 150,     // カーソルが影響する範囲（px）
  mouseBend: .06,       // カーソルで曲がる強さ
  spring: 60,           // 弾かれる速さ
  damping: 10,          // 揺れの収まりやすさ
};
const ASH = {
  area: 9000,           // 粒1つあたりの画面の面積（px²）。小さくすると増える
  ember: .05,           // 火の粉になる割合
};
const SETTLE_FRAMES = 20;   // 伸び始める前に続けて滑らかであってほしいコマ数
const SETTLE_TIMEOUT = 4;   // それでも伸び始めるまでの秒数
const INK = "#020406";
const SEG = 12;

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = ([a, b]: number[]) => rand(a, b);
const sign = () => Math.random() < .5 ? 1 : -1;

interface Branch {
  n: number;
  rel: number[];
  w0: number;
  hang: number;
  bend: Float32Array;
  bendV: Float32Array;
  thorns: { i: number, side: number, angle: number }[];
  kids: { at: number, da: number, br: Branch }[];
}

interface Vine {
  x: number;
  a0: number;
  phase: number;
  speed: number;
  br: Branch;
}

// 曲がり方だけを持たせ、垂れ下がる力は描画時に絶対角へかける
function makeBranch(len: number, w0: number, depth: number, hang: number): Branch {
  const n = Math.round(len / SEG);
  const br: Branch = {
    n, w0, hang,
    rel: Array.from({ length: n }, () => rand(-VINE.curl, VINE.curl)),
    bend: new Float32Array(n),
    bendV: new Float32Array(n),
    thorns: [],
    kids: [],
  };
  for (let i = 3; i < n - 2; i += Math.round(pick(VINE.thornGap))) {
    br.thorns.push({ i, side: sign(), angle: pick(VINE.thornAngle) });
  }
  if (depth > 0) {
    const k = Math.round(pick(VINE.kids));
    for (let j = 0; j < k; j++) {
      const at = Math.round(pick(VINE.kidAt) * n);
      br.kids.push({
        at,
        da: sign() * pick(VINE.kidAngle),
        br: makeBranch(len * pick(VINE.kidLen), w0 * (1 - at / n) * .8, depth - 1, hang * .5),
      });
    }
  }
  return br;
}

function makeVines(w: number, h: number): Vine[] {
  const n = Math.max(VINE.minCount, Math.round(w / VINE.spacing));
  return Array.from({ length: n }, (_, i) => {
    const x = (i + rand(.15, .85)) * w / n;
    const edge = Math.abs(x / w - .5) * 2;
    const len = h * (VINE.lenCenter + (VINE.lenEdge - VINE.lenCenter) * edge) * pick(VINE.lenRandom);
    return {
      x,
      a0: Math.PI / 2 + rand(-VINE.rootAngle, VINE.rootAngle),
      phase: rand(0, Math.PI * 2),
      speed: pick(MOTION.swaySpeed),
      br: makeBranch(len, pick(VINE.width), VINE.depth, VINE.hang),
    };
  });
}

// 刷る処理は全画素にかかるので GPU で行う
const COPY_SHADER = `
precision mediump float;
uniform sampler2D src;
uniform vec2 res;
uniform float seed, density, grain, blur;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 p = gl_FragCoord.xy;
  float c = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    float w = (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0);
    c += texture2D(src, (p + vec2(x, y) * blur) / res).a * w;
  }
  c /= 16.0;
  // むら: 細かい粒と 4px の塊を混ぜる。seed で刷るたびに変える
  vec2 o = vec2(seed * 7.13, seed * 3.71);
  float n = hash(floor(p) + o) * 0.3 + hash(floor(p / 4.0) + o) * 0.7;
  bool ink = c > 0.02 && c + (n - 0.5) * grain > 1.0 - density;
  gl_FragColor = ink ? vec4(2.0, 4.0, 6.0, 255.0) / 255.0 : vec4(0.0);
}`;

interface Copier {
  canvas: HTMLCanvasElement;
  /** reseed が false なら、トナーのむらを前の1枚と同じにする */
  print(src: HTMLCanvasElement, reseed?: boolean): void;
  dispose(): void;
}

function makeCopier(w: number, h: number): Copier | null {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const gl = canvas.getContext("webgl", { premultipliedAlpha: true, preserveDrawingBuffer: true });
  if (!gl) return null;
  const compile = (type: number, source: string) => {
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, source);
    gl.compileShader(s);
    return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
  };
  const vs = compile(gl.VERTEX_SHADER, "attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }");
  const fs = compile(gl.FRAGMENT_SHADER, COPY_SHADER);
  const prog = gl.createProgram();
  if (!vs || !fs || !prog) return null;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  const u = (name: string) => gl.getUniformLocation(prog, name);
  gl.uniform2f(u("res"), w, h);
  gl.uniform1f(u("density"), COPY.density);
  gl.uniform1f(u("grain"), COPY.grain);
  gl.uniform1f(u("blur"), COPY.blur);
  gl.viewport(0, 0, w, h);
  const seed = u("seed");
  return {
    canvas,
    print(src, reseed = true) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      if (reseed) gl.uniform1f(seed, Math.floor(Math.random() * 100));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}

// ぼかした丸のスプライト（shadowBlur より軽い）
function softSprite(color: string, size: number) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, color);
  grad.addColorStop(1, "transparent");
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

interface Ash {
  x: number;
  y: number;
  z: number;
  phase: number;
  freq: number;
  ember: boolean;
}

/** canvas に背景を描き始める。戻り値は止める関数 */
export function startThorns(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d")!;
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const mouse = { x: -9999, y: -9999 };
  const ashSprite = softSprite("rgba(170,175,180,1)", 32);
  const emberSprite = softSprite("rgba(237,81,38,1)", 32);

  let W = 0, H = 0;
  let vines: Vine[] = [];
  let ashes: Ash[] = [];
  let src: HTMLCanvasElement;
  let sg: CanvasRenderingContext2D;
  let copier: Copier | null = null;
  let t0: number | null = null;
  let firstFrame: number | null = null;
  let smoothFrames = 0;
  let nextPrint = 0;
  let jx = 0, jy = 0;

  const spawnAsh = (anywhere: boolean): Ash => ({
    x: rand(0, W),
    y: anywhere ? rand(0, H) : -10,
    z: Math.pow(Math.random(), 1.8),
    phase: rand(0, Math.PI * 2),
    freq: rand(.3, .8),
    ember: Math.random() < ASH.ember,
  });

  const resize = () => {
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    const w = innerWidth;
    // スマホのアドレスバーの出入りで高さだけ変わるたびに茨を作り直さない
    const regrow = w !== W || !vines.length;
    W = w;
    H = Math.max(innerHeight, canvas.clientHeight);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    src = document.createElement("canvas");
    src.width = W;
    src.height = H;
    sg = src.getContext("2d")!;
    copier?.dispose();
    copier = makeCopier(W, H);
    nextPrint = 0;
    if (regrow) {
      vines = makeVines(W, H);
      ashes = Array.from({ length: Math.round(W * H / ASH.area) }, () => spawnAsh(true));
      t0 = null;
    }
  };

  // 形を進め、g があれば描く。戻り値は関節の動きの速さの合計
  const stepBranch = (g: CanvasRenderingContext2D | null, br: Branch, x: number, y: number, ang: number, d0: number, v: Vine, t: number, dt: number, grow: number): number => {
    let motion = 0;
    const pts: [number, number, number][] = [[x, y, ang]];
    for (let i = 0; i < br.n; i++) {
      // 伸びている途中の節も伸びた分だけ描く。節単位で出すと 12px ずつ飛んで見える
      const len = Math.min(SEG, grow - (d0 + i * SEG));
      if (len <= 0) break;
      // カーソルから遠ざかる向きへ関節を曲げる。位置を直接押すと線が折れるので角度で曲げ、
      // ばねで追わせて、触れたときにしなり、離れるとゆっくり戻るようにする
      const dx = x - mouse.x, dy = y - mouse.y, d = Math.hypot(dx, dy);
      const r = MOTION.mouseRadius;
      const target = d < r
        ? (Math.cos(ang) * dy - Math.sin(ang) * dx) / (d || 1) * MOTION.mouseBend * Math.pow(1 - d / r, 2)
        : 0;
      br.bendV[i] += ((target - br.bend[i]) * MOTION.spring - br.bendV[i] * MOTION.damping) * dt;
      br.bend[i] += br.bendV[i] * dt;
      motion += Math.abs(br.bendV[i]);
      // 根元から先へ位相をずらし、先端ほど大きく揺れる
      ang += br.rel[i] + (Math.PI / 2 - ang) * br.hang + Math.sin(t * v.speed + v.phase - i * .12) * MOTION.sway + br.bend[i];
      x += Math.cos(ang) * len;
      y += Math.sin(ang) * len;
      pts.push([x, y, ang]);
      if (len < SEG) break;
    }
    if (g) {
      const width = (i: number) => br.w0 * (1 - i / br.n) + .5;
      for (let i = 1; i < pts.length; i++) {
        g.lineWidth = width(i);
        g.beginPath();
        g.moveTo(pts[i - 1][0], pts[i - 1][1]);
        g.lineTo(pts[i][0], pts[i][1]);
        g.stroke();
      }
      g.beginPath();
      for (const th of br.thorns) {
        const p = pts[th.i];
        if (!p) break;
        const w = width(th.i), ta = p[2] + th.side * th.angle, tl = w * 1.6 + 4;
        const nx = Math.cos(p[2]) * w * .7, ny = Math.sin(p[2]) * w * .7;
        g.moveTo(p[0] - nx, p[1] - ny);
        g.lineTo(p[0] + Math.cos(ta) * tl, p[1] + Math.sin(ta) * tl);
        g.lineTo(p[0] + nx, p[1] + ny);
      }
      g.fill();
    }
    for (const k of br.kids) {
      const p = pts[k.at];
      if (!p) continue;
      motion += stepBranch(g, k.br, p[0], p[1], p[2] + k.da, d0 + k.at * SEG, v, t, dt, grow);
    }
    return motion;
  };

  const drawVines = (t: number, dt: number) => {
    // 読み込み直後はページの準備でメインスレッドが数百 ms 単位で止まり、伸びる途中が飛んでしまう。
    // コマが滑らかに続くようになってから伸ばし始める（遅い端末で待ち続けないよう上限を設ける）
    if (t0 === null) {
      if (firstFrame === null) firstFrame = t;
      const settled = document.readyState === "complete" && smoothFrames >= SETTLE_FRAMES;
      if (reduceMotion || settled || t - firstFrame > SETTLE_TIMEOUT) t0 = t;
      else return;
    }
    // 最初に勢いよく伸び、最後はゆっくり止まる
    const p = reduceMotion ? 1 : Math.min(1, (t - t0) / MOTION.growSec);
    // 伸びきった後は上限を外し、VINE で長くしても先が切れないようにする
    const grow = p < 1 ? H * 1.5 * (1 - Math.pow(1 - p, 3)) : Infinity;
    // 伸びている間は1コマの変化が大きく、間を空けて刷るとコマ落ちに見えるので毎フレーム刷る
    const printing = !copier || t >= nextPrint || p < 1;
    const g = printing ? (copier ? sg : ctx) : null;
    if (g) {
      if (g === sg) g.clearRect(0, 0, W, H);
      g.strokeStyle = g.fillStyle = INK;
      g.lineCap = "round";
    }
    let motion = 0;
    for (const v of vines) motion += stepBranch(g, v.br, v.x, -10, v.a0, 0, v, t, dt, grow);
    if (!copier) return;
    if (printing) {
      // 伸びている先端は細く、トナーが乗るかの境目にある。むらを刷るたびに変えると先端が出たり消えたりして、
      // 見た目の長さが前後に行き来してカクつく。伸びている間はむらと紙の位置を固定する
      const growing = p < 1;
      copier.print(src, !growing);
      if (!growing) {
        jx = rand(-1, 1) * COPY.jitter;
        jy = rand(-1, 1) * COPY.jitter;
      }
      // 伸びている途中やカーソルで弾かれたときは細かく刷り、静かなときは長く止める
      const fast = Math.min(1, (p < 1 ? 1 : 0) + motion / 3);
      nextPrint = t + COPY.holdSlow + (COPY.holdFast - COPY.holdSlow) * fast;
    }
    ctx.drawImage(copier.canvas, jx, jy, W, H);
  };

  const drawAsh = (t: number, dt: number) => {
    for (const a of ashes) {
      a.y += (8 + a.z * 26) * dt;
      a.x += (Math.sin(t * a.freq + a.phase) * (6 + a.z * 12) + 4) * dt;
      if (a.y > H + 10 || a.x > W + 10) Object.assign(a, spawnAsh(false));
      const size = .8 + a.z * a.z * 5;
      if (a.ember) {
        ctx.globalAlpha = (.3 + .5 * a.z) * (.6 + .4 * Math.sin(t * 3 + a.phase));
        ctx.drawImage(emberSprite, a.x - size * 1.5, a.y - size * 1.5, size * 3, size * 3);
      } else {
        ctx.globalAlpha = .1 + a.z * .4;
        ctx.drawImage(ashSprite, a.x - size, a.y - size, size * 2, size * 2);
      }
    }
    ctx.globalAlpha = 1;
  };

  let raf = 0;
  let last = performance.now();
  const frame = (now: number) => {
    smoothFrames = now - last < 25 ? smoothFrames + 1 : 0;
    const dt = Math.min(.05, (now - last) / 1000);
    last = now;
    const t = now / 1000;
    ctx.clearRect(0, 0, W, H);
    drawVines(t, dt);
    drawAsh(t, dt);
    if (!reduceMotion) raf = requestAnimationFrame(frame);
  };

  const onPointer = (e: PointerEvent) => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
  };
  const onPointerEnd = () => {
    mouse.x = mouse.y = -9999;
  };
  // 指はカーソルと違って画面に残らないので、離したら影響を消す
  const onPointerUp = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") onPointerEnd();
  };
  const onResize = () => {
    resize();
    if (reduceMotion) frame(performance.now());
  };

  resize();
  addEventListener("resize", onResize);
  addEventListener("pointermove", onPointer);
  addEventListener("pointerdown", onPointer);
  document.documentElement.addEventListener("pointerleave", onPointerEnd);
  addEventListener("pointerup", onPointerUp);
  addEventListener("pointercancel", onPointerUp);
  raf = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(raf);
    removeEventListener("resize", onResize);
    removeEventListener("pointermove", onPointer);
    removeEventListener("pointerdown", onPointer);
    removeEventListener("pointerup", onPointerUp);
    removeEventListener("pointercancel", onPointerUp);
    document.documentElement.removeEventListener("pointerleave", onPointerEnd);
    copier?.dispose();
  };
}
