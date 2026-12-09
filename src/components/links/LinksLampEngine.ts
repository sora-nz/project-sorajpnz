import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { Locale } from '../../lib/content';
import { buildSoraWorld } from './LinksSoraWorld';

export type LampCategoryKey = 'videos' | 'tools' | 'notes';
export type LampSheetCategory = LampCategoryKey | 'all';

export interface LampEngineRefs {
  canvas: HTMLCanvasElement;
  fxCanvas: HTMLCanvasElement;
  gateEl: HTMLButtonElement | null;
  readEl: HTMLDivElement | null;
  meterEl: HTMLDivElement | null;
  meterNameEl: HTMLSpanElement | null;
  meterBarEl: HTMLElement | null;
  dialogEl: HTMLElement | null;
  headerEl: HTMLElement | null;
}

export interface LampEngineCallbacks {
  onPrepareCategory: (category: LampSheetCategory) => void;
  onDialogState: (state: { framed: boolean; open: boolean }) => void;
  onHudHidden: (hidden: boolean) => void;
  onGatePhase: (phase: 'hidden' | 'ready' | 'leaving' | 'gone') => void;
  onTipDimmed: () => void;
  onSoundChange: (soundOn: boolean) => void;
  onFallbackMode: () => void;
}

export interface LampEngineController {
  enterFromGate: () => void;
  openCategory: (category: LampSheetCategory) => void;
  closeSheet: () => void;
  toggleSound: () => void;
  setLocale: (locale: Locale) => void;
  destroy: () => void;
}

type Vec3Tuple = [number, number, number];

interface SliceSegment {
  x: number;
  y: number;
  w: number;
  row: number;
}

interface SlicedWordData {
  segs: SliceSegment[];
  w: number;
  h: number;
  th: number;
}

interface InstancedWordMesh {
  sl: SlicedWordData;
  mesh: THREE.InstancedMesh;
  mat: THREE.ShaderMaterial;
  rowOff: Float32Array;
}

interface WallWord extends InstancedWordMesh {
  key: LampCategoryKey;
  label: string;
  x: number;
  y: number;
  cap: number;
  bang: InstancedWordMesh;
  hit: THREE.Mesh;
  charge: number;
  armed: boolean;
  lit: number;
  mode: 'idle' | 'startle' | 'land';
  t: number;
  jump: number;
  stretch: number;
  sx: number;
  sy: number;
  bangS: number;
  vx: number;
  vy: number;
  bump: number;
  slow: number;
}

interface FlyBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface FlyPair {
  from: FlyBox;
  to: FlyBox & { a: number };
  delay: number;
  arc: number;
}

const SOUND_STORAGE_KEY = 'sorajpnz-links-snd';
const BGM_URL = '/assets/links/bgm.m4a';

export function createLinksLampEngine(
  refs: LampEngineRefs,
  callbacks: LampEngineCallbacks,
  options: { locale: Locale; logoMarkUrl: string }
): LampEngineController {
  let currentLocale = options.locale;
  let disposed = false;

  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const A = (a: Vec3Tuple) => new THREE.Vector3(a[0], a[1], a[2]);
  const sub = (a: Vec3Tuple, b: Vec3Tuple): Vec3Tuple => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a: Vec3Tuple, b: Vec3Tuple) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const len = (a: Vec3Tuple) => Math.hypot(a[0], a[1], a[2]);
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);
  const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
  const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ================= 音（BGM + Web Audio 合成効果音） =================
  let AC: AudioContext | null = null;
  let master: GainNode | null = null;
  let soundOn = true;
  try {
    soundOn = window.localStorage.getItem(SOUND_STORAGE_KEY) !== '0';
  } catch {
    soundOn = true;
  }
  callbacks.onSoundChange(soundOn);

  const BUF: Partial<Record<'click' | 'static' | 'startle' | 'bgm', AudioBuffer>> = {};
  const lastT: Record<string, number> = {};
  const bgmBytesPromise: Promise<ArrayBuffer | null> = window
    .fetch(BGM_URL)
    .then((r) => (r.ok ? r.arrayBuffer() : null))
    .catch(() => null);

  function buildProceduralBuffers(ctx: AudioContext) {
    const sr = ctx.sampleRate;

    // click: 基音 約1029Hz の短いメカニカル・パルス（五音音階 KEY と完全調和）
    const clickLen = Math.floor(sr * 0.048);
    const clickBuf = ctx.createBuffer(1, clickLen, sr);
    const cd = clickBuf.getChannelData(0);
    for (let i = 0; i < clickLen; i++) {
      const t = i / sr;
      const env = Math.exp(-t * 96);
      const tone = Math.sin(2 * Math.PI * 1029 * t) * 0.72 + Math.sin(2 * Math.PI * 2058 * t) * 0.28;
      const transient = t < 0.002 ? (Math.random() * 2 - 1) * 0.35 : 0;
      cd[i] = (tone + transient) * env * 0.55;
    }
    BUF.click = clickBuf;

    // static: 電気のまたたき・シート展開ノイズ
    const staticLen = Math.floor(sr * 0.36);
    const staticBuf = ctx.createBuffer(1, staticLen, sr);
    const sd = staticBuf.getChannelData(0);
    let lp = 0;
    for (let i = 0; i < staticLen; i++) {
      const white = Math.random() * 2 - 1;
      lp = lp * 0.62 + white * 0.38;
      sd[i] = (white * 0.45 + lp * 0.55) * 0.45;
    }
    BUF.static = staticBuf;

    // startle: C#2(69.3Hz) + G#2(103.8Hz) + C#4(277.2Hz) の短い驚き和音
    const stLen = Math.floor(sr * 0.32);
    const stBuf = ctx.createBuffer(1, stLen, sr);
    const std = stBuf.getChannelData(0);
    for (let i = 0; i < stLen; i++) {
      const t = i / sr;
      const attack = Math.min(1, t / 0.008);
      const decay = Math.exp(-t * 11.5);
      const bend = 1 + 0.14 * Math.exp(-t * 38);
      const sig =
        Math.sin(2 * Math.PI * 69.3 * bend * t) * 0.52 +
        Math.sin(2 * Math.PI * 103.83 * bend * t) * 0.32 +
        Math.sin(2 * Math.PI * 277.18 * bend * t) * 0.22;
      std[i] = sig * attack * decay * 0.65;
    }
    BUF.startle = stBuf;
  }

  const BGM_VOL = 0.26;
  let bgmSrc: AudioBufferSourceNode | null = null;
  let bgmGain: GainNode | null = null;
  let keepSrc: AudioBufferSourceNode | null = null;
  let bgmWanted = false;
  let audioInitializing = false;

  function startBgm() {
    if (disposed || bgmSrc || !bgmWanted || !AC || !master || !BUF.bgm) return;
    const t0 = AC.currentTime + 0.06;
    bgmGain = AC.createGain();
    bgmGain.gain.value = 0;
    bgmGain.gain.setValueAtTime(0, t0);
    bgmGain.gain.linearRampToValueAtTime(BGM_VOL, t0 + 1.2);
    bgmGain.connect(master);
    bgmSrc = AC.createBufferSource();
    bgmSrc.buffer = BUF.bgm;
    bgmSrc.loop = true;
    bgmSrc.connect(bgmGain);
    bgmSrc.start(t0);
  }

  async function initAudio() {
    if (disposed) return;
    if (AC) {
      if (AC.state === 'suspended') {
        void AC.resume().catch(() => {});
      }
      startBgm();
      return;
    }
    if (audioInitializing) return;
    audioInitializing = true;
    try {
      const Ctx =
        window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      AC = new Ctx();
      master = AC.createGain();
      master.gain.value = soundOn ? 0.8 : 0;
      master.connect(AC.destination);

      keepSrc = AC.createBufferSource();
      keepSrc.buffer = AC.createBuffer(1, AC.sampleRate, AC.sampleRate);
      keepSrc.loop = true;
      keepSrc.connect(AC.destination);
      keepSrc.start();

      buildProceduralBuffers(AC);

      const raw = await bgmBytesPromise;
      if (raw && AC && !disposed) {
        try {
          BUF.bgm = await AC.decodeAudioData(raw.slice(0));
        } catch {
          // ignore decode issues on unsupported codecs
        }
      }
      startBgm();
    } finally {
      audioInitializing = false;
    }
  }

  const KEY = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24].map((st) => 1.068 * Math.pow(2, st / 12));
  const keyPick = () => KEY[5 + ((Math.random() * 4) | 0)];

  function sfx(n: 'click' | 'static' | 'startle', vol = 1, rate = 1, gap = 0.02, when = 0) {
    if (!AC || !master || !BUF[n] || !soundOn || disposed) return;
    const now = AC.currentTime;
    if (!when) {
      if (lastT[n] && now - lastT[n] < gap) return;
      lastT[n] = now;
    }
    const src = AC.createBufferSource();
    src.buffer = BUF[n] ?? null;
    src.playbackRate.value = rate;
    const g = AC.createGain();
    g.gain.value = vol;
    src.connect(g);
    g.connect(master);
    src.start(now + when);
  }

  function buzz(vol: number, dur: number) {
    if (!AC || !master || !BUF.static || !soundOn || disposed) return;
    const now = AC.currentTime;
    const n = Math.max(4, Math.round(dur * 200));
    const curve = new Float32Array(n + 1);
    for (let i = 0; i <= n; i++) {
      curve[i] = (i % 2 ? 0.2 : 1) * vol * Math.min(1, (n - i) / 3);
    }
    curve[n] = 0;
    const src = AC.createBufferSource();
    src.buffer = BUF.static;
    src.playbackRate.value = 0.85;
    const g = AC.createGain();
    g.gain.value = 0;
    g.gain.setValueCurveAtTime(curve, now + 0.005, dur);
    src.connect(g);
    g.connect(master);
    src.start(now, Math.random() * 0.15);
    src.stop(now + dur + 0.05);
  }

  // ================= WebGL 初期化（非対応環境はフォールバック） =================
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: refs.canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
  } catch {
    callbacks.onFallbackMode();
    return {
      enterFromGate: () => {},
      openCategory: (c) => callbacks.onPrepareCategory(c),
      closeSheet: () => {},
      toggleSound: () => {},
      setLocale: (l) => {
        currentLocale = l;
      },
      destroy: () => {
        disposed = true;
      }
    };
  }

  // ================= 部屋と照明パラメータ =================
  const W = 5;
  const D = 5;
  const H = 4.4;
  const X0 = -W / 2;
  const X1 = W / 2;
  const Z0 = -D / 2;
  const Z1 = D / 2;
  const HEAD: Vec3Tuple = [0, 1.45, 0];
  const BEAM = 0.34;
  const BEAM_COS = Math.cos(BEAM * 0.95);

  function beamHit(dir: Vec3Tuple) {
    let t = 1e9;
    let face = 'B';
    const loArr: Vec3Tuple = [X0, 0, Z0];
    const hiArr: Vec3Tuple = [X1, H, Z1];
    const faces = [
      ['L', 'R'],
      ['F', 'C'],
      ['B', 'N']
    ] as const;
    for (let k = 0; k < 3; k++) {
      if (Math.abs(dir[k]) < 1e-9) continue;
      const tt = ((dir[k] > 0 ? hiArr[k] : loArr[k]) - HEAD[k]) / dir[k];
      if (tt > 0 && tt < t) {
        t = tt;
        face = faces[k][dir[k] > 0 ? 1 : 0];
      }
    }
    const p: Vec3Tuple = [HEAD[0] + dir[0] * t, HEAD[1] + dir[1] * t, HEAD[2] + dir[2] * t];
    return { p, face };
  }

  type LampTarget =
    | WallWord
    | { kind: 'welcome'; x: number; y: number }
    | { kind: 'home'; yaw: number; pitch: number; y0: number; p0: number; t: number }
    | null;

  const lamp: { yaw: number; pitch: number; dir: Vec3Tuple; target: LampTarget } = {
    yaw: Math.PI,
    pitch: -0.62,
    dir: [0, 0, -1],
    target: null
  };
  const aimAt = (yw: number, pt: number): Vec3Tuple => {
    const c = Math.cos(pt);
    return [c * Math.sin(yw), Math.sin(pt), c * Math.cos(yw)];
  };
  function updDir() {
    lamp.dir = aimAt(lamp.yaw, lamp.pitch);
  }
  const LAMP_HOME = { kind: 'home' as const, yaw: lamp.yaw, pitch: lamp.pitch, y0: lamp.yaw, p0: lamp.pitch, t: 0 };
  function isLit(p: Vec3Tuple) {
    const v = sub(p, HEAD);
    return dot(v, lamp.dir) / len(v) >= BEAM_COS;
  }

  const DPR = Math.min(window.devicePixelRatio || 1, 1.75);
  renderer.setPixelRatio(DPR);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#000000');
  const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 120);
  const camBase = V();
  const camLook = V(0, H * 0.5, 0);
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.7, 0.45, 0.72);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  const U = {
    head: { value: A(HEAD) },
    dir: { value: V(0, 0, -1) },
    cosB: { value: BEAM_COS },
    time: { value: 0 },
    boot: { value: 0 },
    on: { value: 0 }
  };

  const disposableTextures: THREE.Texture[] = [];
  const disposableGeometries: THREE.BufferGeometry[] = [];
  const disposableMaterials: THREE.Material[] = [];
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    disposableTextures.push(t);
    return t;
  };
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMaterials.push(m);
    return m;
  };

  // ================= SoraJPNZ ロゴ壁画テクスチャ（白背景透過＋暗部補正＋設計図リング） =================
  const logoCv = document.createElement('canvas');
  logoCv.width = 1280;
  logoCv.height = 1280;
  const logoTex = trackTex(new THREE.CanvasTexture(logoCv));
  logoTex.colorSpace = THREE.SRGBColorSpace;
  logoTex.anisotropy = 4;

  function drawBlueprintRings(g: CanvasRenderingContext2D, size: number) {
    const c = size / 2;
    g.save();
    g.translate(c, c);
    g.strokeStyle = 'rgba(220, 232, 242, 0.55)';
    g.lineWidth = 1.8;
    g.beginPath();
    g.arc(0, 0, c * 0.84, 0, Math.PI * 2);
    g.stroke();

    g.strokeStyle = 'rgba(220, 232, 242, 0.32)';
    g.lineWidth = 1.2;
    g.setLineDash([6, 8]);
    g.beginPath();
    g.arc(0, 0, c * 0.91, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);

    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      const major = i % 6 === 0;
      const r0 = c * 0.84;
      const r1 = r0 + (major ? 18 : 8);
      g.strokeStyle = major ? 'rgba(235, 242, 248, 0.65)' : 'rgba(220, 232, 242, 0.28)';
      g.lineWidth = major ? 2 : 1;
      g.beginPath();
      g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
      g.stroke();
    }
    // Crosshair cardinal ticks
    for (const a of [0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2]) {
      g.strokeStyle = 'rgba(240, 246, 252, 0.72)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(Math.cos(a) * (c * 0.93), Math.sin(a) * (c * 0.93));
      g.lineTo(Math.cos(a) * (c * 0.985), Math.sin(a) * (c * 0.985));
      g.stroke();
    }
    g.restore();
  }

  function loadLogoArtwork(url: string) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (disposed) return;
      const srcCv = document.createElement('canvas');
      srcCv.width = img.naturalWidth || 512;
      srcCv.height = img.naturalHeight || 512;
      const sg = srcCv.getContext('2d');
      if (!sg) return;
      sg.drawImage(img, 0, 0);
      const sd = sg.getImageData(0, 0, srcCv.width, srcCv.height).data;

      let minX = srcCv.width;
      let maxX = 0;
      let minY = srcCv.height;
      let maxY = 0;
      for (let y = 0; y < srcCv.height; y++) {
        for (let x = 0; x < srcCv.width; x++) {
          const idx = (y * srcCv.width + x) * 4;
          const r = sd[idx];
          const g = sd[idx + 1];
          const b = sd[idx + 2];
          const a = sd[idx + 3];
          if (a > 24 && (r < 244 || g < 244 || b < 244)) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX <= minX || maxY <= minY) return;

      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      const side = Math.max(bw, bh);
      const pad = Math.round(side * 0.24);
      const S = logoCv.width;
      const dstG = logoCv.getContext('2d');
      if (!dstG) return;
      dstG.clearRect(0, 0, S, S);

      const scale = S / (side + pad * 2);
      const dx = (S - bw * scale) * 0.5;
      const dy = (S - bh * scale) * 0.5;
      dstG.drawImage(srcCv, minX, minY, bw, bh, dx, dy, bw * scale, bh * scale);

      const imgData = dstG.getImageData(0, 0, S, S);
      const px = imgData.data;
      for (let i = 0; i < px.length; i += 4) {
        const a0 = px[i + 3] / 255;
        if (a0 < 0.02) {
          px[i + 3] = 0;
          continue;
        }
        const r = px[i];
        const g = px[i + 1];
        const b = px[i + 2];
        const minCh = Math.min(r, g, b) / 255;
        const keyAlpha = clamp((0.965 - minCh) / 0.14, 0, 1);
        const outA = a0 * keyAlpha;
        if (outA < 0.015) {
          px[i + 3] = 0;
          continue;
        }
        const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        const darkLift = clamp((0.36 - lum) / 0.36, 0, 1);
        px[i] = Math.min(255, Math.round(r + darkLift * 38));
        px[i + 1] = Math.min(255, Math.round(g + darkLift * 76));
        px[i + 2] = Math.min(255, Math.round(b + darkLift * 126));
        px[i + 3] = Math.round(outA * 255);
      }
      dstG.putImageData(imgData, 0, 0);
      drawBlueprintRings(dstG, S);
      logoTex.needsUpdate = true;
    };
    img.src = url;
  }
  loadLogoArtwork(options.logoMarkUrl);

  // ================= 左右壁のSoraJPNZオリジナルイラスト壁画テクスチャ =================
  function loadWallMuralTexture(url: string) {
    const cv = document.createElement('canvas');
    cv.width = 1024;
    cv.height = 1024;
    const initG = cv.getContext('2d');
    if (initG) {
      initG.fillStyle = '#000000';
      initG.fillRect(0, 0, 1024, 1024);
    }
    const tex = trackTex(new THREE.CanvasTexture(cv));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (disposed) return;
      const g = cv.getContext('2d');
      if (!g) return;
      g.fillStyle = '#000000';
      g.fillRect(0, 0, 1024, 1024);
      g.drawImage(img, 0, 0, 1024, 1024);
      tex.needsUpdate = true;
    };
    img.src = url;
    return tex;
  }
  const coastalMuralTex = loadWallMuralTexture('/assets/links/mural-coastal.jpg');
  const dataMuralTex = loadWallMuralTexture('/assets/links/mural-data.jpg');

  // ================= 手前ガラスの隠し文字（THANKS FOR VISITING） =================
  const msgCv = document.createElement('canvas');
  msgCv.width = 2048;
  msgCv.height = Math.round((2048 * H) / W);
  const msgTex = trackTex(new THREE.CanvasTexture(msgCv));
  const blankCanvas = document.createElement('canvas');
  blankCanvas.width = blankCanvas.height = 4;
  const blankTex = trackTex(new THREE.CanvasTexture(blankCanvas));

  function glassStars(g: CanvasRenderingContext2D, k: number) {
    let x = 977;
    const r = () => ((x = (x * 16807) % 2147483647) / 2147483647);
    const X = (s: number) => s * k;
    const Y = (t: number) => (H - t) * k;
    g.save();
    g.lineJoin = 'round';
    g.lineCap = 'round';
    const star5 = (px: number, py: number, R: number) => {
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const rr = i % 2 ? R * 0.42 : R;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        g.lineTo(px + Math.cos(a) * rr, py + Math.sin(a) * rr);
      }
      g.fill();
    };
    const dia = (px: number, py: number, R: number) => {
      g.beginPath();
      g.moveTo(px, py - R);
      g.lineTo(px + R * 0.62, py);
      g.lineTo(px, py + R);
      g.lineTo(px - R * 0.62, py);
      g.fill();
    };
    const spark = (px: number, py: number, R: number) => {
      g.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        g.lineTo(px + Math.cos(a) * R, py + Math.sin(a) * R);
        g.quadraticCurveTo(
          px + Math.cos(a + Math.PI / 4) * R * 0.14,
          py + Math.sin(a + Math.PI / 4) * R * 0.14,
          px + Math.cos(a + Math.PI / 2) * R,
          py + Math.sin(a + Math.PI / 2) * R
        );
      }
      g.fill();
    };
    const shape = (px: number, py: number, R: number) => {
      const p = r();
      if (p < 0.4) star5(px, py, R);
      else if (p < 0.62) dia(px, py, R * 0.9);
      else if (p < 0.88) spark(px, py, R);
      else {
        g.beginPath();
        g.arc(px, py, R * 0.3, 0, 7);
        g.fill();
      }
    };
    const bez = (P: number[][], u: number, i: number) => {
      const q = 1 - u;
      return q * q * q * P[0][i] + 3 * q * q * u * P[1][i] + 3 * q * u * u * P[2][i] + u * u * u * P[3][i];
    };
    const trail = (P: number[][], n: number, wid: number) => {
      for (let i = 0; i < n; i++) {
        const u = r() * 0.55;
        const w = (r() + r() - 1) * wid * (1 - u * 1.4);
        const px = bez(P, u, 0);
        const py = bez(P, u, 1);
        const qx = bez(P, u + 0.01, 0) - px;
        const qy = bez(P, u + 0.01, 1) - py;
        const L = Math.hypot(qx, qy) || 1;
        g.globalAlpha = 0.35 + r() * 0.5;
        shape(X(px - (qy / L) * w), Y(py + (qx / L) * w), (0.01 + r() * 0.018) * k);
      }
      for (let i = 0; i <= 90; i++) {
        const u = 0.45 + (i / 90) * 0.55;
        g.globalAlpha = 0.25 + 0.55 * (i / 90);
        g.beginPath();
        g.arc(X(bez(P, u, 0)), Y(bez(P, u, 1)), 0.008 * k, 0, 7);
        g.fill();
      }
      g.globalAlpha = 0.95;
      dia(X(P[3][0]), Y(P[3][1]), 0.028 * k);
    };
    trail(
      [
        [0, 2.2],
        [0.6, 3.1],
        [3.9, 3.15],
        [4.25, 2.45]
      ],
      150,
      0.08
    );
    trail(
      [
        [5, 2.2],
        [4.4, 1.3],
        [1.0, 1.25],
        [0.75, 2.0]
      ],
      130,
      0.07
    );
    for (let i = 0; i <= 40; i++) {
      const t = 4.4 - (i / 40) * 1.3;
      g.globalAlpha = 0.2 + 0.5 * (i / 40);
      g.beginPath();
      g.arc(X(2.5), Y(t), 0.0075 * k, 0, 7);
      g.fill();
    }
    g.globalAlpha = 1;
    spark(X(2.5), Y(2.98), 0.045 * k);
    g.restore();
  }

  function drawMsg() {
    if (disposed) return;
    const g = msgCv.getContext('2d');
    if (!g) return;
    const k = msgCv.width / W;
    g.clearRect(0, 0, msgCv.width, msgCv.height);
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '500 72px Unbounded, "Arial Black", sans-serif';
    g.fillText('THANKS', msgCv.width / 2, (H - 2.46) * k);
    g.fillText('FOR VISITING', msgCv.width / 2, (H - 2.13) * k);
    g.font = '500 34px Unbounded, sans-serif';
    g.fillText('AUCKLAND · NEW ZEALAND', msgCv.width / 2, (H - 1.78) * k);
    glassStars(g, k);
    msgTex.needsUpdate = true;
  }
  drawMsg();

  // ================= 左右壁・天井の天の川 =================
  function skyTex(sw: number, sh: number, seed: number, P: number[][]) {
    const k = 300;
    const cv = document.createElement('canvas');
    cv.width = Math.round(sw * k);
    cv.height = Math.round(sh * k);
    const g = cv.getContext('2d');
    if (!g) return blankTex;
    let x = seed;
    const r = () => ((x = (x * 16807) % 2147483647) / 2147483647);
    const X = (s: number) => s * k;
    const Y = (t: number) => (sh - t) * k;
    const bez = (u: number, i: number) => {
      const q = 1 - u;
      return q * q * q * P[0][i] + 3 * q * q * u * P[1][i] + 3 * q * u * u * P[2][i] + u * u * u * P[3][i];
    };
    const dbz = (u: number, i: number) => {
      const q = 1 - u;
      return 3 * q * q * (P[1][i] - P[0][i]) + 6 * q * u * (P[2][i] - P[1][i]) + 3 * u * u * (P[3][i] - P[2][i]);
    };
    g.fillStyle = '#000';
    g.fillRect(0, 0, cv.width, cv.height);
    g.fillStyle = '#fff';
    g.strokeStyle = '#fff';
    g.lineJoin = 'round';
    g.lineCap = 'round';
    const star5 = (px: number, py: number, R: number, a: number) => {
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const rr = i % 2 ? R * 0.42 : R;
        const t = a - Math.PI / 2 + (i * Math.PI) / 5;
        g.lineTo(px + Math.cos(t) * rr, py + Math.sin(t) * rr);
      }
      g.closePath();
      g.fill();
    };
    const dia = (px: number, py: number, R: number, a: number) => {
      g.save();
      g.translate(px, py);
      g.rotate(a);
      g.beginPath();
      g.moveTo(0, -R);
      g.lineTo(R * 0.62, 0);
      g.lineTo(0, R);
      g.lineTo(-R * 0.62, 0);
      g.closePath();
      g.fill();
      g.restore();
    };
    const spark = (px: number, py: number, R: number, a: number) => {
      g.save();
      g.translate(px, py);
      g.rotate(a);
      g.beginPath();
      for (let i = 0; i < 4; i++) {
        const t = (i * Math.PI) / 2;
        g.lineTo(Math.cos(t) * R, Math.sin(t) * R);
        g.quadraticCurveTo(
          Math.cos(t + Math.PI / 4) * R * 0.14,
          Math.sin(t + Math.PI / 4) * R * 0.14,
          Math.cos(t + Math.PI / 2) * R,
          Math.sin(t + Math.PI / 2) * R
        );
      }
      g.closePath();
      g.fill();
      g.restore();
    };
    const dotShape = (px: number, py: number, R: number) => {
      g.beginPath();
      g.arc(px, py, R, 0, Math.PI * 2);
      g.fill();
    };
    const arrow = (px: number, py: number, R: number, a: number) => {
      g.save();
      g.translate(px, py);
      g.rotate(a);
      g.lineWidth = R * 0.34;
      g.beginPath();
      g.moveTo(-R * 0.5, -R * 0.75);
      g.lineTo(R * 0.45, 0);
      g.lineTo(-R * 0.5, R * 0.75);
      g.stroke();
      g.restore();
    };
    const shape = (px: number, py: number, R: number) => {
      const p = r();
      g.globalAlpha = 0.45 + r() * 0.55;
      if (p < 0.38) star5(px, py, R, (r() - 0.5) * 0.5);
      else if (p < 0.62) dia(px, py, R * 0.9, (r() - 0.5) * 0.3);
      else if (p < 0.86) spark(px, py, R, (r() - 0.5) * 0.3);
      else dotShape(px, py, R * 0.28);
      g.globalAlpha = 1;
    };
    for (let i = 0, n = Math.round(sw * sh * 6); i < n; i++) {
      shape(r() * cv.width, r() * cv.height, (0.02 + r() * 0.03) * k);
    }
    const N = 360;
    for (let i = 0; i < N; i++) {
      const u = r();
      const w = (r() + r() + r() - 1.5) * 0.42;
      const ds = dbz(u, 0);
      const dt = dbz(u, 1);
      const L = Math.hypot(ds, dt) || 1;
      const s = bez(u, 0) - (dt / L) * w;
      const t = bez(u, 1) + (ds / L) * w;
      shape(X(s), Y(t), (0.022 + r() * 0.045 + (Math.abs(w) < 0.12 ? 0.015 : 0)) * k);
    }
    for (let i = 1; i <= 7; i++) {
      const u = i / 8 + (r() - 0.5) * 0.04;
      const ds = dbz(u, 0);
      const dt = dbz(u, 1);
      const L = Math.hypot(ds, dt) || 1;
      const w = (r() - 0.5) * 0.3;
      g.globalAlpha = 0.85;
      arrow(X(bez(u, 0) - (dt / L) * w), Y(bez(u, 1) + (ds / L) * w), (0.075 + i * 0.006) * k, Math.atan2(-dt, ds));
      g.globalAlpha = 1;
    }
    const de = Math.atan2(-dbz(1, 1), dbz(1, 0));
    const ex = X(bez(0.97, 0));
    const ey = Y(bez(0.97, 1));
    arrow(ex, ey, 0.16 * k, de);
    spark(ex + Math.cos(de + 1.8) * 0.16 * k, ey + Math.sin(de + 1.8) * 0.16 * k, 0.07 * k, 0.2);
    const t = trackTex(new THREE.CanvasTexture(cv));
    t.anisotropy = 4;
    return t;
  }

  // ================= 部屋の壁シェーダー（奥の壁にSoraJPNZロゴ＋左右壁にNZ海辺＆データ壁画） =================
  const wallFrag = `
uniform vec3 head;
uniform vec3 dir;
uniform float cosB;
uniform float time;
uniform vec2 size;
uniform float tone;
uniform float boot;
uniform float on;
uniform sampler2D msg;
uniform sampler2D sky;
uniform sampler2D logo;
uniform float hasLogo;
uniform sampler2D mural;
uniform float hasMural;
varying vec3 wp;
varying vec2 vuv;

float sq(float x){ return x * x; }
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float grid(vec2 p, float s){ vec2 q = p / s; vec2 g = abs(fract(q - 0.5) - 0.5) / fwidth(q); return 1. - min(min(g.x, g.y), 1.); }

void main(){
  vec2 p = vuv * size;
  vec3 v = wp - head;
  float d = length(v);
  float c = dot(v / d, dir);
  float inb = smoothstep(cosB - 0.012, cosB + 0.008, c);
  float fall = 1.7 / (1. + d * d * 0.11);
  float core = smoothstep(cosB, 1., c);
  float major = grid(p, 0.5);
  float minor = grid(p, 0.1);
  vec2 cell = floor(p / 0.1);
  float h = hash(cell);
  float blink = step(0.965, hash(cell + floor(time * (1.5 + h * 3.) + h * 9.)));
  vec2 f = abs(fract(p / 0.1) - 0.5);
  blink *= step(max(f.x, f.y), 0.36);
  float band = exp(-sq((fract(p.y * 0.35 - time * 0.12) - 0.5) * 26.));
  float ring = smoothstep(0.0035, 0., abs(c - cosB));

  float lv = (boot - 2.1) * 3.4;
  float vis = 1. - smoothstep(lv - 0.35, lv, wp.y);
  float sweep = exp(-sq((wp.y - lv) * 9.)) * (1. - step(4.6, lv));

  float row = floor(wp.y * 64.);
  float jit = (fract(sin(row * 91.7 + floor(time * 9.)) * 4375.85) - 0.5) * 0.004 * step(0.92, fract(sin(row * 12.3 + floor(time * 3.)) * 917.1));
  float m = texture2D(msg, vuv + vec2(jit, 0.)).a * step(fract(wp.y * 64.), 0.62);

  float col = (0.006 + major * 0.045 * tone) * vis + sweep * (0.08 + major * 0.7 + minor * 0.2)
    + on * (inb * fall * (0.05 + core * 0.22 + minor * 0.16 + major * 0.55 + blink * 0.6 + band * 0.12 + m * 0.8)
    + ring * 0.9 * fall);

  vec3 st = texture2D(sky, vuv).rgb;
  float tw = 0.75 + 0.25 * sin(time * 2.3 + hash(floor(vuv * 260.)) * 40.);
  col += on * inb * fall * st.r * tw * 0.9;

  vec3 rgb = vec3(col);
  float lscan = 0.82 + 0.18 * step(fract(wp.y * 64.0), 0.62);

  if (hasLogo > 0.5) {
    vec2 luv = vec2((p.x - 2.5) / 2.45 + 0.5, (p.y - 2.56) / 2.45 + 0.5);
    if (luv.x >= 0.0 && luv.x <= 1.0 && luv.y >= 0.0 && luv.y <= 1.0) {
      vec4 lg = texture2D(logo, luv);
      if (lg.a > 0.01) {
        float etch = (0.145 * vis + 0.42 * sweep) * lg.a * lscan;
        rgb += vec3(etch);
        float litStrength = on * inb * clamp(fall * 0.95, 0.0, 1.18) * (0.75 + 0.32 * core) * lscan;
        rgb = mix(rgb, lg.rgb * (0.92 + 0.24 * core) + vec3(minor * 0.08 + ring * 0.45), clamp(lg.a * litStrength, 0.0, 0.95));
      }
    }
  }

  if (hasMural > 0.5) {
    vec2 muv = vec2((p.x - 2.5) / 3.85 + 0.5, (p.y - 2.28) / 3.85 + 0.5);
    if (muv.x >= 0.0 && muv.x <= 1.0 && muv.y >= 0.0 && muv.y <= 1.0) {
      vec3 mc = texture2D(mural, muv).rgb;
      float peak = max(mc.r, max(mc.g, mc.b));
      float mmask = smoothstep(0.045, 0.16, peak);
      // 外縁10%を滑らかにフェードさせ境界線を完全に消す
      vec2 edgeDist = min(muv, 1.0 - muv);
      mmask *= smoothstep(0.0, 0.08, min(edgeDist.x, edgeDist.y));
      if (mmask > 0.005) {
        float mlum = dot(mc, vec3(0.299, 0.587, 0.114));
        // 暗闇では繊細な銀線の建築壁画としてうっすら見え、光を当てると海色・珊瑚色・青緑の本来の色彩が浮かび上がる
        rgb += vec3((0.18 * vis + 0.50 * sweep) * mlum * mmask * lscan);
        float litMural = on * inb * clamp(fall * 0.96, 0.0, 1.2) * (0.76 + 0.34 * core) * lscan;
        rgb += mc * (1.15 * mmask * litMural);
      }
    }
  }

  gl_FragColor = vec4(rgb, 1.);
}`;
  const wallVert = `varying vec3 wp; varying vec2 vuv; void main(){ vuv = uv; vec4 w = modelMatrix * vec4(position, 1.); wp = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

  const wallMat = (
    sw: number,
    sh: number,
    tone = 1,
    tex: THREE.Texture = blankTex,
    sky: THREE.Texture = blankTex,
    withLogo = false,
    muralTex: THREE.Texture | null = null
  ) =>
    trackMat(
      new THREE.ShaderMaterial({
        uniforms: {
          ...U,
          size: { value: new THREE.Vector2(sw, sh) },
          tone: { value: tone },
          msg: { value: tex },
          sky: { value: sky },
          logo: { value: withLogo ? logoTex : blankTex },
          hasLogo: { value: withLogo ? 1 : 0 },
          mural: { value: muralTex ?? blankTex },
          hasMural: { value: muralTex ? 1 : 0 }
        },
        vertexShader: wallVert,
        fragmentShader: wallFrag,
        extensions: { derivatives: true }
      })
    );

  const room = new THREE.Group();
  scene.add(room);
  const addPlane = (w: number, h: number, mat: THREE.Material, f: (m: THREE.Mesh) => void) => {
    const m = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(w, h)), mat);
    f(m);
    room.add(m);
    return m;
  };
  addPlane(W, D, wallMat(W, D, 1.1), (m) => {
    m.rotation.x = -Math.PI / 2;
  });
  addPlane(
    W,
    D,
    wallMat(
      W,
      D,
      0.8,
      blankTex,
      skyTex(W, D, 7, [
        [2.5, 0.2],
        [0.9, 1.6],
        [4.1, 3.0],
        [2.5, 4.9]
      ])
    ),
    (m) => {
      m.rotation.x = Math.PI / 2;
      m.position.y = H;
    }
  );
  // 正面（奥）の壁：SoraJPNZのWebロゴ絵＋設計図リング
  addPlane(W, H, wallMat(W, H, 1, blankTex, blankTex, true, null), (m) => {
    m.position.set(0, H / 2, Z0);
  });
  // 左の壁：NZの海・灯台・ハーバーブリッジ・シルバーファーン・釣りの線画イラスト壁画
  addPlane(
    D,
    H,
    wallMat(
      D,
      H,
      0.9,
      blankTex,
      skyTex(D, H, 31, [
        [4.8, 4.0],
        [3.2, 4.3],
        [1.6, 1.4],
        [0.08, 2.2]
      ]),
      false,
      coastalMuralTex
    ),
    (m) => {
      m.rotation.y = Math.PI / 2;
      m.position.set(X0, H / 2, 0);
    }
  );
  // 右の壁：日本×NZ地形図・コンパス・データグラフ・フィールドノート・コーヒーの線画イラスト壁画
  addPlane(
    D,
    H,
    wallMat(
      D,
      H,
      0.9,
      blankTex,
      skyTex(D, H, 113, [
        [0.2, 4.0],
        [1.8, 4.3],
        [3.4, 1.4],
        [4.92, 2.2]
      ]),
      false,
      dataMuralTex
    ),
    (m) => {
      m.rotation.y = -Math.PI / 2;
      m.position.set(X1, H / 2, 0);
    }
  );

  const boxGeo = trackGeo(new THREE.BoxGeometry(W, H, D));
  const edgesMat = trackMat(new THREE.LineBasicMaterial({ color: '#9a9a9a', transparent: true, opacity: 0 }));
  const edges = new THREE.LineSegments(trackGeo(new THREE.EdgesGeometry(boxGeo)), edgesMat);
  edges.position.y = H / 2;
  room.add(edges);

  // 部屋の外：無限に続く床グリッド＋緩やかな海面等高線の波紋
  const voidMat = trackMat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      extensions: { derivatives: true },
      uniforms: { ...U },
      vertexShader: `varying vec3 wp; void main(){ vec4 w = modelMatrix * vec4(position,1.); wp = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `varying vec3 wp; uniform float boot; uniform float time;
        float grid(vec2 p, float s){ vec2 q = p / s; vec2 g = abs(fract(q - 0.5) - 0.5) / fwidth(q); return 1. - min(min(g.x, g.y), 1.); }
        float ringLine(float v){ float g = abs(fract(v - 0.5) - 0.5) / max(fwidth(v), 0.0001); return 1. - min(g, 1.); }
        void main(){
          if (abs(wp.x) < ${(W / 2).toFixed(2)} && abs(wp.z) < ${(D / 2).toFixed(2)}) discard;
          float r = length(wp.xz);
          float reveal = smoothstep(3., 4., boot) * smoothstep((boot - 3.) * 30., (boot - 3.) * 30. - 4., r);
          float swell = sin(wp.x * 0.45 + time * 0.35) * cos(wp.z * 0.38 - time * 0.28) * 0.35;
          float contour = ringLine(r * 0.38 + swell - time * 0.06) * 0.085;
          float a = (grid(wp.xz, 1.) * 0.165 + contour) * exp(-r * 0.065) * reveal;
          gl_FragColor = vec4(vec3(1.), a);
        }`
    })
  );
  const voidFloor = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(120, 120)), voidMat);
  voidFloor.rotation.x = -Math.PI / 2;
  voidFloor.position.y = -0.002;
  scene.add(voidFloor);

  // 空間内外のSoraJPNZワールド（外側のNZ×日本3Dパノラマ＋内側の3Dスタジオ小物）
  const soraWorld = buildSoraWorld(scene, room, { W, D, H }, U, { trackGeo, trackMat, trackTex });

  // 手前のガラス
  const glassMat = trackMat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { ...U, msg: { value: msgTex } },
      vertexShader: `varying vec3 wp; varying vec2 vuv; void main(){ vuv = uv; vec4 w = modelMatrix * vec4(position,1.); wp = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `varying vec3 wp; varying vec2 vuv; uniform vec3 head; uniform vec3 dir; uniform float cosB; uniform float time; uniform float on; uniform sampler2D msg;
        void main(){
          vec3 v = normalize(wp - head);
          float c = dot(v, dir);
          float lit = smoothstep(cosB - 0.008, cosB + 0.008, c);
          float ring = smoothstep(0.004, 0., abs(c - cosB));
          float row = floor(wp.y * 64.);
          float jit = (fract(sin(row * 91.7 + floor(time * 9.)) * 4375.85) - 0.5) * 0.004 * step(0.92, fract(sin(row * 12.3 + floor(time * 3.)) * 917.1));
          float t = texture2D(msg, vuv + vec2(jit, 0.)).a * step(fract(wp.y * 64.), 0.62);
          gl_FragColor = vec4(vec3(1.), (lit * 0.18 + ring * 0.5 + t * lit * 0.9) * on);
        }`
    })
  );
  const glass = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(W, H)), glassMat);
  glass.position.set(0, H / 2, Z1);
  glass.renderOrder = 10;
  room.add(glass);

  // 光の中に舞う粒子
  const NP = 2600;
  const pGeo = trackGeo(new THREE.BufferGeometry());
  const pPos = new Float32Array(NP * 3);
  const pSeed = new Float32Array(NP);
  for (let i = 0; i < NP; i++) {
    pPos[i * 3] = rnd(X0 + 0.1, X1 - 0.1);
    pPos[i * 3 + 1] = rnd(0.05, H - 0.05);
    pPos[i * 3 + 2] = rnd(Z0 + 0.1, Z1 - 0.1);
    pSeed[i] = Math.random();
  }
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('seed', new THREE.BufferAttribute(pSeed, 1));
  const pMat = trackMat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { ...U, px: { value: 40 * DPR } },
      vertexShader: `attribute float seed; uniform float time; uniform vec3 head; uniform vec3 dir; uniform float cosB; uniform float px; uniform float on; varying float b;
        void main(){
          vec3 p = position + vec3(sin(time * 0.21 + seed * 31.) * 0.18, sin(time * 0.13 + seed * 17.) * 0.14, cos(time * 0.17 + seed * 11.) * 0.18);
          vec3 v = p - head; float d = length(v); float c = dot(v / d, dir);
          float inb = smoothstep(cosB - 0.01, cosB + 0.04, c);
          b = 0.004 * on + on * inb * (1.5 / (1. + d * d * 0.3)) * (0.35 + 0.65 * abs(sin(time * 1.7 + seed * 50.)));
          vec4 mv = modelViewMatrix * vec4(p, 1.);
          gl_PointSize = px * (0.35 + seed * 0.9) / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `varying float b; void main(){ vec2 q = abs(gl_PointCoord - 0.5); if (max(q.x, q.y) > 0.5) discard; gl_FragColor = vec4(vec3(1.), b); }`
    })
  );
  scene.add(new THREE.Points(pGeo, pMat));

  // 光の円錐（ボリュームライト）
  const coneGeo = trackGeo(new THREE.ConeGeometry(Math.tan(BEAM) * 7, 7, 64, 1, true));
  coneGeo.translate(0, -3.5, 0);
  coneGeo.rotateX(-Math.PI / 2);
  const beamVol = new THREE.Mesh(
    coneGeo,
    trackMat(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: { ...U },
        vertexShader: `varying vec3 wp; varying vec3 n; void main(){ vec4 w = modelMatrix * vec4(position,1.); wp = w.xyz; n = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: `varying vec3 wp; varying vec3 n; uniform vec3 head; uniform float on;
          void main(){
            if (wp.x < ${X0.toFixed(2)} || wp.x > ${X1.toFixed(2)} || wp.y < 0. || wp.y > ${H.toFixed(2)} || wp.z < ${Z0.toFixed(2)} || wp.z > ${Z1.toFixed(2)}) discard;
            vec3 vd = normalize(cameraPosition - wp);
            float rim = pow(1. - abs(dot(n, vd)), 3.);
            float d = length(wp - head);
            gl_FragColor = vec4(vec3(1.), (0.03 + rim * 0.06) * exp(-d * 0.18) * smoothstep(0.35, 1.4, d) * on);
          }`
      })
    )
  );
  beamVol.position.set(...HEAD);
  scene.add(beamVol);

  // 関節付き3Dデスクランプ
  const blackMat = trackMat(new THREE.MeshBasicMaterial({ color: '#000000' }));
  const lineMat = trackMat(new THREE.LineBasicMaterial({ color: '#d8d8d8', transparent: true, opacity: 0.85 }));
  const outlined = (geo: THREE.BufferGeometry, th = 25) => {
    trackGeo(geo);
    const m = new THREE.Mesh(geo, blackMat);
    m.add(new THREE.LineSegments(trackGeo(new THREE.EdgesGeometry(geo, th)), lineMat));
    return m;
  };
  const lampG = new THREE.Group();
  scene.add(lampG);
  const base = outlined(new THREE.CylinderGeometry(0.3, 0.34, 0.07, 48));
  base.position.y = 0.035;
  lampG.add(base);
  const rodGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 1, 8));
  const armMat = trackMat(new THREE.MeshBasicMaterial({ color: '#5a5a5a' }));
  const arm1 = new THREE.Mesh(rodGeo, armMat);
  const arm2 = new THREE.Mesh(rodGeo, armMat);
  const joint = outlined(new THREE.SphereGeometry(0.055, 16, 12), 60);
  lampG.add(arm1, arm2, joint);
  const head = new THREE.Group();
  head.position.set(...HEAD);
  lampG.add(head);
  const shadeGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.26, 0.34, 48, 1, true));
  const shade = new THREE.Mesh(shadeGeo, trackMat(new THREE.MeshBasicMaterial({ color: '#000', side: THREE.DoubleSide })));
  shade.add(new THREE.LineSegments(trackGeo(new THREE.EdgesGeometry(shadeGeo, 25)), lineMat));
  shade.rotation.x = Math.PI / 2;
  shade.position.z = 0.05;
  head.add(shade);
  const cap = outlined(new THREE.SphereGeometry(0.115, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), 60);
  cap.rotation.x = -Math.PI / 2;
  cap.position.z = -0.12;
  head.add(cap);
  const bulbMat = trackMat(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.6, 1.6) }));
  const bulb = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.2, 48)), bulbMat);
  bulb.position.z = 0.2;
  head.add(bulb);

  // 足元の回転目盛りリング
  const dialMat = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d');
    if (g) {
      g.translate(256, 256);
      g.strokeStyle = '#fff';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(0, 0, 240, 0, Math.PI * 2);
      g.stroke();
      g.lineWidth = 1;
      g.beginPath();
      g.arc(0, 0, 200, 0, Math.PI * 2);
      g.stroke();
      for (let i = 0; i < 120; i++) {
        const a = (i / 120) * Math.PI * 2;
        const l = i % 10 ? 10 : 28;
        g.lineWidth = i % 10 ? 1 : 2;
        g.beginPath();
        g.moveTo(Math.cos(a) * 238, Math.sin(a) * 238);
        g.lineTo(Math.cos(a) * (238 - l), Math.sin(a) * (238 - l));
        g.stroke();
      }
      g.lineWidth = 6;
      g.beginPath();
      g.arc(0, 0, 222, -0.4, 0.4);
      g.stroke();
    }
    const t = trackTex(new THREE.CanvasTexture(c));
    return trackMat(
      new THREE.MeshBasicMaterial({
        map: t,
        transparent: true,
        opacity: 0.4,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
  })();
  const dial = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.7, 1.7)), dialMat);
  dial.rotation.x = -Math.PI / 2;
  dial.position.y = 0.004;
  scene.add(dial);

  const lampPts = { el: V(0, 0.82, 0.32), tail: V(0, 1.45, 0.14) };
  function placeLamp() {
    updDir();
    const d = A(lamp.dir);
    const h = A(HEAD);
    head.lookAt(h.clone().add(d));
    beamVol.lookAt(h.clone().add(d));
    U.dir.value.copy(d);
    const back = V(-Math.sin(lamp.yaw), 0, -Math.cos(lamp.yaw));
    const el = V(0, 0.82, 0).addScaledVector(back, 0.32);
    const tail = h.clone().addScaledVector(d, -0.14);
    const rod = (m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) => {
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.scale.set(1, a.distanceTo(b), 1);
      m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
    };
    rod(arm1, V(0, 0.07, 0), el);
    rod(arm2, el, tail);
    joint.position.copy(el);
    lampPts.el = el;
    lampPts.tail = tail;
  }

  // ================= 壁の走査線スライス文字（VIDEOS / TOOLS / NOTES） =================
  const wallZ = Z0 + 0.012;
  const SMALL = Math.min(window.innerWidth, window.innerHeight) < 620;
  const ROWS = SMALL ? 12 : 30;

  const displayFontFamily = () =>
    typeof document.fonts?.check === 'function' && document.fonts.check('800 120px Unbounded')
      ? 'Unbounded, "Arial Black", sans-serif'
      : '"Arial Black", system-ui, sans-serif';

  function sliceText(text: string, capH: number): SlicedWordData {
    const fs = 220;
    const c = document.createElement('canvas');
    const g = c.getContext('2d');
    if (!g) return { segs: [{ x: 0, y: 0, w: capH * 2, row: 0 }], w: capH * 2, h: capH, th: capH * 0.5 };
    const font = `800 ${fs}px ${displayFontFamily()}`;
    g.font = font;
    c.width = Math.ceil(g.measureText(text).width) + 60;
    c.height = Math.round(fs * 1.5);
    g.font = font;
    g.fillStyle = '#fff';
    g.textBaseline = 'alphabetic';
    g.fillText(text, 30, fs * 1.15);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    const Wc = c.width;
    const on = (x: number, y: number) => d[(y * Wc + x) * 4 + 3] > 110;
    let top = c.height;
    let bot = 0;
    let left = Wc;
    let right = 0;
    for (let y = 0; y < c.height; y++) {
      for (let x = 0; x < Wc; x++) {
        if (on(x, y)) {
          if (y < top) top = y;
          if (y > bot) bot = y;
          if (x < left) left = x;
          if (x > right) right = x;
        }
      }
    }
    if (bot <= top || right <= left) {
      return { segs: [{ x: 0, y: 0, w: capH * 2, row: 0 }], w: capH * 2, h: capH, th: capH * 0.5 };
    }
    const ink = bot - top + 1;
    const s = capH / ink;
    const cx = (left + right) / 2;
    const cy = (top + bot) / 2;
    const segs: SliceSegment[] = [];
    for (let r = 0; r < ROWS; r++) {
      const yc = Math.round(top + ((r + 0.5) * ink) / ROWS);
      let start = -1;
      for (let x = left; x <= right + 1; x++) {
        const f = x <= right && (on(x, yc) || on(x, Math.max(0, yc - 1)) || on(x, Math.min(c.height - 1, yc + 1)));
        if (f && start < 0) start = x;
        if (!f && start >= 0) {
          if (x - start > 2) {
            segs.push({ x: ((start + x) / 2 - cx) * s, y: (cy - yc) * s, w: (x - start) * s, row: r });
          }
          start = -1;
        }
      }
    }
    return { segs, w: (right - left) * s, h: capH, th: (capH / ROWS) * (SMALL ? 0.6 : 0.52) };
  }

  const wordVert = `uniform vec3 head; uniform vec3 dir; uniform float cosB; varying float vL;
    void main(){
      vec4 w = modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.);
      vec3 v = w.xyz - head; float c = dot(normalize(v), dir);
      vL = smoothstep(cosB - 0.008, cosB + 0.02, c);
      gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.);
    }`;
  const wordFrag = `uniform float base; uniform float flash; uniform float on; uniform float boot; varying float vL;
    void main(){
      float ap = smoothstep(3.0, 3.5, boot);
      gl_FragColor = vec4(vec3((base + vL * 0.85 * on + flash) * ap), 1.);
    }`;

  const baseCap = SMALL && window.innerWidth < window.innerHeight ? 0.34 : 0.31;
  const wordConfigs: Array<{ key: LampCategoryKey; label: string; x: number; y: number; angle: number }> = [
    { key: 'videos', label: 'VIDEOS', x: -1.42, y: 3.62, angle: -0.85 },
    { key: 'tools', label: 'TOOLS', x: 1.42, y: 3.62, angle: 2.75 },
    { key: 'notes', label: 'NOTES', x: 0.0, y: 1.55, angle: 0.52 }
  ];
  const WORDS: WallWord[] = [];
  const unitGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  const WSPD = 0.52;
  const _m = new THREE.Matrix4();
  const _p = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _s = new THREE.Vector3();

  function makeInst(text: string, cap: number): InstancedWordMesh {
    const sl = sliceText(text, cap);
    const mat = trackMat(
      new THREE.ShaderMaterial({
        uniforms: { ...U, base: { value: 0.22 }, flash: { value: 0 } },
        vertexShader: wordVert,
        fragmentShader: wordFrag,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -16
      })
    );
    const mesh = new THREE.InstancedMesh(unitGeo, mat, sl.segs.length);
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    scene.add(mesh);
    return { sl, mesh, mat, rowOff: new Float32Array(ROWS) };
  }

  interface WelcomeWord extends Partial<InstancedWordMesh> {
    label: string;
    x: number;
    y: number;
    cap: number;
    phase: 'off' | 'wait' | 'aim' | 'startle' | 'scatter';
    t: number;
    lit: number;
    jump: number;
    stretch: number;
    sx: number;
    sy: number;
    bangS: number;
    skip?: boolean;
    bang?: InstancedWordMesh;
    morph?: Array<{ w: WallWord; sg: SliceSegment; src: SliceSegment; dl: number; b: [number, number] }>;
    mm?: THREE.InstancedMesh;
  }

  const WEL: WelcomeWord = {
    label: 'WELCOME',
    x: 0,
    y: 2.35,
    cap: 0.42,
    phase: 'off',
    t: 0,
    lit: 0,
    jump: 0,
    stretch: 1,
    sx: 1,
    sy: 1,
    bangS: 0
  };
  const WEL_T = { kind: 'welcome' as const, x: WEL.x, y: WEL.y };

  function segPose(w: { x: number; y: number; sx: number; sy: number; jump: number; stretch: number; sl: SlicedWordData; rowOff: Float32Array }, sg: SliceSegment) {
    return {
      x: w.x + sg.x * w.sx + w.rowOff[sg.row],
      y: w.y + w.jump + sg.y * w.stretch * w.sy,
      len: sg.w * w.sx,
      th: w.sl.th * w.sy
    };
  }

  function layoutWord(w: { x: number; y: number; sx: number; sy: number; jump: number; stretch: number; sl: SlicedWordData; rowOff: Float32Array; mesh: THREE.InstancedMesh }) {
    w.sl.segs.forEach((sg, i) => {
      const p = segPose(w, sg);
      _p.set(p.x, p.y, wallZ);
      _s.set(p.len, p.th, 1);
      w.mesh.setMatrixAt(i, _m.compose(_p, _q, _s));
    });
    w.mesh.instanceMatrix.needsUpdate = true;
  }

  function layoutBang(w: { x: number; y: number; cap: number; jump: number; bangS: number; sl: SlicedWordData; bang: InstancedWordMesh }) {
    const b = w.bang;
    const k = w.bangS;
    const want = w.x + w.sl.w / 2 + 0.3;
    const lim = X1 - 0.12 - b.sl.w * 0.8 * Math.max(1, k);
    const bx = Math.min(want, lim);
    const by = w.y + w.cap * 0.5 + w.jump * 1.2 + (want > lim ? w.cap * 0.55 : 0);
    b.sl.segs.forEach((sg, i) => {
      _p.set(bx + sg.x * k + b.rowOff[sg.row], by + sg.y * k, wallZ);
      _s.set(sg.w * k + 1e-4, b.sl.th * k + 1e-4, 1);
      b.mesh.setMatrixAt(i, _m.compose(_p, _q, _s));
    });
    b.mesh.instanceMatrix.needsUpdate = true;
  }

  function glitchRows(off: Float32Array, k: number, dt: number) {
    for (let r = 0; r < ROWS; r++) off[r] *= Math.exp(-dt * 14);
    if (Math.random() < k * 0.9) {
      const r0 = Math.floor(Math.random() * ROWS);
      const n = 1 + Math.floor(Math.random() * 4);
      const v = rnd(-0.16, 0.16) * k;
      for (let r = r0; r < Math.min(ROWS, r0 + n); r++) off[r] = v;
    }
  }

  function buildWelcome() {
    if (reduce) return;
    const inst = makeInst(WEL.label, WEL.cap);
    Object.assign(WEL, inst);
    WEL.bang = makeInst('!', WEL.cap * 1.1);
    WEL.bang.mesh.visible = false;
    WEL.phase = 'wait';
    WEL.t = 0;
    if (WEL.sl && WEL.mesh && WEL.rowOff) {
      layoutWord(WEL as Required<Pick<WelcomeWord, 'x' | 'y' | 'sx' | 'sy' | 'jump' | 'stretch' | 'sl' | 'rowOff' | 'mesh'>>);
    }
    const tg: Array<[WallWord, SliceSegment]> = [];
    for (const w of WORDS) {
      w.mesh.visible = false;
      w.sl.segs.forEach((sg) => tg.push([w, sg]));
    }
    const srcSegs = inst.sl.segs;
    const n = srcSegs.length;
    WEL.morph = tg.map(([w, sg], j) => ({
      w,
      sg,
      src: srcSegs[Math.floor((j * n) / tg.length)],
      dl: rnd(0, 0.22),
      b: [rnd(-1.4, 1.4), rnd(0.3, 1.3)]
    }));
    WEL.mm = new THREE.InstancedMesh(unitGeo, inst.mat, tg.length);
    WEL.mm.frustumCulled = false;
    WEL.mm.renderOrder = 6;
    WEL.mm.visible = false;
    scene.add(WEL.mm);
  }

  function buildWords() {
    for (const cfg of wordConfigs) {
      const inst = makeInst(cfg.label, baseCap);
      const bang = makeInst('!', baseCap * 1.1);
      bang.mesh.visible = false;
      const hit = new THREE.Mesh(
        trackGeo(new THREE.PlaneGeometry(inst.sl.w + 0.7, baseCap + 0.6)),
        trackMat(new THREE.MeshBasicMaterial({ visible: false }))
      );
      hit.position.set(cfg.x, cfg.y, wallZ);
      const a = cfg.angle + rnd(-0.14, 0.14);
      const word: WallWord = {
        ...inst,
        key: cfg.key,
        label: cfg.label,
        x: cfg.x,
        y: cfg.y,
        cap: baseCap,
        bang,
        hit,
        charge: 0,
        armed: true,
        lit: 0,
        mode: 'idle',
        t: 0,
        jump: 0,
        stretch: 1,
        sx: 1,
        sy: 1,
        bangS: 0,
        vx: Math.cos(a) * WSPD,
        vy: Math.sin(a) * WSPD,
        bump: 0,
        slow: 0
      };
      hit.userData.word = word;
      scene.add(hit);
      WORDS.push(word);
      layoutWord(word);
    }
    buildWelcome();
  }

  function bounceRandom(w: WallWord, nx: number, ny: number) {
    if (nx) w.vx = Math.abs(w.vx) * nx;
    if (ny) w.vy = Math.abs(w.vy) * ny;
    const a = Math.atan2(w.vy, w.vx) + rnd(-0.45, 0.45);
    let vx = Math.cos(a);
    let vy = Math.sin(a);
    if (nx && vx * nx < 0.3) vx = 0.3 * nx;
    if (ny > 0) vy = Math.max(vy, 0.85);
    else if (ny < 0) vy = -rnd(0.2, 0.4);
    if (nx && w.y < 1.6) vy = Math.abs(vy) + 0.3;
    const l = Math.hypot(vx, vy) || 1;
    w.vx = (vx / l) * WSPD;
    w.vy = (vy / l) * WSPD;
  }

  const _wp = new THREE.Vector3();
  function wordPx(w: WallWord, x: number, y: number) {
    _wp.set(w.x, w.y, wallZ).project(camera);
    const cx = ((_wp.x + 1) / 2) * window.innerWidth;
    const cy = ((1 - _wp.y) / 2) * window.innerHeight;
    _wp.set(w.x + w.sl.w / 2, w.y + w.cap / 2, wallZ).project(camera);
    const hx = Math.abs(((_wp.x + 1) / 2) * window.innerWidth - cx);
    const hy = Math.abs(((1 - _wp.y) / 2) * window.innerHeight - cy);
    return Math.hypot(Math.max(0, Math.abs(x - cx) - hx), Math.max(0, Math.abs(y - cy) - hy));
  }

  const ptr = { on: false, x: 0, y: 0 };
  let touched = false;
  let beamSpd = 0;
  let aiming = true;

  function moveWords(dt: number) {
    const M = 0.06;
    for (const w of WORDS) {
      if (w.mode !== 'idle') continue;
      const near = ptr.on ? clamp(1 - (wordPx(w, ptr.x, ptr.y) - 30) / 110, 0, 1) : 0;
      w.slow = w.slow + (near - w.slow) * Math.min(1, dt * 6);
      const isSelected = lamp.target === w;
      const isCharging = touched && w.lit >= 0.25 && w.armed && !lamp.target && aiming;
      const k = (isSelected || isCharging ? 0 : 1 - 0.6 * clamp(w.lit / 0.25, 0, 1)) * (1 - 0.85 * w.slow);
      const hw = w.sl.w / 2;
      const hh = w.cap / 2;
      w.x += w.vx * dt * k;
      w.y += w.vy * dt * k;
      let nx = 0;
      let ny = 0;
      if (w.x - hw < X0 + M) {
        w.x = X0 + M + hw;
        nx = 1;
      }
      if (w.x + hw > X1 - M) {
        w.x = X1 - M - hw;
        nx = -1;
      }
      if (w.y - hh < M) {
        w.y = M + hh;
        ny = 1;
      }
      if (w.y + hh > H - M) {
        w.y = H - M - hh;
        ny = -1;
      }
      if (nx || ny) {
        bounceRandom(w, nx, ny);
        w.bump = 1;
      }
    }
    // 3語の全ペア衝突反発
    for (let i = 0; i < WORDS.length; i++) {
      for (let j = i + 1; j < WORDS.length; j++) {
        const a = WORDS[i];
        const b = WORDS[j];
        if (a.mode !== 'idle' || b.mode !== 'idle') continue;
        const ox = (a.sl.w + b.sl.w) / 2 + 0.04 - Math.abs(a.x - b.x);
        const oy = (a.cap + b.cap) / 2 + 0.04 - Math.abs(a.y - b.y);
        if (ox > 0 && oy > 0) {
          if (ox < oy) {
            const s = Math.sign(a.x - b.x) || 1;
            a.x += (s * ox) / 2;
            b.x -= (s * ox) / 2;
            [a.vx, b.vx] = [b.vx, a.vx];
            if (Math.sign(a.vx) !== s) {
              a.vx = Math.abs(a.vx) * s;
              b.vx = -Math.abs(b.vx) * s;
            }
          } else {
            const s = Math.sign(a.y - b.y) || 1;
            a.y += (s * oy) / 2;
            b.y -= (s * oy) / 2;
            [a.vy, b.vy] = [b.vy, a.vy];
            if (Math.sign(a.vy) !== s) {
              a.vy = Math.abs(a.vy) * s;
              b.vy = -Math.abs(b.vy) * s;
            }
          }
          for (const w of [a, b]) {
            const l = Math.hypot(w.vx, w.vy) || 1;
            w.vx = (w.vx / l) * WSPD;
            w.vy = (w.vy / l) * WSPD;
          }
          a.bump = b.bump = 1;
        }
      }
    }
    for (const w of WORDS) {
      w.hit.position.set(w.x, w.y, wallZ);
    }
  }

  const AIM = { y0: 0, p0: 0, done: false, t: 0 };
  const AIM_HOLD = 0.12;
  const AIM_DUR = 0.6;
  const welBusy = () => WEL.phase === 'wait' || WEL.phase === 'aim' || WEL.phase === 'startle' || WEL.phase === 'scatter';

  function welScatter() {
    WEL.phase = 'scatter';
    WEL.t = 0;
    if (WEL.bang) WEL.bang.mesh.visible = false;
    if (lamp.target === WEL_T) {
      if (WEL.skip) {
        lamp.target = null;
      } else {
        LAMP_HOME.y0 = lamp.yaw;
        LAMP_HOME.p0 = lamp.pitch;
        LAMP_HOME.t = 0;
        lamp.target = LAMP_HOME;
      }
    }
  }

  function updWelcome(dt: number) {
    if (!WEL.sl || !WEL.mesh || !WEL.mat || !WEL.rowOff || !WEL.bang) return;
    WEL.t += dt;
    let n = 0;
    for (const sg of WEL.sl.segs) {
      if (isLit([WEL.x + sg.x, WEL.y + sg.y, Z0])) n++;
    }
    WEL.lit = n / WEL.sl.segs.length;
    if ((WEL.phase === 'aim' || WEL.phase === 'startle') && WEL.skip) welScatter();
    let flash = 0;
    let g = 0;
    if (WEL.phase === 'aim') {
      if ((WEL.lit >= 0.35 && AIM.done && WEL.t > AIM_HOLD + AIM_DUR + 0.08) || WEL.t > 1.8) {
        WEL.phase = 'startle';
        WEL.t = 0;
        sfx('startle', 0.5);
      }
    } else if (WEL.phase === 'startle') {
      const T = WEL.t;
      flash = Math.max(0, 1 - T / 0.18) * 0.9;
      WEL.jump = Math.sin(Math.PI * clamp((T - 0.06) / 0.5, 0, 1)) * 0.3;
      WEL.stretch = 1 + 0.9 * Math.sin(Math.PI * clamp((T - 0.04) / 0.5, 0, 1));
      const sq = clamp(T / 0.08, 0, 1);
      WEL.sx = 1 + 0.08 * Math.sin(Math.PI * sq);
      WEL.sy = 1 - 0.25 * Math.sin(Math.PI * sq);
      g = 1;
      WEL.bangS = T < 0.1 ? 0 : 1 + 0.6 * Math.max(0, 1 - (T - 0.1) / 0.18);
      WEL.bang.mesh.visible = T > 0.1;
      if (Math.random() < 0.25) sfx('click', 0.07, keyPick(), 0.05);
      if (T > 0.55) welScatter();
    }
    WEL.mat.uniforms.flash.value = flash;
    WEL.bang.mat.uniforms.flash.value = flash;
    if (!reduce) glitchRows(WEL.rowOff, g, dt);
    if (WEL.phase === 'scatter' && WEL.mm && WEL.morph) {
      WEL.mesh.visible = false;
      WEL.mm.visible = true;
      const DUR = 0.7;
      let done = true;
      WEL.morph.forEach((m, i) => {
        const u = clamp((WEL.t - m.dl) / DUR, 0, 1);
        if (u < 1) done = false;
        const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
        const sx = WEL.x + m.src.x;
        const sy = WEL.y + m.src.y;
        const t = segPose(m.w, m.sg);
        const cx = sx + m.b[0];
        const cy = Math.max(sy, t.y) + m.b[1];
        const a = 1 - e;
        _p.set(a * a * sx + 2 * a * e * cx + e * e * t.x, a * a * sy + 2 * a * e * cy + e * e * t.y, wallZ);
        const k = 1 - 0.55 * Math.sin(Math.PI * e);
        _s.set((m.src.w * WEL.sx * a + t.len * e) * k + 1e-4, (WEL.sl!.th * a + t.th * e) * (0.6 + 0.4 * k), 1);
        WEL.mm!.setMatrixAt(i, _m.compose(_p, _q, _s));
      });
      WEL.mm.instanceMatrix.needsUpdate = true;
      WEL.mat.uniforms.flash.value = 0.75 - 0.25 * clamp(WEL.t / 0.9, 0, 1);
      if (done) {
        WEL.phase = 'off';
        WEL.mm.visible = false;
        for (const x of WORDS) {
          x.mesh.visible = true;
          x.mode = 'land';
          x.t = 0;
        }
        sfx('click', 0.25, KEY[3]);
        sfx('click', 0.2, KEY[5], 0, 0.05);
      }
      return;
    }
    layoutWord(WEL as Required<Pick<WelcomeWord, 'x' | 'y' | 'sx' | 'sy' | 'jump' | 'stretch' | 'sl' | 'rowOff' | 'mesh'>>);
    if (WEL.bang.mesh.visible) {
      glitchRows(WEL.bang.rowOff, g, dt);
      layoutBang(WEL as Required<Pick<WelcomeWord, 'x' | 'y' | 'cap' | 'jump' | 'bangS' | 'sl' | 'bang'>>);
    }
  }

  // ================= 一覧モーダル展開と飛ぶ走査線エフェクト =================
  function pageGeom() {
    const dialog = refs.dialogEl;
    const header = refs.headerEl;
    if (!dialog) {
      const w = Math.min(1180, window.innerWidth - 36);
      const h = window.innerHeight - 64;
      const x = (window.innerWidth - w) / 2;
      const y = (window.innerHeight - h) / 2;
      return { x, y, w, h, div: y + 96 };
    }
    const r = dialog.getBoundingClientRect();
    const hr = header ? header.getBoundingClientRect() : null;
    return { x: r.left, y: r.top, w: r.width, h: r.height, div: hr ? hr.bottom : r.top + 96 };
  }

  function framePieces(g: { x: number; y: number; w: number; h: number; div: number }, n: number) {
    const T = 2;
    const x0 = g.x + T / 2;
    const y0 = g.y + T / 2;
    const w = Math.max(10, g.w - T);
    const h = Math.max(10, g.h - T);
    const P = 2 * (w + h);
    const tot = P + w;
    const L = tot / Math.max(1, n);
    const at = (s0: number): [number, number, number, number] => {
      let s = s0;
      if (s >= P) return [x0 + (s - P), g.div - 0.5, 0, 1];
      if (s < w) return [x0 + s, y0, 0, T];
      s -= w;
      if (s < h) return [x0 + w, y0 + s, 1, T];
      s -= h;
      if (s < w) return [x0 + w - s, y0 + h, 0, T];
      s -= w;
      return [x0, y0 + h - s, 1, T];
    };
    const cx = g.x + g.w / 2;
    const cy = g.y + g.h / 2;
    const out: Array<FlyBox & { a: number }> = [];
    for (let i = 0; i < n; i++) {
      const [px, py, vert, th] = at((i + 0.5) * L);
      const sw = vert ? th : L + 1;
      const sh = vert ? L + 1 : th;
      const lx = Math.max(g.x, px - sw / 2);
      const rx = Math.min(g.x + g.w, px + sw / 2);
      const ty = Math.max(g.y, py - sh / 2);
      const by = Math.min(g.y + g.h, py + sh / 2);
      out.push({ x: (lx + rx) / 2, y: (ty + by) / 2, w: rx - lx, h: by - ty, a: Math.atan2(py - cy, px - cx) });
    }
    return out;
  }

  function toScreen(v: THREE.Vector3): [number, number] {
    const p = v.clone().project(camera);
    return [((p.x + 1) / 2) * window.innerWidth, ((1 - p.y) / 2) * window.innerHeight];
  }

  function segScreens(w: WallWord | null): FlyBox[] {
    if (!w) {
      const out: FlyBox[] = [];
      const [cx, cy] = toScreen(V(0, 2.55, wallZ));
      for (let i = 0; i < 64; i++) {
        const ang = (i / 64) * Math.PI * 2;
        out.push({ x: cx + Math.cos(ang) * 44, y: cy + Math.sin(ang) * 44, w: 18, h: 3 });
      }
      return out;
    }
    return w.sl.segs.map((sg) => {
      const p = segPose(w, sg);
      const a = toScreen(V(p.x - p.len / 2, p.y, wallZ));
      const b = toScreen(V(p.x + p.len / 2, p.y, wallZ));
      const c = toScreen(V(p.x, p.y + p.th, wallZ));
      const mx = (a[0] + b[0]) / 2;
      const my = (a[1] + b[1]) / 2;
      return {
        x: mx,
        y: my,
        w: Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1])),
        h: Math.max(1, Math.abs(c[1] - my))
      };
    });
  }

  function pairUp(w: WallWord | null, g: { x: number; y: number; w: number; h: number; div: number }): FlyPair[] {
    const sc = segScreens(w);
    const pcs = framePieces(g, sc.length);
    const cx = sc.reduce((s, p) => s + p.x, 0) / sc.length;
    const cy = sc.reduce((s, p) => s + p.y, 0) / sc.length;
    const di = sc.map((p, i) => ({ i, a: Math.atan2(p.y - cy, p.x - cx) })).sort((a, b) => a.a - b.a);
    const pi = pcs.map((p, i) => ({ i, a: p.a })).sort((a, b) => a.a - b.a);
    return di.map((d, k) => ({ from: sc[d.i], to: pcs[pi[k].i], delay: rnd(0, 0.22), arc: rnd(-1, 1) }));
  }

  const view: {
    state: 'boot' | 'intro' | 'room' | 'startle' | 'fly' | 'open' | 'closing' | 'return';
    word: WallWord | null;
    category: LampSheetCategory;
    t: number;
    pairs: FlyPair[] | null;
  } = {
    state: 'boot',
    word: null,
    category: 'all',
    t: 0,
    pairs: null
  };

  const FLY = 0.72;
  const STARTLE = 0.58;
  const CHARGE = 0.35;
  const fg = refs.fxCanvas.getContext('2d');
  let closeTimer: number | null = null;

  function drawFly(k: number, back: boolean) {
    if (!fg || !view.pairs) return;
    fg.clearRect(0, 0, window.innerWidth, window.innerHeight);
    fg.globalCompositeOperation = 'lighter';
    for (const [lag, al] of [
      [0.09, 0.12],
      [0.045, 0.28],
      [0, 1]
    ] as const) {
      for (const p of view.pairs) {
        let u = clamp((k - lag - p.delay) / (1 - 0.22), 0, 1);
        if (back) u = 1 - clamp((k + lag - p.delay) / (1 - 0.22), 0, 1);
        const e = ease(u);
        const x = p.from.x + (p.to.x - p.from.x) * e + Math.sin(Math.PI * e) * 40 * p.arc;
        const y = p.from.y + (p.to.y - p.from.y) * e - Math.sin(Math.PI * e) * 50 * (0.5 + p.arc * 0.5);
        const st = clamp((e - 0.5) / 0.5, 0, 1);
        const w = p.from.w + (p.to.w - p.from.w) * st;
        const h = p.from.h + (p.to.h - p.from.h) * st;
        fg.fillStyle = `rgba(255,255,255,${0.14 * al})`;
        fg.fillRect(x - w / 2 - 3, y - h / 2 - 3, w + 6, h + 6);
        fg.fillStyle = `rgba(255,255,255,${al})`;
        fg.fillRect(x - w / 2, y - h / 2, w, h);
      }
    }
    fg.globalCompositeOperation = 'source-over';
  }

  function openWord(w: WallWord) {
    if (view.state !== 'room') return;
    void initAudio();
    view.state = 'startle';
    view.word = w;
    view.category = w.key;
    view.t = 0;
    w.mode = 'startle';
    w.t = 0;
    w.armed = false;
    w.charge = 0;
    sfx('startle', 0.5);
    callbacks.onPrepareCategory(w.key);
    callbacks.onHudHidden(true);
    lamp.target = null;
  }

  function beginFly() {
    const w = view.word;
    callbacks.onPrepareCategory(view.category);
    view.pairs = pairUp(w, pageGeom());
    if (w) {
      w.mesh.visible = false;
      w.bang.mesh.visible = false;
    }
    if (reduce) {
      opened();
      return;
    }
    view.state = 'fly';
    view.t = 0;
    for (let i = 0; i < 9; i++) {
      sfx('click', 0.1 + i * 0.02, KEY[i], 0, FLY * (0.45 + i * 0.06));
    }
  }

  function opened() {
    view.state = 'open';
    callbacks.onDialogState({ framed: true, open: false });
    window.requestAnimationFrame(() => {
      if (!disposed && view.state === 'open') {
        callbacks.onDialogState({ framed: true, open: true });
      }
    });
    fg?.clearRect(0, 0, window.innerWidth, window.innerHeight);
    sfx('static', 0.16, 1.4);
  }

  function closePage() {
    if (view.state !== 'open') return;
    const w = view.word;
    sfx('click', 0.6, 0.9);
    view.state = 'closing';
    callbacks.onDialogState({ framed: true, open: false });
    if (reduce) {
      callbacks.onDialogState({ framed: false, open: false });
      landed();
      return;
    }
    closeTimer = window.setTimeout(() => {
      if (disposed) return;
      if (w) {
        w.jump = 0;
        w.stretch = 1;
        w.sx = w.sy = 1;
        w.rowOff.fill(0);
      }
      view.pairs = pairUp(w, pageGeom());
      callbacks.onDialogState({ framed: false, open: false });
      view.state = 'return';
      view.t = 0;
    }, 640);
  }

  function landed() {
    const w = view.word;
    if (w) {
      w.mesh.visible = true;
      w.mode = 'land';
      w.t = 0;
    }
    fg?.clearRect(0, 0, window.innerWidth, window.innerHeight);
    view.state = 'room';
    view.word = null;
    callbacks.onHudHidden(false);
    lamp.pitch = Math.min(lamp.pitch, -0.4);
  }

  // ================= 起動イントロ：粒子がSORAJPNZを形作り、渦になって部屋とランプを構築 =================
  const INTRO_END = 4.0;
  let introPts: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  const LOGO = 'SORAJPNZ';
  const LOGO_T = -2.8;
  const LOGO_HOLD = LOGO_T + 1.45;
  let LOGO_BOX: { l: number; r: number; top: number; bot: number } | null = null;
  let started = false;
  let entered = false;

  function introTargets() {
    const T: Array<[number, number, number, number]> = [];
    const push = (p: THREE.Vector3, dl: number) => T.push([p.x, p.y, p.z, dl]);
    lampG.updateMatrixWorld(true);
    const fromMesh = (m: THREE.Mesh, n: number, d0 = 0.55, d1 = 1.05) => {
      const pos = m.geometry.attributes.position;
      for (let i = 0; i < n; i++) {
        push(V().fromBufferAttribute(pos, Math.floor(Math.random() * pos.count)).applyMatrix4(m.matrixWorld), rnd(d0, d1));
      }
    };
    fromMesh(base, 500);
    fromMesh(shade, 700);
    fromMesh(cap, 200);
    fromMesh(bulb, 250);
    fromMesh(joint, 80);
    const a0 = V(0, 0.07, 0);
    const el = lampPts.el;
    const tl = lampPts.tail;
    for (let i = 0; i < 380; i++) {
      const u = Math.random();
      push(i % 2 ? a0.clone().lerp(el, u) : el.clone().lerp(tl, u), rnd(0.7, 1.1));
    }
    const corners: Vec3Tuple[] = [
      [X0, 0, Z0],
      [X1, 0, Z0],
      [X1, 0, Z1],
      [X0, 0, Z1]
    ];
    const ed: Array<[Vec3Tuple, Vec3Tuple]> = [];
    for (let i = 0; i < 4; i++) {
      const a = corners[i];
      const b = corners[(i + 1) % 4];
      ed.push([a, b], [[a[0], H, a[2]], [b[0], H, b[2]]], [a, [a[0], H, a[2]]]);
    }
    const yDelay = (y: number) => 1.25 + (y / H) * 1.3 + rnd(0, 0.3);
    for (let i = 0; i < 2600; i++) {
      const [a, b] = ed[i % ed.length];
      const p = A(a).lerp(A(b), Math.random());
      push(p, yDelay(p.y));
    }
    const gridPt = () => {
      const f = Math.floor(Math.random() * 5);
      const s = Math.round(rnd(0, 10)) / 2;
      const t = Math.random();
      const along = Math.random() < 0.5;
      if (f === 0) return along ? V(X0 + s, 0, Z0 + t * D) : V(X0 + t * W, 0, Z0 + s);
      if (f === 1) return along ? V(X0 + s, H, Z0 + t * D) : V(X0 + t * W, H, Z0 + s);
      if (f === 2) return along ? V(X0 + s, t * H, Z0) : V(X0 + t * W, Math.min(H, s), Z0);
      if (f === 3) return along ? V(X0, t * H, Z0 + s) : V(X0, Math.min(H, s), Z0 + t * D);
      return along ? V(X1, t * H, Z0 + s) : V(X1, Math.min(H, s), Z0 + t * D);
    };
    for (let i = 0; i < 2600; i++) {
      const p = gridPt();
      push(p, yDelay(p.y));
    }
    const targetWords = WEL.sl ? [WEL as { x: number; y: number; sl: SlicedWordData }] : WORDS;
    for (const w of targetWords) {
      for (const sg of w.sl.segs) {
        for (let k = 0; k < 2; k++) {
          push(V(w.x + sg.x + (Math.random() - 0.5) * sg.w, w.y + sg.y, wallZ), rnd(2.2, 2.6));
        }
      }
    }
    return T;
  }

  function logoPoints(n: number) {
    const fs = 200;
    const c = document.createElement('canvas');
    const g = c.getContext('2d');
    const out = new Float32Array(n * 3);
    if (!g) return out;
    const font = `800 ${fs}px ${displayFontFamily()}`;
    g.font = font;
    c.width = Math.ceil(g.measureText(LOGO).width) + 48;
    c.height = Math.round(fs * 1.4);
    g.font = font;
    g.fillStyle = '#fff';
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    g.fillText(LOGO, c.width / 2, c.height / 2);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    const on: Array<[number, number]> = [];
    for (let y = 0; y < c.height; y += 2) {
      for (let x = 0; x < c.width; x += 2) {
        if (d[(y * c.width + x) * 4 + 3] > 128) on.push([x, y]);
      }
    }
    if (!on.length) return out;
    const wM = Math.min(4.25, W - 0.55);
    const s = wM / c.width;
    for (let i = 0; i < n; i++) {
      const [x, y] = on[Math.floor(Math.random() * on.length)];
      out.set(
        [
          (x - c.width / 2 + Math.random() * 2) * s,
          2.45 - (y - c.height / 2 + Math.random() * 2) * s,
          0.6 + (Math.random() - 0.5) * 0.04
        ],
        i * 3
      );
    }
    let x0 = 1e9;
    let x1 = -1e9;
    let y0 = 1e9;
    let y1 = -1e9;
    for (const [x, y] of on) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    LOGO_BOX = {
      l: (x0 - c.width / 2) * s,
      r: (x1 - c.width / 2) * s,
      top: 2.45 - (y0 - c.height / 2) * s,
      bot: 2.45 - (y1 - c.height / 2) * s
    };
    return out;
  }

  let bootStep = 0;
  function bootLook() {
    const t = U.boot.value;
    lampG.visible = t > 1.0;
    lineMat.opacity = 0.85 * clamp((t - 1.3) / 0.7, 0, 1);
    armMat.color.setScalar(0.1 * clamp((t - 1.4) / 0.7, 0, 1));
    edgesMat.opacity = clamp((t - 2.2) / 1.2, 0, 1);
    dialMat.opacity = 0.4 * clamp((t - 1.6) / 0.8, 0, 1);
    const on = t < 3.2 ? 0 : t < 3.27 ? 1 : t < 3.36 ? 0.1 : t < 3.42 ? 0.8 : t < 3.52 ? 0.25 : 1;
    U.on.value = on;
    const step = t < 3.2 ? 0 : t < 3.27 ? 1 : t < 3.36 ? 2 : t < 3.42 ? 3 : t < 3.52 ? 4 : 5;
    if (step !== bootStep) {
      bootStep = step;
      if (step === 1) buzz(0.32, 0.07);
      else if (step === 3) buzz(0.22, 0.06);
      else if (step === 4) buzz(0.12, 0.05);
      else if (step === 5) buzz(0.3, 0.16);
    }
    if (t > -0.8 && entered && !bgmWanted) {
      bgmWanted = true;
      startBgm();
    }
    if (introPts && t > 6) {
      scene.remove(introPts);
      introPts.geometry.dispose();
      introPts.material.dispose();
      introPts = null;
    }
  }

  function finishIntro() {
    view.state = 'room';
    if (WEL.phase === 'wait') {
      WEL.phase = 'aim';
      WEL.t = 0;
      lamp.target = WEL_T;
      AIM.y0 = lamp.yaw;
      AIM.p0 = lamp.pitch;
      AIM.done = false;
      AIM.t = 0;
    }
    callbacks.onHudHidden(false);
  }

  function startIntro() {
    if (reduce) {
      U.boot.value = INTRO_END + 2;
      U.on.value = 1;
      bootLook();
      for (const x of WORDS) {
        x.mesh.visible = true;
      }
      entered = true;
      callbacks.onGatePhase('gone');
      finishIntro();
      return;
    }
    placeLamp();
    const T = introTargets();
    const n = T.length;
    const tgt = new Float32Array(n * 3);
    const prm = new Float32Array(n * 4);
    T.forEach((t, i) => {
      tgt.set([t[0], t[1], t[2]], i * 3);
      prm.set([Math.random() * Math.PI * 2, Math.random() * H, rnd(0.3, 1.15), t[3]], i * 4);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(tgt, 3));
    g.setAttribute('prm', new THREE.BufferAttribute(prm, 4));
    g.setAttribute('lg', new THREE.BufferAttribute(logoPoints(n), 3));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { boot: U.boot, px: { value: 34 * DPR }, rt: { value: 0 } },
      vertexShader: `attribute vec4 prm; attribute vec3 lg; uniform float boot; uniform float px; uniform float rt; varying float b;
        float sq(float x){ return x * x; }
        void main(){
          float t = boot, dl = prm.w;
          float u = fract(prm.y * 0.2273) * 2. - 1.;
          float ang = prm.x + rt * (2.2 + prm.z * 0.9);
          float rs = 1.55 + (prm.z - 0.7) * 0.12 + sin(rt * 1.6 + prm.x * 5.) * 0.03;
          vec3 sp = vec3(cos(ang) * sqrt(1. - u * u), u, sin(ang) * sqrt(1. - u * u)) * rs;
          float tl = 0.45 * sin(prm.x * 3.1);
          sp = vec3(sp.x, sp.y * cos(tl) - sp.z * sin(tl), sp.y * sin(tl) + sp.z * cos(tl));
          float spin = rt * 0.5;
          sp = vec3(sp.x * cos(spin) + sp.z * sin(spin), sp.y, -sp.x * sin(spin) + sp.z * cos(spin));
          vec3 tor = sp + vec3(0., 1.9, 0.);
          float r1 = fract(prm.x * 3.71), r2 = fract(prm.z * 9.13);
          vec3 far = lg + normalize(vec3(cos(prm.x), sin(prm.x * 1.7), sin(prm.x)) + 0.001) * (2.5 + r1 * 3.);
          float k0 = smoothstep(${LOGO_T.toFixed(1)} + r1 * 0.35, ${(LOGO_T + 0.9).toFixed(1)} + r1 * 0.35, t);
          k0 = 1. - pow(1. - k0, 3.);
          vec3 logo = mix(far, lg, k0) + vec3(sin(t * 7. + prm.x * 40.), cos(t * 6. + prm.x * 33.), 0.) * 0.006;
          float k1 = smoothstep(-0.95 + r2 * 0.5 + lg.x * 0.06, 0.35 + r2 * 0.5 + lg.x * 0.06, t);
          k1 = k1 * k1 * (3. - 2. * k1);
          tor = mix(logo, tor, k1);
          float k = smoothstep(dl, dl + 1.0, t);
          k = k * k * (3. - 2. * k);
          vec3 p = mix(tor, position, k) + vec3(cos(ang * 2.), 0., sin(ang * 2.)) * 0.25 * k * (1. - k) * 4.;
          float bt = (0.08 + 0.12 * fract(prm.x * 7.13)) * (0.35 + 0.65 * smoothstep(-1.2, 1.2, sp.z));
          float bl = 0.2 * k0 + 0.45 * exp(-sq((t - ${(LOGO_T + 0.9).toFixed(1)} - r1 * 0.35) * 8.));
          b = mix(bl, bt, k1);
          b += 1.4 * exp(-sq((t - dl - 1.0) * 7.));
          b *= 1. - smoothstep(dl + 1.15, dl + 1.9, t);
          vec4 mv = modelViewMatrix * vec4(p, 1.);
          gl_PointSize = px * (0.5 + prm.z * 0.6) * mix(0.42, 0.6, k1) / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `varying float b; void main(){ vec2 q = abs(gl_PointCoord - 0.5); if (max(q.x, q.y) > 0.5) discard; gl_FragColor = vec4(vec3(1.), b); }`
    });
    introPts = new THREE.Points(g, mat);
    introPts.frustumCulled = false;
    scene.add(introPts);
    view.state = 'intro';
    U.boot.value = LOGO_T;
  }

  function skipIntro() {
    U.boot.value = INTRO_END + 2.2;
    bootLook();
    finishIntro();
    if (WEL.mesh) {
      WEL.phase = 'off';
      WEL.mesh.visible = false;
      if (WEL.bang) WEL.bang.mesh.visible = false;
      if (WEL.mm) WEL.mm.visible = false;
    }
    for (const w of WORDS) {
      w.mesh.visible = true;
      w.mode = 'land';
      w.t = 0;
    }
    if (introPts) {
      scene.remove(introPts);
      introPts.geometry.dispose();
      introPts.material.dispose();
      introPts = null;
    }
    lamp.target = null;
  }

  // ================= 入力操作（マウス・タッチドラッグ・タップ・キーボード） =================
  const keys = new Set<string>();
  let dragId: number | null = null;
  let lastXY: [number, number] = [0, 0];
  let downXY: [number, number] = [0, 0];
  let moved = 0;
  const pend: [number, number] = [0, 0];
  const mouse: [number, number] = [0, 0];
  const cam: [number, number] = [0, 0];
  const cv = refs.canvas;
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  function wordAt(x: number, y: number): WallWord | null {
    ndc.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(WORDS.filter((w) => w.hit && w.mesh.visible).map((w) => w.hit));
    if (hits[0]) return hits[0].object.userData.word as WallWord;
    let best: WallWord | null = null;
    let bd = 48;
    for (const w of WORDS) {
      if (w.mesh.visible) {
        const d = wordPx(w, x, y);
        if (d < bd) {
          bd = d;
          best = w;
        }
      }
    }
    return best;
  }

  const dimTip = () => {
    if (!touched) {
      touched = true;
      callbacks.onTipDimmed();
    }
  };

  const spotOnScreen = (yw: number, pt: number) => toScreen(A(beamHit(aimAt(yw, pt)).p));
  function nudge(dx0: number, dy0: number) {
    let dx = dx0;
    let dy = dy0;
    if (beamHit(lamp.dir).face === 'N') {
      dx = -dx;
      dy = -dy;
    }
    const e = 0.004;
    const s0 = spotOnScreen(lamp.yaw, lamp.pitch);
    const sy = spotOnScreen(lamp.yaw + e, lamp.pitch);
    const sp = spotOnScreen(lamp.yaw, lamp.pitch + e);
    const a = [(sy[0] - s0[0]) / e, (sy[1] - s0[1]) / e];
    const b = [(sp[0] - s0[0]) / e, (sp[1] - s0[1]) / e];
    const det = a[0] * b[1] - a[1] * b[0];
    let dyw: number;
    let dp: number;
    if (Math.abs(det) < 50) {
      dyw = dx * 0.006;
      dp = -dy * 0.006;
    } else {
      dyw = (dx * b[1] - dy * b[0]) / det;
      dp = (a[0] * dy - a[1] * dx) / det;
    }
    const l = Math.hypot(dyw * Math.cos(lamp.pitch), dp);
    const lim = 0.07;
    if (l > lim) {
      dyw *= lim / l;
      dp *= lim / l;
    }
    let np = lamp.pitch + dp;
    if (np < -Math.PI / 2) {
      np = -Math.PI - np;
      lamp.yaw += Math.PI;
    } else if (np > Math.PI / 2) {
      np = Math.PI - np;
      lamp.yaw += Math.PI;
    }
    lamp.yaw += dyw;
    lamp.pitch = np;
    updDir();
  }

  function lampByInput(dt: number) {
    const K = 0.75 * Math.min(window.innerWidth, window.innerHeight);
    const kx = (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0) - (keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0);
    const ky = (keys.has('ArrowDown') || keys.has('KeyS') ? 1 : 0) - (keys.has('ArrowUp') || keys.has('KeyW') ? 1 : 0);
    if (kx || ky) {
      lamp.target = null;
      WEL.skip = true;
      dimTip();
    }
    const dx = pend[0] * 1.25 + kx * K * dt;
    const dy = pend[1] * 1.25 + ky * K * dt;
    pend[0] = pend[1] = 0;
    const n = Math.ceil(Math.hypot(dx, dy) / 10);
    for (let i = 0; i < n; i++) nudge(dx / n, dy / n);
  }

  function lampAlive(dt: number) {
    const v = sub([WEL.x, WEL.y, Z0], HEAD);
    const gy = Math.atan2(v[0], v[2]);
    const gp = Math.atan2(v[1], Math.hypot(v[0], v[2]));
    AIM.t += dt;
    const u = clamp((AIM.t - AIM_HOLD) / AIM_DUR, 0, 1);
    const e = 1 - Math.pow(1 - Math.pow(u, 1.7), 4);
    lamp.yaw = AIM.y0 + Math.atan2(Math.sin(gy - AIM.y0), Math.cos(gy - AIM.y0)) * e;
    lamp.pitch = AIM.p0 + (gp - AIM.p0) * e;
    AIM.done = u >= 1;
    updDir();
  }

  function lampToward(goal: Vec3Tuple, dt: number, sp = 2.4) {
    const v = sub(goal, HEAD);
    const wantY = Math.atan2(v[0], v[2]);
    const wantP = Math.atan2(v[1], Math.hypot(v[0], v[2]));
    const dy = Math.atan2(Math.sin(wantY - lamp.yaw), Math.cos(wantY - lamp.yaw));
    const dp = wantP - lamp.pitch;
    const l = Math.hypot(dy * Math.cos(lamp.pitch), dp) || 1;
    const k = Math.min(1, (sp * dt) / l);
    lamp.yaw += dy * k;
    lamp.pitch = clamp(lamp.pitch + dp * k, -1.5, 1.5);
    updDir();
  }

  // ================= 毎フレーム更新と描画 =================
  const AIM_SPD = 0.45;
  const SPHERE_FAST = 4;
  let prevDir: Vec3Tuple | null = null;
  let gateShown = false;

  const _gp = new THREE.Vector3();
  const gateXY = (x: number, y: number): [number, number] => {
    _gp.set(x, y, 0.6).project(camera);
    return [((_gp.x + 1) / 2) * window.innerWidth, ((1 - _gp.y) / 2) * window.innerHeight];
  };

  function placeGate() {
    const g = refs.gateEl;
    if (!g) return;
    const b = LOGO_BOX || { l: -2, r: 2, top: 2.7, bot: 2.2 };
    const [lx] = gateXY(b.l, b.bot);
    const [rx, by] = gateXY(b.r, b.bot);
    const [, ty] = gateXY(0, b.top);
    const lw = rx - lx;
    const lh = by - ty;
    const fs = Math.max(9.5, Math.min(14, lw * 0.026));
    g.style.setProperty('--gx', `${((lx + rx) / 2).toFixed(1)}px`);
    g.style.setProperty('--gs', `${fs.toFixed(1)}px`);
    g.style.setProperty('--gy', `${(by + Math.max(fs * 1.6, lh * 0.55)).toFixed(0)}px`);
  }

  function update(dt: number) {
    U.time.value += dt;
    if (started && U.boot.value < 7) {
      if (introPts) introPts.material.uniforms.rt.value += dt;
      const sp = U.boot.value > -0.95 && U.boot.value < 1.0 ? SPHERE_FAST : 1;
      U.boot.value = entered ? U.boot.value + dt * sp : Math.min(LOGO_HOLD, U.boot.value + dt);
      bootLook();
      if (!entered && U.boot.value >= LOGO_HOLD - 0.25 && !gateShown) {
        gateShown = true;
        callbacks.onGatePhase('ready');
      }
    }
    if (view.state === 'intro' && U.boot.value >= INTRO_END) finishIntro();
    dial.rotation.z += dt * 0.08;
    soraWorld.update(dt, U.time.value, U.boot.value);

    if (view.state === 'room') {
      if (lamp.target === WEL_T) {
        lampAlive(dt);
      } else if (lamp.target === LAMP_HOME) {
        LAMP_HOME.t += dt;
        const u = clamp(LAMP_HOME.t / 0.7, 0, 1);
        const e = 1 - Math.pow(1 - Math.pow(u, 1.7), 4);
        lamp.yaw = LAMP_HOME.y0 + Math.atan2(Math.sin(LAMP_HOME.yaw - LAMP_HOME.y0), Math.cos(LAMP_HOME.yaw - LAMP_HOME.y0)) * e;
        lamp.pitch = LAMP_HOME.p0 + (LAMP_HOME.pitch - LAMP_HOME.p0) * e;
        updDir();
        if (u >= 1) lamp.target = null;
      } else if (lamp.target && 'key' in lamp.target) {
        lampToward([lamp.target.x, lamp.target.y, Z0], dt);
      } else {
        lampByInput(dt);
      }
    }
    updDir();

    const pd = prevDir || lamp.dir;
    const dd = lamp.dir;
    const ang = Math.acos(clamp(dd[0] * pd[0] + dd[1] * pd[1] + dd[2] * pd[2], -1, 1));
    beamSpd += ((dt > 0 ? ang / dt : 0) - beamSpd) * Math.min(1, dt * 8);
    prevDir = [dd[0], dd[1], dd[2]];
    aiming = beamSpd < AIM_SPD;

    let hot: WallWord | null = null;
    if (WEL.mesh && WEL.phase !== 'off') updWelcome(dt);
    if (view.state === 'room' && !reduce && !welBusy()) moveWords(dt);

    for (const w of WORDS) {
      w.t += dt;
      let n = 0;
      for (const sg of w.sl.segs) {
        if (isLit([w.x + sg.x, w.y + sg.y, Z0])) n++;
      }
      w.lit = n / w.sl.segs.length;
      if (w.mode === 'idle' || w.mode === 'land') {
        if (!w.armed && w.lit < 0.08) w.armed = true;
        const targetMatches = lamp.target && 'key' in lamp.target ? lamp.target === w : aiming;
        if (view.state === 'room' && touched && U.on.value > 0.5 && w.mesh.visible && w.armed && w.lit >= 0.25 && targetMatches) {
          w.charge += dt;
          hot = w;
          if (w.charge >= CHARGE) openWord(w);
        } else {
          w.charge = Math.max(0, w.charge - dt * 2);
        }
      }
      let flash = 0;
      let g = 0;
      if (w.mode === 'startle' && view.state === 'startle') {
        const T = w.t;
        flash = Math.max(0, 1 - T / 0.18) * 0.9;
        const u = clamp((T - 0.06) / 0.5, 0, 1);
        w.jump = Math.sin(Math.PI * u) * 0.34;
        w.stretch = 1 + 0.9 * Math.sin(Math.PI * clamp((T - 0.04) / 0.6, 0, 1));
        const sq = clamp(T / 0.08, 0, 1);
        w.sx = 1 + 0.08 * Math.sin(Math.PI * sq);
        w.sy = 1 - 0.25 * Math.sin(Math.PI * sq);
        g = T < 0.5 ? 1 : 0.4;
        w.bangS = T < 0.1 ? 0 : 1 + 0.6 * Math.max(0, 1 - (T - 0.1) / 0.18);
        w.bang.mesh.visible = T > 0.1;
        if (Math.random() < 0.25) sfx('click', 0.07, keyPick(), 0.05);
      } else if (w.mode === 'land') {
        const u = clamp(w.t / 0.45, 0, 1);
        w.sy = 1 - 0.3 * Math.sin(Math.PI * u) * (1 - u);
        w.sx = 1 + 0.06 * Math.sin(Math.PI * u) * (1 - u);
        w.jump = 0;
        w.stretch = 1;
        g = 0.6 * (1 - u);
        flash = 0.8 * (1 - u);
        if (w.t > 0.6) w.mode = 'idle';
      } else if (w.mode === 'idle') {
        w.jump = 0;
        w.stretch = 1;
        w.sx = w.sy = 1;
        g = w.charge > 0 ? 0.15 + (0.7 * w.charge) / CHARGE : Math.random() < 0.004 ? 0.5 : 0;
        if (w.bump > 0) {
          g = Math.max(g, 0.8 * w.bump);
          flash = 0.25 * w.bump;
          w.bump = Math.max(0, w.bump - dt * 5);
        }
      }
      if (!reduce) glitchRows(w.rowOff, g, dt);
      w.mat.uniforms.flash.value = flash;
      w.bang.mat.uniforms.flash.value = flash;
      layoutWord(w);
      if (w.bang.mesh.visible) {
        glitchRows(w.bang.rowOff, g, dt);
        layoutBang(w);
      }
    }

    if (refs.meterEl && refs.meterNameEl && refs.meterBarEl) {
      if (hot) {
        refs.meterEl.classList.add('on');
        refs.meterNameEl.textContent = hot.label;
        refs.meterBarEl.style.setProperty('--k', `${Math.round((hot.charge / CHARGE) * 100)}%`);
      } else {
        refs.meterEl.classList.remove('on');
      }
    }

    if (refs.readEl) {
      const deg = (r: number) => (r * 180) / Math.PI;
      const az = (((deg(lamp.yaw) % 360) + 360) % 360).toFixed(1);
      const elv = deg(lamp.pitch).toFixed(1);
      refs.readEl.innerHTML =
        currentLocale === 'ja'
          ? `方位 <b>${az}°</b><br>仰角 <b>${elv}°</b>`
          : `AZM <b>${az}°</b><br>ELV <b>${elv}°</b>`;
    }

    view.t += dt;
    if (view.state === 'startle' && view.t > STARTLE) {
      beginFly();
    } else if (view.state === 'fly') {
      drawFly(Math.min(1, view.t / FLY), false);
      if (view.t >= FLY) opened();
    } else if (view.state === 'return') {
      drawFly(Math.min(1, view.t / FLY), true);
      if (view.t >= FLY) landed();
    }
  }

  function fit() {
    if (disposed) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    const portrait = w / h < 0.8;
    const small = Math.min(w, h) < 620;
    camera.fov = portrait ? 50 : 38;
    const tv = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const th = tv * camera.aspect;
    if (small) {
      const top = portrait ? 92 : 70;
      const bot = portrait ? 96 : 64;
      const side = portrait ? 18 : 120;
      const fxr = (w - side * 2) / w;
      const fyr = (h - top - bot) / h;
      const d = Math.max(W / 2 / (th * fxr), (H / 2 + 0.25) / (tv * fyr));
      camBase.set(0, H * 0.5 + (portrait ? 0.9 : 0.35), Z1 + d);
      camera.setViewOffset(w, h, 0, -(top - bot) / 2, w, h);
    } else {
      const d = Math.max((W / 2 + 0.3) / th, (H / 2 + 0.5) / tv);
      camBase.set(0, H * 0.6, Z1 + d * (portrait ? 0.9 : 0.97));
      camera.clearViewOffset();
    }
    camera.updateProjectionMatrix();
    const r = Math.min(window.devicePixelRatio || 1, 2);
    refs.fxCanvas.width = Math.round(w * r);
    refs.fxCanvas.height = Math.round(h * r);
    fg?.setTransform(r, 0, 0, r, 0, 0);
  }

  function render(dt: number) {
    placeLamp();
    const tx = reduce ? 0 : mouse[0];
    const ty = reduce ? 0 : mouse[1];
    cam[0] += (tx - cam[0]) * Math.min(1, dt * 2);
    cam[1] += (ty - cam[1]) * Math.min(1, dt * 2);
    camera.position.set(camBase.x + cam[0] * 0.5, camBase.y - cam[1] * 0.3, camBase.z);
    camera.lookAt(camLook);
    const toCam = camera.position.clone().sub(A(HEAD)).normalize();
    const face = THREE.MathUtils.smoothstep(toCam.dot(A(lamp.dir)), 0.35, 0.9);
    bulbMat.color.setScalar((0.15 + 1.45 * U.on.value) * (1 - 0.5 * face));
    camera.updateMatrixWorld();
    if (!entered) placeGate();
    composer.render();
  }

  // ================= イベント登録 =================
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      closePage();
      return;
    }
    if (view.state !== 'room') return;
    keys.add(e.code);
    if (e.code.startsWith('Arrow')) e.preventDefault();
  };
  const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);
  const onBlur = () => keys.clear();

  const onCanvasDown = (e: PointerEvent) => {
    void initAudio();
    if (view.state === 'intro' && entered) {
      skipIntro();
      return;
    }
    if (dragId !== null || view.state !== 'room') return;
    dragId = e.pointerId;
    lastXY = downXY = [e.clientX, e.clientY];
    moved = 0;
    ptr.on = true;
    ptr.x = e.clientX;
    ptr.y = e.clientY;
    lamp.target = null;
    WEL.skip = true;
    try {
      cv.setPointerCapture(e.pointerId);
    } catch {
      // ignore pointer capture failure
    }
  };

  const onWinPointerMove = (e: PointerEvent) => {
    mouse[0] = e.clientX / window.innerWidth - 0.5;
    mouse[1] = e.clientY / window.innerHeight - 0.5;
    if (e.pointerType === 'mouse' || e.buttons) {
      ptr.on = true;
      ptr.x = e.clientX;
      ptr.y = e.clientY;
    }
  };
  const onWinPointerUp = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') ptr.on = false;
  };
  const onPointerLeave = () => {
    ptr.on = false;
  };

  const onCanvasMove = (e: PointerEvent) => {
    if (e.pointerId !== dragId) {
      if (e.pointerType === 'mouse') {
        cv.classList.toggle('point', Boolean(wordAt(e.clientX, e.clientY)));
      }
      return;
    }
    pend[0] += e.clientX - lastXY[0];
    pend[1] += e.clientY - lastXY[1];
    lastXY = [e.clientX, e.clientY];
    moved = Math.max(moved, Math.hypot(e.clientX - downXY[0], e.clientY - downXY[1]));
    if (moved > 6) dimTip();
  };

  const endDrag = (e: PointerEvent) => {
    if (e.pointerId !== dragId) return;
    dragId = null;
    if (moved < 6) {
      const w = wordAt(e.clientX, e.clientY);
      if (w) {
        lamp.target = w;
        dimTip();
      }
    }
  };

  const onVisibilityChange = () => {
    if (!AC) return;
    if (document.hidden) {
      void AC.suspend().catch(() => {});
    } else if (soundOn) {
      void AC.resume().catch(() => {});
    }
  };

  window.addEventListener('resize', fit);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  window.addEventListener('pointermove', onWinPointerMove);
  window.addEventListener('pointerup', onWinPointerUp);
  document.addEventListener('pointerleave', onPointerLeave);
  document.documentElement.addEventListener('mouseleave', onPointerLeave);
  document.addEventListener('visibilitychange', onVisibilityChange);
  cv.addEventListener('pointerdown', onCanvasDown);
  cv.addEventListener('pointermove', onCanvasMove);
  cv.addEventListener('pointerup', endDrag);
  cv.addEventListener('pointercancel', endDrag);

  fit();
  updDir();
  U.boot.value = LOGO_T;
  bootLook();

  let rafId = 0;
  let last = -1;
  function frame(now: number) {
    if (disposed) return;
    rafId = window.requestAnimationFrame(frame);
    if (last < 0) last = now;
    const dt = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    try {
      update(dt);
      render(dt);
    } catch (err) {
      console.error('[LinksLampEngine]', err);
    }
  }
  rafId = window.requestAnimationFrame(frame);

  // Webフォント読込後に走査線文字と粒子ロゴを生成（読込失敗・ブロッカー環境でも必ず900ms以内に起動）
  const safeFontLoad =
    typeof document.fonts?.load === 'function'
      ? Promise.all([
          document.fonts.load('800 220px Unbounded').catch(() => null),
          document.fonts.load('500 72px Unbounded').catch(() => null)
        ]).catch(() => null)
      : Promise.resolve(null);

  const fontReady = Promise.race([
    safeFontLoad,
    new Promise((resolve) => window.setTimeout(resolve, 900))
  ]);

  let gateGoneTimer: number | null = null;
  const bootSceneOnce = () => {
    if (disposed || started) return;
    drawMsg();
    buildWords();
    startIntro();
    started = true;
  };
  void fontReady.then(bootSceneOnce, bootSceneOnce);

  function enterFromGate() {
    if (entered || disposed) return;
    if (!started) {
      drawMsg();
      buildWords();
      startIntro();
      started = true;
    }
    bgmWanted = true;
    void initAudio();
    entered = true;
    callbacks.onGatePhase('leaving');
    gateGoneTimer = window.setTimeout(() => {
      if (!disposed) callbacks.onGatePhase('gone');
    }, 550);
  }

  function openCategory(category: LampSheetCategory) {
    if (disposed) return;
    if (view.state === 'open') {
      view.category = category;
      callbacks.onPrepareCategory(category);
      sfx('click', 0.45, 1.05);
      return;
    }
    if (!started) {
      drawMsg();
      buildWords();
      startIntro();
      started = true;
    }
    if (!entered) {
      entered = true;
      callbacks.onGatePhase('gone');
    }
    if (view.state === 'intro' || view.state === 'boot' || welBusy()) {
      skipIntro();
    }
    if (view.state !== 'room') return;

    dimTip();
    if (category !== 'all') {
      const targetWord = WORDS.find((w) => w.key === category);
      if (targetWord) {
        openWord(targetWord);
        return;
      }
    }
    void initAudio();
    view.word = null;
    view.category = 'all';
    callbacks.onPrepareCategory('all');
    callbacks.onHudHidden(true);
    lamp.target = null;
    beginFly();
  }

  function toggleSound() {
    soundOn = !soundOn;
    try {
      window.localStorage.setItem(SOUND_STORAGE_KEY, soundOn ? '1' : '0');
    } catch {
      // ignore storage errors
    }
    callbacks.onSoundChange(soundOn);
    if (master) master.gain.value = soundOn ? 0.8 : 0;
    if (soundOn) {
      bgmWanted = entered;
      void initAudio().then(() => {
        sfx('click', 0.5);
      });
    }
  }

  return {
    enterFromGate,
    openCategory,
    closeSheet: closePage,
    toggleSound,
    setLocale: (l: Locale) => {
      currentLocale = l;
    },
    destroy: () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      if (closeTimer !== null) window.clearTimeout(closeTimer);
      if (gateGoneTimer !== null) window.clearTimeout(gateGoneTimer);
      window.removeEventListener('resize', fit);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('pointermove', onWinPointerMove);
      window.removeEventListener('pointerup', onWinPointerUp);
      document.removeEventListener('pointerleave', onPointerLeave);
      document.documentElement.removeEventListener('mouseleave', onPointerLeave);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      cv.removeEventListener('pointerdown', onCanvasDown);
      cv.removeEventListener('pointermove', onCanvasMove);
      cv.removeEventListener('pointerup', endDrag);
      cv.removeEventListener('pointercancel', endDrag);

      if (introPts) {
        introPts.geometry.dispose();
        introPts.material.dispose();
        introPts = null;
      }
      for (const tex of disposableTextures) tex.dispose();
      for (const geo of disposableGeometries) geo.dispose();
      for (const mat of disposableMaterials) mat.dispose();
      composer.dispose();
      renderer.dispose();

      try {
        bgmSrc?.stop();
        keepSrc?.stop();
      } catch {
        // ignore stopped audio nodes
      }
      if (AC) {
        void AC.close().catch(() => {});
        AC = null;
      }
    }
  };
}
