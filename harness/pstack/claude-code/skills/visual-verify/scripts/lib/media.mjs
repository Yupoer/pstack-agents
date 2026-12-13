// Generic media core for visual-verify. No project paths in here.
// buildScenario(): raw video + marker events (+ optional crop/trim) -> trimmed mp4, bracketing frames, ONE labelled contact sheet,
// scenario report. Needs ffmpeg/ffprobe on PATH and (macOS) swiftc for the label renderer (ffmpeg usually lacks drawtext).
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const sha = (buf, len = 16) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, len);

export function run(cmd, args, options = {}) {
  // ffmpeg runs niced so post-processing can overlap the next recording without starving the simulator.
  const [bin, binArgs] = cmd === 'ffmpeg' ? ['nice', ['-n', '10', 'ffmpeg', ...args]] : [cmd, args];
  return new Promise((resolve, reject) => {
    execFile(bin, binArgs, { maxBuffer: 512 * 1024 * 1024, encoding: 'utf8', ...options }, (err, stdout, stderr) => {
      if (err && !options.allowFail) reject(Object.assign(err, { stdout, stderr }));
      else resolve({ stdout, stderr, code: err?.code ?? 0 });
    });
  });
}

/** Compile (once, cached by source hash) the CoreText label renderer used for contact sheets. */
export async function ensureSheetTool(cacheDir) {
  const src = path.join(here, '..', 'contact-sheet.swift');
  const bin = path.join(cacheDir, `contact-sheet-${sha(fs.readFileSync(src), 8)}`);
  if (!fs.existsSync(bin)) {
    fs.mkdirSync(cacheDir, { recursive: true });
    await run('swiftc', ['-O', src, '-o', bin]);
  }
  return bin;
}

/**
 * Find the sync flash (a full-frame magenta overlay the app/page shows right when it emits `[simv] <scenario> sync`).
 * Returns first/last frame time (s, raw video timeline) or null.
 */
export async function findFlash(raw, { maxSeconds = 30 } = {}) {
  const { stdout } = await run('ffmpeg', ['-hide_banner', '-loglevel', 'quiet', '-t', String(maxSeconds), '-i', raw, '-an',
    '-vf', 'scale=64:-2,signalstats,metadata=mode=print:file=-', '-f', 'null', '-']);
  const frames = [];
  let cur = null;
  for (const line of stdout.split('\n')) {
    const pt = /pts_time:([\d.]+)/.exec(line);
    if (pt) {
      cur = { t: +pt[1] };
      frames.push(cur);
    }
    const kv = /lavfi\.signalstats\.(UAVG|VAVG)=([\d.]+)/.exec(line);
    if (kv && cur) cur[kv[1]] = +kv[2];
  }
  if (!frames.length) return null;
  const med = k => frames.map(f => f[k]).sort((a, b) => a - b)[Math.floor(frames.length / 2)];
  const mu = med('UAVG');
  const mv = med('VAVG');
  const score = f => (f.UAVG - mu) + (f.VAVG - mv);
  const peak = Math.max(...frames.map(score));
  if (!(peak > 8)) return null;
  const hits = frames.filter(f => score(f) > peak * 0.5);
  return { first: hits[0].t, last: hits[hits.length - 1].t };
}

/** Bounding box of the magenta flash region at time t (ignores white status-bar text outside the app area). */
export async function flashCrop(raw, t) {
  const { stderr } = await run('ffmpeg', ['-hide_banner', '-ss', String(Math.max(0, t)), '-i', raw, '-frames:v', '1',
    '-vf', "format=yuv444p,extractplanes=v,lutyuv=y='gt(val\\,180)*255',cropdetect=limit=24:round=2:reset=0:skip=0", '-f', 'null', '-'], { allowFail: true });
  const all = [...stderr.matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g)];
  if (!all.length) return null;
  const [, w, h, x, y] = all[all.length - 1];
  return { w: +w, h: +h, x: +x, y: +y };
}

const GRAY_W = 64;
const GRAY_H = 48;
const defaultProbes = d => (d > 0 ? [0.15, 0.4, 0.7, 1].map(f => Math.round(d * f)) : [100]);

/** Mean absolute difference between two gray frames (0-255). */
function mad(buf, a, b) {
  const size = GRAY_W * GRAY_H;
  let sum = 0;
  for (let i = 0; i < size; i++) sum += Math.abs(buf[a * size + i] - buf[b * size + i]);
  return sum / size;
}

/**
 * opts:
 *  scenario, raw, outMp4 (optional), sheetPath, tmpDir, sheetTool,
 *  trim {startS, endS} on the raw timeline, crop {w,h,x,y}|null,
 *  events [{name, tRaw (s), durationMs, probes?}], metrics [{name,value,pass,expect}],
 *  fps (30), sheetWidth (1600), onsetThreshold (0.6), sheetCols, sheetCrop {w,h,x,y} (tile region inside the cropped video)
 * Probes are ms after the detected visual onset of each step (fallback: after the marker if nothing changed).
 */
export async function buildScenario(opts) {
  const { scenario, raw, sheetPath, tmpDir, sheetTool, trim, crop, events, metrics = [] } = opts;
  const fps = opts.fps ?? 30;
  const sheetWidth = opts.sheetWidth ?? 1600;
  const thr = opts.onsetThreshold ?? 0.6;
  const timings = {};
  const lap = async (name, fn) => {
    const s = Date.now();
    try { return await fn(); } finally { timings[name] = +((Date.now() - s) / 1000).toFixed(1); }
  };
  const mp4 = opts.outMp4 ?? path.join(tmpDir, `${scenario}.mp4`);
  fs.mkdirSync(path.dirname(mp4), { recursive: true });
  fs.mkdirSync(path.dirname(sheetPath), { recursive: true });
  const grayBin = path.join(tmpDir, `${scenario}.gray`);

  const cropF = crop ? `crop=${crop.w}:${crop.h}:${crop.x}:${crop.y},` : '';
  const input = ['-y', '-hide_banner', '-loglevel', 'error'];
  if (trim?.startS) input.push('-ss', trim.startS.toFixed(3));
  if (trim?.endS) input.push('-to', trim.endS.toFixed(3));
  input.push('-i', raw, '-an');
  await lap('encode', () => run('ffmpeg', [...input,
    '-filter_complex', `[0:v]${cropF}fps=${fps},scale=trunc(iw/2)*2:trunc(ih/2)*2,split=2[enc][g];[g]scale=${GRAY_W}:${GRAY_H}:flags=area,format=gray[gray]`,
    '-map', '[enc]', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-g', String(fps), '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4,
    '-map', '[gray]', '-f', 'rawvideo', grayBin,
  ]));
  const gray = fs.readFileSync(grayBin);
  const frameCount = Math.floor(gray.length / (GRAY_W * GRAY_H));
  const startS = trim?.startS ?? 0;

  const evs = [...events].sort((a, b) => a.tRaw - b.tRaw);
  const steps = evs.map((e, i) => {
    const offsetMs = Math.round((e.tRaw - startS) * 1000);
    const fm = Math.min(frameCount - 1, Math.max(0, Math.round((e.tRaw - startS) * fps)));
    const winEnd = i + 1 < evs.length ? Math.round((evs[i + 1].tRaw - startS) * fps) - 1 : frameCount - 1;
    const step = { name: e.name, offsetMs, durationMs: e.durationMs ?? 0, onsetMs: null, activeMs: null, frames: [], fm };
    if (e.durationMs > 0 || e.expectChange) {
      const ref = Math.max(0, fm - 1);
      let onset = -1;
      for (let k = fm; k <= Math.min(winEnd, frameCount - 1); k++) {
        if (mad(gray, k, ref) > thr) { onset = k; break; }
      }
      // A stalled JS thread can render a step after the next marker fired; look 1s further before giving up.
      if (onset < 0) {
        for (let k = winEnd + 1; k <= Math.min(winEnd + fps, frameCount - 1); k++) {
          if (mad(gray, k, ref) > thr) { onset = k; step.late = true; break; }
        }
      }
      if (onset >= 0) {
        let lastActive = onset;
        let quiet = 0;
        for (let k = onset + 1; k < frameCount && quiet < 6; k++) {
          if (mad(gray, k, k - 1) > 0.25) { lastActive = k; quiet = 0; } else quiet++;
        }
        step.onsetIdx = onset;
        step.onsetMs = Math.round((onset / fps) * 1000) - offsetMs;
        step.activeMs = Math.round(((lastActive - onset) / fps) * 1000);
      }
    }
    const base = step.onsetIdx ?? fm;
    const probes = e.probes?.length ? e.probes : defaultProbes(e.durationMs ?? 0);
    step.frames = probes.map(p => ({ probeMs: p, n: Math.min(frameCount - 1, Math.max(0, base + Math.round((p * fps) / 1000))) }));
    return step;
  });

  const wanted = [...new Set(steps.flatMap(s => s.frames.map(f => f.n)))].sort((a, b) => a - b);
  const sc = opts.sheetCrop ?? null;
  const aspect = sc ? sc.w / sc.h : (crop ? crop.w / crop.h : Number((await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0:s=x', mp4])).stdout.trim().split('x').reduce((w, h) => w / h)));
  const cols0 = opts.sheetCols ?? (aspect >= 1 ? 6 : Math.floor(sheetWidth / (330 * aspect + 4)));
  const tileW = Math.floor(sheetWidth / cols0) - 4;
  const tileH = Math.round(tileW / aspect);
  const cols = Math.max(1, Math.floor(sheetWidth / (tileW + 4)));
  const framesDir = path.join(tmpDir, `frames-${scenario}`);
  fs.mkdirSync(framesDir, { recursive: true });
  if (wanted.length) {
    const select = wanted.map(n => `eq(n\\,${n})`).join('+');
    await lap('frames', () => run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-i', mp4,
      '-vf', `select='${select}',${sc ? `crop=${sc.w}:${sc.h}:${sc.x}:${sc.y},` : ''}scale=${tileW}:${tileH}:flags=area`, '-fps_mode', 'passthrough', path.join(framesDir, 'f%04d.png')]));
  }
  const idx = new Map(wanted.map((n, i) => [n, i + 1]));
  const tiles = [];
  steps.forEach((s, si) => s.frames.forEach(f => {
    f.videoT = +(f.n / fps).toFixed(3);
    f.tile = path.join(framesDir, `f${String(idx.get(f.n)).padStart(4, '0')}.png`);
    tiles.push({ path: f.tile, label: `${s.name} +${f.probeMs}ms${s.onsetMs == null && s.durationMs > 0 ? ' NOONSET' : ''}`, group: si });
  }));
  const manifest = path.join(tmpDir, `sheet-${scenario}.json`);
  fs.writeFileSync(manifest, JSON.stringify({ out: sheetPath, width: sheetWidth, cols, tileW, tileH, title: `${scenario}  ${steps.length} steps  (+ms after visual onset)`, tiles }));
  await lap('sheet', () => run(sheetTool, [manifest]));

  const dur = Number((await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', mp4])).stdout);
  const assertions = [];
  for (const s of steps) {
    if (s.durationMs > 0) assertions.push({ name: `changes:${s.name}`, pass: s.onsetMs != null, detail: s.onsetMs == null ? 'no visual change after marker' : `onset +${s.onsetMs}ms after marker${s.late ? ' (after the next step marker: JS stall)' : ''}, active ${s.activeMs}ms` });
  }
  for (const m of metrics) assertions.push({ name: m.name, pass: m.pass, detail: `value=${m.value}${m.expect ? ` expect ${m.expect}` : ''}` });
  return {
    scenario,
    ok: assertions.every(a => a.pass),
    steps: steps.map(({ fm, onsetIdx, ...s }) => ({ ...s, frames: s.frames.map(({ n, ...f }) => f) })),
    assertions,
    video: { path: mp4, durationS: +dur.toFixed(2), crop: crop ?? null, fps, trim: trim ?? null },
    sheet: sheetPath,
    timings,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Added for the web adapter (used by web.mjs; ios-sim.mjs keeps its own copy of the marker parser and is untouched).
// ---------------------------------------------------------------------------------------------------------------

/**
 * Parse the payload of a `[simv] ...` line (text after the prefix).
 *   "<scenario> <step> [durationMs] [probes=a,b,c]"  -> { kind: 'step', scenario, step, durationMs?, probes? }
 *   "metric <name> <value> [pass=1|0] [expect=...]"   -> { kind: 'metric', name, value, pass, expect? }
 */
export function parseSimvPayload(payload) {
  const m = /^(\S+)(?: (\S+))?(?: (.*))?$/.exec(payload.trim());
  if (!m) return null;
  const [, a, b, rest = ''] = m;
  const kv = {};
  for (const x of rest.matchAll(/(\w+)=("(?:[^"\\]|\\.)*"?|\S+)/g)) {
    let v = x[2];
    if (v.startsWith('"')) { try { v = JSON.parse(v); } catch { v = v.replace(/^"|"$/g, ''); } }
    kv[x[1]] = v;
  }
  if (a === 'metric') {
    return { kind: 'metric', name: b, value: rest.split(' ')[0], pass: kv.pass == null ? true : kv.pass === '1', expect: kv.expect };
  }
  const first = rest.split(' ')[0] ?? '';
  return {
    kind: 'step', scenario: a, step: b,
    durationMs: /^\d+$/.test(first) ? Number(first) : undefined,
    probes: kv.probes ? kv.probes.split(',').map(Number) : undefined,
  };
}

/** Default contact-sheet columns for a tile aspect (w/h) when the caller does not choose: web favours larger tiles. */
export const webSheetCols = aspect => (aspect >= 1 ? 4 : 6);

/**
 * Still-image variant of buildScenario (no video): one tile per step, same sheet tool, same scenario-report shape.
 * opts: scenario, sheetPath, tmpDir, sheetTool, stills [{name, path, w, h}], aspect (w/h of the tile), sheetCols?, sheetWidth?,
 *       assertions [{name, pass, detail}]
 * Stills whose aspect differs from the tile (e.g. full-page captures) are letterboxed with ffmpeg so the sheet tool never stretches them.
 */
export async function buildStillSheet(opts) {
  const { scenario, sheetPath, tmpDir, sheetTool, stills, aspect, assertions = [] } = opts;
  const sheetWidth = opts.sheetWidth ?? 1600;
  const t0 = Date.now();
  const cols0 = opts.sheetCols ?? (aspect >= 1 ? 6 : Math.floor(sheetWidth / (330 * aspect + 4)));
  const tileW = Math.floor(sheetWidth / cols0) - 4;
  const tileH = Math.round(tileW / aspect);
  const cols = Math.max(1, Math.floor(sheetWidth / (tileW + 4)));
  fs.mkdirSync(path.dirname(sheetPath), { recursive: true });
  const tiles = await Promise.all(stills.map(async (s, i) => {
    let p = s.path;
    if (s.w && s.h && Math.abs(s.w / s.h - aspect) / aspect > 0.02) {
      p = path.join(tmpDir, `${scenario}-fit-${i}.png`);
      await run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-i', s.path, '-vf',
        `scale=${tileW * 2}:${tileH * 2}:force_original_aspect_ratio=decrease,pad=${tileW * 2}:${tileH * 2}:(ow-iw)/2:0:color=0x1b1b1e`, '-frames:v', '1', p]);
    }
    return { path: p, label: s.name, group: i };
  }));
  const manifest = path.join(tmpDir, `sheet-${scenario}.json`);
  fs.writeFileSync(manifest, JSON.stringify({ out: sheetPath, width: sheetWidth, cols, tileW, tileH, title: `${scenario}  ${stills.length} stills`, tiles }));
  await run(sheetTool, [manifest]);
  return {
    scenario,
    ok: assertions.every(a => a.pass),
    steps: stills.map((s, i) => ({ name: s.name, offsetMs: null, durationMs: 0, onsetMs: null, activeMs: null, frames: [{ probeMs: 0, videoT: null, tile: tiles[i].path }] })),
    assertions,
    video: null,
    sheet: sheetPath,
    timings: { sheet: +((Date.now() - t0) / 1000).toFixed(1) },
  };
}
