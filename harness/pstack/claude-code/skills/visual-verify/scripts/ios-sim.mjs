#!/usr/bin/env node
// iOS simulator adapter for visual-verify: ONE Hermes bundle for all scenarios, scenario chosen by a launch argument,
// event-driven recording (stops on `[simv] <scenario> done`), per-scenario contact sheet + report.json.
//
//   node ios-sim.mjs --config sim-verify.config.json [--scenarios a,b] [--out DIR] [--artifacts DIR] [--force-build] [--keep-raw] [--restore APP]
//
// Config (paths relative to the config file):
//   udid, bundleId, baseApp (Release .app whose native modules match the JS), appRoot (RN/Expo app dir), entry (standalone RN entry,
//   relative to appRoot), hashPaths (files/dirs whose content decides bundle cache hits), launchArg (e.g. "-DemoMode"),
//   scenarios [..], outputs {scenario: file.mp4}, outDir, artifactDir, hermesc?, expo?,
//   sheet? {scenario: {cols, crop: {w,h,x,y}}} tile layout / region of the cropped video shown on the sheet
//
// App contract (shared by all adapters), via console.error (Release builds only surface errors):
//   [simv] <scenario> sync                      magenta full-frame flash laid out; timeline clock starts here
//   [simv] <scenario> <step> [durationMs] [probes=a,b,c]    a step's action fired
//   [simv] <scenario> done
//   [simv] metric <name> <value> [pass=1|0] [expect="..."]
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildScenario, ensureSheetTool, findFlash, flashCrop, run, sha, sleep } from './lib/media.mjs';

const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : d; };
const flag = n => argv.includes(`--${n}`);
const configPath = path.resolve(opt('config', 'sim-verify.config.json'));
const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
const rel = p => (path.isAbsolute(p) ? p : path.resolve(path.dirname(configPath), p));
const home = p => p.replace(/^~(?=\/)/, os.homedir());

const appRoot = rel(cfg.appRoot);
const UDID = process.env.SIMV_UDID ?? cfg.udid;
const BUNDLE_ID = cfg.bundleId;
const scenarios = opt('scenarios', cfg.scenarios.join(',')).split(',').filter(Boolean);
const artifactDir = home(opt('artifacts', cfg.artifactDir));
const outDir = home(opt('out', cfg.outDir));
const verifyDir = path.join(outDir, 'verify');
const baseApp = rel(home(cfg.baseApp));
const workApp = path.join(artifactDir, 'work/demo.app');
const hermesc = path.join(appRoot, cfg.hermesc ?? 'node_modules/hermes-compiler/hermesc/osx-bin/hermesc');
const expo = path.join(appRoot, cfg.expo ?? 'node_modules/.bin/expo');
const HARD_TIMEOUT_MS = cfg.hardTimeoutMs ?? 60_000;
const FLASH_AFTER_S = 0.12;
const DEMO_MARKER = '.visual-verify-demo';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'simv-'));
const t0 = Date.now();
const timing = {};
const log = (...a) => console.error(`[ios-sim +${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);
const lap = async (name, fn) => {
  const s = Date.now();
  try { return await fn(); } finally { timing[name] = +((Date.now() - s) / 1000).toFixed(1); }
};
for (const s of scenarios) if (!cfg.scenarios.includes(s)) throw new Error(`unknown scenario ${s}`);

// ---------- bundle cache ----------
function walk(p, out = []) {
  const st = fs.statSync(p, { throwIfNoEntry: false });
  if (!st) return out;
  if (st.isFile()) {
    out.push(p);
    return out;
  }
  for (const e of fs.readdirSync(p, { withFileTypes: true })) {
    if (e.name === '__tests__' || e.name === 'node_modules' || /\.test\.[jt]sx?$/.test(e.name)) continue;
    walk(path.join(p, e.name), out);
  }
  return out;
}
function contentHash() {
  const h = crypto.createHash('sha256');
  const files = cfg.hashPaths.flatMap(p => walk(path.join(appRoot, p))).sort();
  for (const f of files) h.update(path.relative(appRoot, f)).update('\0').update(fs.readFileSync(f)).update('\0');
  return h.digest('hex').slice(0, 16);
}

async function ensureBundle() {
  const hash = contentHash();
  const stamp = path.join(artifactDir, 'work/bundle.hash');
  const bundle = path.join(workApp, 'main.jsbundle');
  if (!flag('force-build') && fs.existsSync(bundle) && fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8').trim() === hash) {
    log(`bundle cache HIT ${hash}`);
    return { hash, hit: true };
  }
  log(`bundle cache MISS ${hash}: export + hermesc + codesign`);
  if (!fs.existsSync(workApp)) {
    fs.mkdirSync(path.dirname(workApp), { recursive: true });
    await run('cp', ['-R', baseApp, workApp]);
  }
  const js = path.join(tmp, 'demo.js');
  await lap('export', () => run(expo, ['export:embed', '--platform', 'ios', '--dev', 'false', '--entry-file', cfg.entry,
    '--bundle-output', js, '--assets-dest', workApp], { cwd: appRoot }));
  await lap('hermesc', () => run(hermesc, ['-w', '-emit-binary', '-O', '-out', bundle, js]));
  await lap('codesign', () => run('codesign', ['--force', '--deep', '--sign', '-', workApp]));
  fs.writeFileSync(stamp, hash);
  return { hash, hit: false };
}

async function ensureInstalled() {
  await run('xcrun', ['simctl', 'bootstatus', UDID, '-b'], { allowFail: true });
  const want = sha(fs.readFileSync(path.join(workApp, 'main.jsbundle')));
  const cur = await run('xcrun', ['simctl', 'get_app_container', UDID, BUNDLE_ID, 'app'], { allowFail: true });
  const container = cur.code === 0 ? cur.stdout.trim() : null;
  const installedBundle = container ? path.join(container, 'main.jsbundle') : null;
  if (installedBundle && fs.existsSync(installedBundle) && sha(fs.readFileSync(installedBundle)) === want) {
    log('sim already has this bundle; skip install');
    return false;
  }
  await run('xcrun', ['simctl', 'terminate', UDID, BUNDLE_ID], { allowFail: true });
  // Our own demo app already installed (marker file): swapping the bundle and assets is enough and much faster than a full install.
  if (container && fs.existsSync(path.join(container, DEMO_MARKER))) {
    await run('rsync', ['-a', '--checksum', '--exclude', 'Frameworks', '--exclude', 'PlugIns', '--exclude', '_CodeSignature', `${workApp}/`, `${container}/`]);
    log('swapped bundle into installed demo app');
    return true;
  }
  fs.writeFileSync(path.join(workApp, DEMO_MARKER), 'visual-verify demo app\n');
  await run('xcrun', ['simctl', 'install', UDID, workApp]);
  log('installed demo app');
  return true;
}

// ---------- marker stream ----------
const events = [];
const waiters = [];
let current = null;
const LINE = /^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\.\d+)\S*\s+\S+\s+.*?\[simv\] (.*?)['"]?\s*$/;

function unquote(v) {
  try { return JSON.parse(v); } catch { return v.replace(/^"|"$/g, ''); }
}

function parsePayload(ts, payload) {
  const m = /^(\S+)(?: (\S+))?(?: (.*))?$/.exec(payload);
  if (!m) return null;
  const [, a, b, rest = ''] = m;
  const kv = {};
  for (const x of rest.matchAll(/(\w+)=("(?:[^"\\]|\\.)*"?|\S+)/g)) kv[x[1]] = x[2].startsWith('"') ? unquote(x[2]) : x[2];
  if (a === 'metric') {
    const [value] = rest.split(' ');
    return { ts, kind: 'metric', scenario: current, name: b, value, pass: kv.pass == null ? true : kv.pass === '1', expect: kv.expect };
  }
  const dur = /^\d+$/.test(rest.split(' ')[0] ?? '') ? Number(rest.split(' ')[0]) : undefined;
  return {
    ts, kind: 'step', scenario: a, step: b, durationMs: dur,
    probes: kv.probes ? kv.probes.split(',').map(Number) : undefined,
  };
}

function startLogStream() {
  const proc = spawn('xcrun', ['simctl', 'spawn', UDID, 'log', 'stream', '--style', 'compact',
    '--predicate', 'eventMessage CONTAINS "[simv]"'], { stdio: ['ignore', 'pipe', 'ignore'] });
  let buf = '';
  proc.stdout.on('data', chunk => {
    buf += chunk;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      const m = LINE.exec(line);
      if (!m) continue;
      const ev = parsePayload(new Date(m[1].replace(' ', 'T')).getTime(), m[2]);
      if (!ev) continue;
      const key = JSON.stringify([ev.kind, ev.scenario, ev.step ?? ev.name, ev.ts]);
      if (events.some(e => e.key === key)) continue;
      ev.key = key;
      events.push(ev);
      for (const w of [...waiters]) w(ev);
    }
  });
  return new Promise(resolve => {
    const t = setTimeout(() => resolve(proc), 2500);
    proc.stdout.once('data', () => { clearTimeout(t); setTimeout(() => resolve(proc), 150); });
  });
}

function waitFor(scenario, step, timeoutMs) {
  return new Promise((resolve, reject) => {
    const hit = events.find(e => e.kind === 'step' && e.scenario === scenario && e.step === step);
    if (hit) return resolve(hit);
    const timer = setTimeout(() => {
      waiters.splice(waiters.indexOf(w), 1);
      reject(new Error(`timeout waiting for [simv] ${scenario} ${step}`));
    }, timeoutMs);
    const w = ev => {
      if (ev.kind === 'step' && ev.scenario === scenario && ev.step === step) {
        clearTimeout(timer);
        waiters.splice(waiters.indexOf(w), 1);
        resolve(ev);
      }
    };
    waiters.push(w);
  });
}

// ---------- recording ----------
// One app launch serves the whole scenario list (the app advances by itself and pauses between scenarios);
// each scenario gets its own recorder so post-processing can start while the next one records.
async function startRecorder(raw) {
  const proc = spawn('xcrun', ['simctl', 'io', UDID, 'recordVideo', '--codec=h264', '--force', raw], { stdio: ['ignore', 'ignore', 'pipe'] });
  const exited = new Promise(r => proc.on('exit', r));
  activeRec = proc;
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('recordVideo did not start')), 15000);
    proc.stderr.on('data', d => {
      if (String(d).includes('Recording started')) { clearTimeout(timer); resolve(); }
    });
  });
  return { proc, exited, raw };
}

async function stopRecorder(rec) {
  rec.proc.kill('SIGINT');
  await rec.exited;
}

async function recordSession(list, onRecorded) {
  let rec = await startRecorder(path.join(tmp, `raw-${list[0]}.mp4`));
  await run('xcrun', ['simctl', 'launch', '--terminate-running-process', UDID, BUNDLE_ID, cfg.launchArg, list.join(',')]);
  for (let i = 0; i < list.length; i++) {
    current = list[i];
    let timedOut = false;
    try {
      await waitFor(list[i], 'done', HARD_TIMEOUT_MS);
    } catch (e) {
      timedOut = true;
      log(String(e));
    }
    await sleep(250);
    await stopRecorder(rec);
    const finished = { raw: rec.raw, timedOut };
    if (!timedOut && i + 1 < list.length) {
      current = list[i + 1];
      rec = await startRecorder(path.join(tmp, `raw-${list[i + 1]}.mp4`));
      log(`record ${list[i + 1]}`);
    }
    // Post-processing waits for the next scenario's sync flash so it cannot slow that recorder's start (a late start loses the flash).
    const afterSync = i + 1 < list.length && !timedOut ? waitFor(list[i + 1], 'sync', 20_000).catch(() => undefined) : Promise.resolve();
    onRecorded(list[i], finished, afterSync);
    if (timedOut) break;
  }
}

async function processScenario(scenario, rec, sheetTool) {
  const evs = events.filter(e => e.scenario === scenario);
  const sync = evs.find(e => e.kind === 'step' && e.step === 'sync');
  const done = evs.find(e => e.kind === 'step' && e.step === 'done');
  const fail = (name, detail) => ({ scenario, ok: false, steps: [], assertions: [{ name, pass: false, detail }], video: null, sheet: null, timings: {} });
  if (!sync) return fail('marker:sync', 'no [simv] sync marker (demo did not start, or the log stream missed it)');
  const flash = await findFlash(rec.raw);
  if (!flash) {
    const keep = path.join(artifactDir, 'failed', `${scenario}.mp4`);
    fs.mkdirSync(path.dirname(keep), { recursive: true });
    fs.copyFileSync(rec.raw, keep);
    return fail('flash', `sync flash not found in video (raw kept at ${keep})`);
  }
  let crop = null;
  for (const t of [flash.first - 0.002, flash.last - 0.002, flash.first + 0.02]) {
    crop = await flashCrop(rec.raw, t);
    if (crop) break;
  }
  if (!crop) return fail('crop', 'cropdetect on the flash frame failed');
  const toRaw = ev => flash.first + (ev.ts - sync.ts) / 1000;
  const steps = evs.filter(e => e.kind === 'step' && !['sync', 'done'].includes(e.step)).map(e => ({
    name: e.step, tRaw: toRaw(e), durationMs: e.durationMs ?? 0, probes: e.probes, expectChange: false,
  }));
  const out = path.join(outDir, cfg.outputs?.[scenario] ?? `${scenario}.mp4`);
  const result = await buildScenario({
    scenario, raw: rec.raw, outMp4: out, sheetPath: path.join(verifyDir, `${path.basename(out, '.mp4')}.sheet.png`),
    tmpDir: tmp, sheetTool, crop, trim: { startS: flash.last + FLASH_AFTER_S, endS: (done ? toRaw(done) : steps.at(-1).tRaw + 2) + 0.5 },
    events: steps, sheetCols: cfg.sheet?.[scenario]?.cols, sheetCrop: cfg.sheet?.[scenario]?.crop,
    metrics: evs.filter(e => e.kind === 'metric').map(m => ({ name: m.name, value: m.value, pass: m.pass, expect: m.expect })),
  });
  result.assertions.unshift({ name: 'marker:done', pass: Boolean(done) && !rec.timedOut, detail: done ? 'done marker seen' : 'hard timeout hit' });
  result.ok = result.assertions.every(a => a.pass);
  return result;
}

let activeRec = null;
function killRecorder() {
  activeRec?.kill('SIGINT');
}
process.on('exit', killRecorder);

async function main() {
  await run('pkill', ['-INT', '-f', `simctl io ${UDID} recordVideo`], { allowFail: true });
  fs.mkdirSync(verifyDir, { recursive: true });
  fs.mkdirSync(artifactDir, { recursive: true });
  const sheetToolP = lap('sheet-tool', () => ensureSheetTool(path.join(artifactDir, 'bin')));
  const build = await lap('build', ensureBundle);
  const [sheetTool] = await Promise.all([sheetToolP, lap('install', ensureInstalled)]);
  const logProc = await startLogStream();
  const byName = new Map();
  const CAPTURE_FAILURES = ['marker:sync', 'flash', 'crop', 'session'];
  try {
    let todo = scenarios;
    for (let attempt = 1; attempt <= 2 && todo.length; attempt++) {
      if (attempt > 1) {
        log(`retrying capture failures: ${todo.join(', ')}`);
        for (const sc of todo) events.splice(0, events.length, ...events.filter(e => e.scenario !== sc));
      }
      const pending = [];
      log(`record ${todo[0]}`);
      await lap(attempt === 1 ? 'record' : 'record-retry', () => recordSession(todo, (scenario, rec, afterSync) => {
        // Post-process while the next scenario records; results are collected by scenario name.
        pending.push(afterSync.then(() => lap(`process:${scenario}${attempt > 1 ? '-retry' : ''}`, () => processScenario(scenario, rec, sheetTool))).then(r => {
          if (!flag('keep-raw')) fs.rmSync(rec.raw, { force: true });
          return r;
        }));
      }));
      for (const r of await Promise.all(pending)) byName.set(r.scenario, r);
      todo = scenarios.filter(sc => !byName.get(sc) || byName.get(sc).assertions.some(a => !a.pass && CAPTURE_FAILURES.includes(a.name)));
    }
    for (const sc of scenarios) {
      if (!byName.has(sc)) byName.set(sc, { scenario: sc, ok: false, steps: [], assertions: [{ name: 'session', pass: false, detail: 'not reached (earlier scenario timed out)' }], video: null, sheet: null, timings: {} });
    }
  } finally {
    logProc.kill('SIGTERM');
    killRecorder();
    await run('xcrun', ['simctl', 'terminate', UDID, BUNDLE_ID], { allowFail: true });
  }
  const reports = scenarios.map(sc => byName.get(sc));
  const restore = opt('restore');
  if (restore) await run('xcrun', ['simctl', 'install', UDID, restore]);
  timing.totalS = +((Date.now() - t0) / 1000).toFixed(1);
  let sha1 = 'unknown';
  try { sha1 = (await run('git', ['rev-parse', '--short=8', 'HEAD'], { cwd: appRoot })).stdout.trim(); } catch { /* not a git checkout */ }
  const result = {
    adapter: 'ios-sim',
    ok: reports.every(r => r.ok),
    source: { sha: sha1, bundleHash: build.hash, bundleCacheHit: build.hit },
    simStateAfter: restore ? `restored ${restore}` : 'demo app left installed',
    timings: timing,
    scenarios: reports,
  };
  fs.writeFileSync(path.join(verifyDir, 'report.json'), `${JSON.stringify(result, null, 2)}\n`);
  for (const r of reports) {
    const bad = r.assertions.filter(a => !a.pass);
    console.log(`${r.ok ? 'PASS' : 'FAIL'} ${r.scenario}  steps=${r.steps.length}  assertions=${r.assertions.length - bad.length}/${r.assertions.length}  sheet=${r.sheet}`);
    for (const a of bad) console.log(`  - ${a.name}: ${a.detail}`);
  }
  console.log(`total ${timing.totalS}s  bundleCacheHit=${build.hit}  report=${path.join(verifyDir, 'report.json')}`);
  if (!flag('keep-raw')) fs.rmSync(tmp, { recursive: true, force: true });
  process.exitCode = result.ok ? 0 : 1;
}

main().catch(err => {
  console.error(err);
  process.exit(2);
});
