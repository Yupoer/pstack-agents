#!/usr/bin/env node
// Web adapter for visual-verify: scripted scenarios in headless Google Chrome (playwright-core, no browser download),
// per viewport: event-driven recording OR still-per-step, ONE contact sheet per scenario x viewport, report.json assertions.
//
//   node web.mjs <scenario.json|.mjs> [--viewports phone,ipad,1280x720@2] [--scenarios a,b] [--mode video|shots]
//                [--out DIR] [--url URL|FILE] [--serial] [--fresh] [--headed] [--keep-frames] [--cursor]
//   node web.mjs --url <URL|FILE> [--viewports ..] [--mode shots]     quick check: load + no horizontal overflow
//
// Full schema: references/web.md. Core reuse: lib/media.mjs (buildScenario / buildStillSheet / contact-sheet.swift).
// Timeline: Chrome's screencast (page.screencast.start onFrame, JPEG frames with epoch-ms timestamps) is the recorder, so no
// Playwright ffmpeg download and no sync flash is needed: marker time = Date.now(), video time = (ts - first frame ts).
// Frames are muxed (stream copy, VFR) into a raw mkv with system ffmpeg and fed to buildScenario. Pages need no instrumentation;
// `[simv] ...` console lines the page prints itself (steps, metric) are merged in.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildScenario, buildStillSheet, ensureSheetTool, parseSimvPayload, run, sleep, webSheetCols } from './lib/media.mjs';
import { runAssertion } from './web/assert.mjs';
import { parseViewport } from './web/presets.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
let chromium;
try {
  ({ chromium } = createRequire(path.join(here, 'web/package.json'))('playwright-core'));
} catch {
  console.error(`playwright-core missing: cd ${path.join(here, 'web')} && PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm i`);
  process.exit(2);
}

const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : d; };
const flag = n => argv.includes(`--${n}`);
const VALUE_FLAGS = ['viewports', 'scenarios', 'mode', 'out', 'url', 'parallel'];
const positional = argv.find((a, i) => !a.startsWith('--') && !(i > 0 && VALUE_FLAGS.includes(argv[i - 1].slice(2))));
const t0 = Date.now();
const log = (...a) => console.error(`[web +${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);
const slug = s => s.replace(/^[a-z]+:\/\//, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'page';
const SCHEMES = ['light', 'dark'];

// ---------- scenario loading ----------
function toUrl(t, baseDir) {
  if (/^(https?|file|about|data):/i.test(t)) return t;
  if (/^(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(t)) return `http://${t}`;
  return pathToFileURL(path.resolve(baseDir, t.replace(/^~(?=\/)/, os.homedir()))).href;
}

async function loadScenarios() {
  const quickUrl = opt('url');
  let list;
  let baseDir = process.cwd();
  let file = null;
  if (positional) {
    file = path.resolve(positional);
    baseDir = path.dirname(file);
    if (/\.m?js$/.test(file)) {
      const mod = (await import(pathToFileURL(file).href)).default;
      list = typeof mod === 'function' ? await mod() : mod;
    } else {
      list = JSON.parse(fs.readFileSync(file, 'utf8'));
    }
    list = Array.isArray(list) ? list : list.scenarios ?? [list];
    if (quickUrl) list = list.map(s => ({ ...s, target: quickUrl }));
  } else if (quickUrl) {
    list = [{ name: slug(quickUrl), target: quickUrl, steps: [{ name: 'load', goto: true }], assert: [{ noHOverflow: true }, { noConsoleErrors: true }] }];
  } else {
    console.error('usage: web.mjs <scenario.json|.mjs> [--viewports a,b] [--mode shots]   |   web.mjs --url <URL|FILE> [--viewports a,b]');
    process.exit(2);
  }
  const only = opt('scenarios')?.split(',');
  list = list.filter(s => !only || only.includes(s.name));
  return { list, baseDir, file };
}

// ---------- step actions ----------
const loc = (page, x) => (typeof x === 'string' ? page.locator(x).first() : page.locator(x.sel).nth(x.nth ?? 0));
async function center(page, p) {
  if (Array.isArray(p)) return { x: p[0], y: p[1] };
  const b = await loc(page, p).boundingBox();
  if (!b) throw new Error(`no box for ${JSON.stringify(p)}`);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

async function act(page, a, env) {
  const o = typeof a.click === 'object' ? a.click : {};
  if (!['click', 'dblclick', 'hover', 'drag', 'waitFor', 'waitForFn', 'wait'].some(k => k in a)) env.mark(); // pointer/drag mark right before their dispatch
  if ('goto' in a) return page.goto(a.goto === true || a.goto === '' ? env.url : toUrl(a.goto, env.baseDir), { waitUntil: env.sc.waitUntil ?? 'load', timeout: 20_000 });
  if ('reload' in a) return page.reload({ waitUntil: env.sc.waitUntil ?? 'load' });
  // Pointer actions use real mouse events at the element centre (hit-tested like a user, ~10ms). Playwright's own click waits for
  // rAF-stability and adds ~300ms of dead time before the transition starts, which blurs onset timing; `strict: true` opts back in.
  if ('click' in a || 'dblclick' in a || 'hover' in a) {
    const k = ['click', 'dblclick', 'hover'].find(x => x in a);
    const l = loc(page, a[k]);
    if (a.strict || o.strict) return k === 'hover' ? l.hover() : l[k === 'click' ? 'click' : 'dblclick']({ button: o.button, force: o.force });
    await l.waitFor({ state: 'visible' });
    await l.scrollIntoViewIfNeeded();
    const b = await l.boundingBox();
    const pos = o.position ?? a.position;
    const x = b.x + (pos?.x ?? b.width / 2);
    const y = b.y + (pos?.y ?? b.height / 2);
    env.mark();
    await page.mouse.move(x, y);
    if (k !== 'hover') await page.mouse.click(x, y, { button: o.button, clickCount: k === 'dblclick' ? 2 : o.clickCount });
    return;
  }
  if ('tap' in a) return loc(page, a.tap).tap();
  if ('fill' in a) return loc(page, a.into).fill(String(a.fill));
  if ('type' in a) return a.into ? loc(page, a.into).pressSequentially(String(a.type), { delay: a.delay ?? 30 }) : page.keyboard.type(String(a.type), { delay: a.delay ?? 30 });
  if ('press' in a) return a.on ? loc(page, a.on).press(a.press) : page.keyboard.press(a.press);
  if ('select' in a) return loc(page, a.into).selectOption(a.select);
  if ('scroll' in a) {
    const s = a.scroll === 'bottom' ? { to: 'bottom' } : a.scroll === 'top' ? { y: 0 } : a.scroll;
    return page.evaluate(({ s, container, smooth }) => {
      const behavior = smooth ? 'smooth' : 'instant';
      const target = container ? document.querySelector(container) : null;
      const sc = target ?? window;
      if (s.sel) return document.querySelector(s.sel)?.scrollIntoView({ behavior, block: s.block ?? 'center' });
      if (s.to === 'bottom') return sc.scrollTo({ top: 1e9, behavior });
      if (s.by !== undefined) return sc.scrollBy({ top: s.by, left: s.byX ?? 0, behavior });
      return sc.scrollTo({ top: s.y, left: s.x, behavior });
    }, { s: typeof s === 'string' ? { sel: s } : s, container: a.in, smooth: a.smooth ?? s.smooth });
  }
  if ('drag' in a) {
    const d = a.drag;
    const from = await center(page, d.from);
    const to = await center(page, d.to);
    const n = d.steps ?? 12;
    await page.mouse.move(from.x, from.y);
    env.mark();
    await page.mouse.down();
    for (let i = 1; i <= n; i++) {
      await page.mouse.move(from.x + ((to.x - from.x) * i) / n, from.y + ((to.y - from.y) * i) / n);
      await sleep((d.ms ?? 300) / n);
    }
    return page.mouse.up();
  }
  if ('waitFor' in a) {
    const w = typeof a.waitFor === 'string' ? { sel: a.waitFor } : a.waitFor;
    return page.locator(w.sel).first().waitFor({ state: w.state ?? 'visible', timeout: w.timeout });
  }
  if ('waitForFn' in a) return page.waitForFunction(a.waitForFn, null, { timeout: a.timeout ?? 5000 });
  if ('eval' in a) {
    const v = await page.evaluate(a.eval);
    if (a.as) env.metrics.set(a.as, { value: v, pass: true });
    return v;
  }
  if ('resize' in a || 'setViewport' in a) return page.setViewportSize(a.resize ?? a.setViewport);
  if ('emulate' in a) return page.emulateMedia(a.emulate);
  if ('wait' in a) return sleep(a.wait);
  if ('run' in a) return a.run(page, env);
  throw new Error(`step has no known action: ${JSON.stringify(a).slice(0, 80)}`);
}

const ACTION_KEYS = ['goto', 'reload', 'click', 'dblclick', 'tap', 'hover', 'fill', 'type', 'press', 'select', 'scroll', 'drag', 'waitFor', 'waitForFn', 'eval', 'resize', 'setViewport', 'emulate', 'wait', 'run'];
const stepLabel = s => {
  if (s.name) return s.name;
  const k = ACTION_KEYS.find(x => x in s) ?? (s.do ? 'do' : 'step');
  const v = s[k];
  return `${k}${typeof v === 'string' ? ` ${v}` : ''}`.replace(/\s+/g, ' ').slice(0, 28);
};
const applies = (x, vp, scheme) => (!x.only || x.only.includes(vp.name) || x.only.includes(scheme)) && !(x.skip && (x.skip.includes(vp.name) || x.skip.includes(scheme)));

// Chrome's screencast emits nothing after a navigation / page-scale change until something repaints (blank video for pages in
// mobile emulation without a viewport meta). A transparent 1-frame outline on <html> forces one real frame.
const nudge = page => page.evaluate(() => new Promise(r => {
  document.documentElement.style.outline = '1px solid rgba(0,0,0,0.004)';
  requestAnimationFrame(() => { document.documentElement.style.outline = ''; requestAnimationFrame(r); });
})).catch(() => {});

function jpegSize(buf) {
  for (let i = 2; i + 9 < buf.length;) {
    if (buf[i] !== 0xff) { i++; continue; }
    const m = buf[i + 1];
    if (m >= 0xc0 && m <= 0xc2) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return { w: 0, h: 0 };
}

// Screencast JPEG frames (only emitted when the page changes) -> VFR mkv via ffmpeg's concat demuxer + stream copy.
async function muxFrames(frames, endTs, tmp) {
  const fs_ = frames.filter(f => f.data?.length).sort((a, b) => a.ts - b.ts);
  if (!fs_.length) return { path: null, t0: Date.now() };
  // Frames only arrive when the page changes: re-add the last one at the end so the video covers the final static state.
  const last = fs_[fs_.length - 1];
  fs_.push({ ts: Math.max(endTs, last.ts + 40), data: last.data });
  const dir = path.join(tmp, 'jpg');
  fs.mkdirSync(dir, { recursive: true });
  const lines = ['ffconcat version 1.0'];
  fs_.forEach((f, i) => {
    const file = path.join(dir, `${String(i).padStart(5, '0')}.jpg`);
    fs.writeFileSync(file, f.data);
    const next = i + 1 < fs_.length ? fs_[i + 1].ts : Math.max(endTs, f.ts + 40);
    lines.push(`file '${file}'`, `duration ${Math.max(0.001, (next - f.ts) / 1000).toFixed(4)}`);
  });
  lines.push(`file '${path.join(dir, `${String(fs_.length - 1).padStart(5, '0')}.jpg`)}'`);
  const list = path.join(tmp, 'frames.ffconcat');
  fs.writeFileSync(list, lines.join('\n'));
  const out = path.join(tmp, 'raw.mkv');
  // A mid-run viewport resize changes the JPEG size: letterbox everything to the first frame's size (re-encode) instead of stream copy.
  const dims = fs_.map(f => jpegSize(f.data));
  const mixed = dims.some(d => d.w !== dims[0].w || d.h !== dims[0].h);
  await run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list,
    ...(mixed ? ['-vf', `scale=${dims[0].w}:${dims[0].h}:force_original_aspect_ratio=decrease,pad=${dims[0].w}:${dims[0].h}:0:0:color=0x202024`, '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '12', '-pix_fmt', 'yuv420p'] : ['-c', 'copy']), out]);
  return { path: out, t0: fs_[0].ts };
}

// ---------- one scenario x viewport x scheme ----------
async function runUnit(browser, sc, vp, scheme, mode, ctxInfo) {
  const id = `${sc.name}.${vp.name}${ctxInfo.multiScheme ? `.${scheme}` : ''}`;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'simv-web-'));
  const outDir = ctxInfo.outDir;
  const env = { sc, url: ctxInfo.url, baseDir: ctxInfo.baseDir, metrics: new Map(), consoleErrors: [], assertTimeoutMs: sc.assertTimeoutMs ?? 1000, vp };
  const events = [];      // {name, ts, durationMs, probes, source}
  env.mark = () => {};
  const pageMetrics = []; // [simv] metric lines from the page
  const assertions = [];
  const stills = [];
  const notes = [];
  const lap = {};
  const vlog = m => { if (flag('verbose')) log(`${id}: ${m}`); };
  const video = mode === 'video';
  const cap = Math.min(1, 1280 / Math.max(vp.width, vp.height));
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.dpr ?? 1, isMobile: !!vp.mobile, hasTouch: !!vp.touch,
    colorScheme: scheme, reducedMotion: sc.reducedMotion ?? 'no-preference', userAgent: vp.userAgent, ...(sc.context ?? {}),
  });
  const page = await ctx.newPage();
  vlog('page ready');
  const pageT0 = Date.now();
  page.setDefaultTimeout(sc.actionTimeoutMs ?? 4000);
  page.on('console', msg => {
    const text = msg.text();
    const i = text.indexOf('[simv] ');
    if (i >= 0) {
      const p = parseSimvPayload(text.slice(i + 7));
      if (p?.kind === 'metric') { env.metrics.set(p.name, { value: p.value, pass: p.pass }); pageMetrics.push(p); }
      else if (p && !['sync', 'done'].includes(p.step)) events.push({ name: p.step, ts: Date.now(), durationMs: p.durationMs ?? 0, probes: p.probes, source: 'page' });
    } else if (msg.type() === 'error') env.consoleErrors.push(text);
  });
  page.on('pageerror', e => env.consoleErrors.push(`pageerror: ${String(e.message).split('\n')[0]}`));
  page.on('requestfailed', r => { if (!/favicon/.test(r.url())) env.consoleErrors.push(`requestfailed: ${r.url().slice(0, 80)}`); });

  try {
    const frames = [];
    if (video) {
      const first = new Promise(r => { env.firstFrame = r; });
      await page.screencast.start({
        size: { width: Math.round(vp.width * cap) & ~1, height: Math.round(vp.height * cap) & ~1 }, quality: 85,
        onFrame: f => { frames.push({ ts: f.timestamp, data: f.data }); env.firstFrame(); },
      });
      await Promise.race([first, sleep(3000)]);
      if (ctxInfo.cursor) await page.screencast.showActions({ cursor: 'pointer', duration: 400, style: { title: 'display:none' } }).catch(() => {});
    }
    vlog('recording');
    let steps = (sc.steps ?? []).filter(s => applies(s, vp, scheme));
    if (!steps.some(s => 'goto' in s) && !/^about:/.test(env.url)) steps = [{ name: 'load', goto: true }, ...steps];
    const settle = sc.settleMs ?? 150;
    for (const step of steps) {
      const name = stepLabel(step);
      const dur = video ? (step.durationMs ?? 0) : 0;
      const ev = { name, ts: Date.now(), durationMs: dur, probes: step.probes ?? (dur > 0 ? [0.2, 0.5, 1].map(f => Math.round(dur * f)) : undefined), source: 'runner' };
      if (dur > 0) events.push(ev); // motion: marker BEFORE the action so onset detection brackets the transition
      env.mark = () => { ev.ts = Date.now(); }; // refined to the instant the input is dispatched (after waits/scrolls)
      page.setDefaultTimeout(step.optional ? 800 : sc.actionTimeoutMs ?? 4000);
      try {
        for (const a of step.do ?? [step]) await act(page, a, env);
      } catch (e) {
        if (!step.optional) assertions.push({ name: `step:${name}`, pass: false, detail: String(e.message).split('\n')[0].slice(0, 160) });
        else notes.push(`optional step skipped: ${name}`);
      }
      if (video && ['goto', 'reload', 'resize', 'setViewport'].some(k => k in step || step.do?.some(d => k in d))) await nudge(page);
      await sleep(dur > 0 ? dur + (sc.motionSlackMs ?? 250) : (step.settleMs ?? settle));
      if (dur === 0) {
        if (video) events.push({ ...ev, ts: Date.now(), probes: step.probes ?? [0] }); // static: marker AFTER the state is reached
        else {
          const p = path.join(tmp, `s${String(stills.length).padStart(2, '0')}.png`);
          const buf = await page.screenshot({ path: p, scale: 'css', animations: sc.animations ?? 'disabled', caret: 'hide', fullPage: !!step.fullPage });
          stills.push({ name, path: p, w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) });
        }
      }
      for (const a of step.assert ?? []) if (applies(a, vp, scheme)) assertions.push(await runAssertion(page, a, env, name));
    }
    for (const a of sc.assert ?? []) if (applies(a, vp, scheme)) assertions.push(await runAssertion(page, a, env, 'end'));
    if (sc.failOnConsoleError) assertions.push(await runAssertion(page, { noConsoleErrors: true }, env, 'end'));
    vlog('steps done');
    if (video) await sleep(250);
    const lastTs = Date.now();
    if (video) await page.screencast.stop();
    await ctx.close();
    vlog('context closed');

    const base = {
      viewport: { name: vp.name, width: vp.width, height: vp.height, dpr: vp.dpr ?? 1 }, colorScheme: scheme, mode,
      console: { errors: env.consoleErrors.length, first: env.consoleErrors.slice(0, 3).map(s => s.slice(0, 120)) }, notes,
    };
    const sheetCols = typeof sc.sheetCols === 'object' ? sc.sheetCols[vp.name] : sc.sheetCols;
    const aspect = vp.width / vp.height;
    const sheetPath = path.join(outDir, `${id}.sheet.png`);
    const metricsForCore = pageMetrics.map(m => ({ name: `metric:${m.name}`, value: m.value, pass: m.pass, expect: m.expect }));
    let result;
    if (!video) {
      result = await buildStillSheet({ scenario: id, sheetPath, tmpDir: tmp, sheetTool: ctxInfo.sheetTool, stills, aspect, sheetCols: sheetCols ?? webSheetCols(aspect), assertions: [...assertions, ...metricsForCore.map(m => ({ name: m.name, pass: m.pass, detail: `value=${m.value}` }))] });
      if (ctxInfo.keepFrames) {
        const d = path.join(outDir, 'frames', id);
        fs.mkdirSync(d, { recursive: true });
        stills.forEach((s, i) => fs.copyFileSync(s.path, path.join(d, `${String(i).padStart(2, '0')}-${slug(s.name)}.png`)));
      }
    } else {
      const raw = await muxFrames(frames, lastTs, tmp);
      const origin = raw.t0;
      if (!raw.path) notes.push('screencast delivered no frames');
      const toRaw = ts => (ts - origin) / 1000;
      const evs = events.sort((x, y) => x.ts - y.ts).map(e => ({ name: e.name, tRaw: toRaw(e.ts), durationMs: e.durationMs, probes: e.probes, expectChange: false }));
      const mp4 = path.join(outDir, `${id}.mp4`);
      result = await buildScenario({
        scenario: id, raw: raw.path, outMp4: mp4, sheetPath, tmpDir: tmp, sheetTool: ctxInfo.sheetTool, crop: null,
        trim: { startS: 0, endS: toRaw(lastTs) + 0.1 }, events: evs, sheetCols: sheetCols ?? webSheetCols(aspect), metrics: metricsForCore, onsetThreshold: sc.onsetThreshold ?? 0.08,
      });
      result.assertions.unshift(...assertions);
      if (!evs.length) result.assertions.unshift({ name: 'steps', pass: false, detail: 'no steps ran' });
    }
    result.ok = result.assertions.every(a => a.pass);
    Object.assign(result, base);
    return result;
  } catch (err) {
    await ctx.close().catch(() => {});
    return { scenario: id, ok: false, steps: [], assertions: [...assertions, { name: 'runner', pass: false, detail: String(err.message).split('\n')[0] }], video: null, sheet: null, timings: lap };
  } finally {
    if (!flag('keep-tmp')) fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// ---------- main ----------
async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  }));
  return out;
}

async function main() {
  const { list, baseDir } = await loadScenarios();
  if (!list.length) throw new Error('no scenarios selected');
  const outDir = path.resolve(opt('out', path.join(os.tmpdir(), 'visual-verify', slug(positional ? path.basename(positional, path.extname(positional)) : (opt('url') ?? 'web')))));
  fs.mkdirSync(outDir, { recursive: true });
  const sheetToolP = ensureSheetTool(path.join(os.homedir(), '.cache/visual-verify'));
  const browser = await chromium.launch({ channel: process.env.SIMV_CHROME_PATH ? undefined : 'chrome', executablePath: process.env.SIMV_CHROME_PATH, headless: !flag('headed') });
  const browserVersion = browser.version();
  log(`browser ${browserVersion}`);
  const sheetTool = await sheetToolP;
  const vpFilter = opt('viewports')?.split(',');
  const units = [];
  for (const sc of list) {
    const target = sc.target ?? opt('url');
    const url = target ? toUrl(target, baseDir) : 'about:blank';
    const mode = opt('mode', flag('shots') ? 'shots' : sc.mode ?? 'video');
    const vps = (vpFilter ?? sc.viewports ?? ['phone', 'ipad', 'desktop']).map(parseViewport);
    const schemes = [].concat(sc.colorScheme ?? 'light').filter(s => SCHEMES.includes(s));
    for (const vp of vps) for (const scheme of (vp.colorScheme ? [vp.colorScheme] : schemes)) {
      units.push({ sc, vp, scheme, mode, info: { url, baseDir, outDir, sheetTool, multiScheme: schemes.length > 1, keepFrames: flag('keep-frames'), cursor: flag('cursor') || sc.cursor } });
    }
  }
  let results;
  try {
    results = await pool(units, flag('serial') ? 1 : Number(opt('parallel', 4)), u => runUnit(browser, u.sc, u.vp, u.scheme, u.mode, u.info));
  } finally {
    await browser.close();
  }
  // Append to an existing report.json (same adapter): replace scenarios with the same id, keep the rest.
  const reportPath = path.join(outDir, 'report.json');
  let prev = [];
  if (!flag('fresh') && fs.existsSync(reportPath)) {
    try { prev = JSON.parse(fs.readFileSync(reportPath, 'utf8')).scenarios ?? []; } catch { /* corrupt report: start over */ }
  }
  const ids = new Set(results.map(r => r.scenario));
  const scenarios = [...prev.filter(s => !ids.has(s.scenario)), ...results];
  const report = {
    adapter: 'web', ok: scenarios.every(s => s.ok), browser: `chrome ${browserVersion}`,
    timings: { totalS: +((Date.now() - t0) / 1000).toFixed(1) }, scenarios,
  };
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  for (const r of results) {
    const bad = r.assertions.filter(a => !a.pass);
    console.log(`${r.ok ? 'PASS' : 'FAIL'} ${r.scenario}  steps=${r.steps.length}  assertions=${r.assertions.length - bad.length}/${r.assertions.length}  sheet=${r.sheet}`);
    for (const a of bad) console.log(`  - ${a.name}: ${a.detail}`);
  }
  console.log(`total ${report.timings.totalS}s  report=${reportPath}`);
  process.exitCode = results.every(r => r.ok) ? 0 : 1;
}

main().catch(err => {
  console.error(err);
  process.exit(2);
});
