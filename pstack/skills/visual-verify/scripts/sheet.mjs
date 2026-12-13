#!/usr/bin/env node
// Any existing video (+ optional markers) -> bracketing frames -> ONE labelled contact sheet + report.json.
//   node sheet.mjs --video demo.mp4 [--markers markers.json] [--scenario name] [--out-dir DIR] [--n 16]
//                  [--crop WxH+X+Y] [--mp4 out.mp4]
// markers.json: [{ "name": "open-menu", "offsetMs": 1200, "durationMs": 400, "probes": [50,150,300] }]
//   offsetMs is relative to the video start; durationMs 0/absent = static step (one frame). Without --markers, --n evenly spaced frames.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildScenario, ensureSheetTool, run } from './lib/media.mjs';

const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : d; };
const video = opt('video');
if (!video) {
  console.error('usage: sheet.mjs --video file.mp4 [--markers m.json] [--scenario s] [--out-dir D] [--n 16] [--crop WxH+X+Y]');
  process.exit(2);
}
const scenario = opt('scenario', path.basename(video, path.extname(video)));
const outDir = opt('out-dir', path.join(path.dirname(path.resolve(video)), 'verify'));
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'visual-verify-'));
const t0 = Date.now();

const dur = Number((await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', video])).stdout);
let events;
const mf = opt('markers');
if (mf) {
  events = JSON.parse(fs.readFileSync(mf, 'utf8')).map(m => ({
    name: m.name ?? m.step, tRaw: m.offsetMs / 1000, durationMs: m.durationMs ?? 0, probes: m.probes, expectChange: false,
  }));
} else {
  const n = Number(opt('n', 16));
  events = Array.from({ length: n }, (_, i) => ({ name: `t=${((dur * (i + 0.5)) / n).toFixed(1)}s`, tRaw: (dur * (i + 0.5)) / n, durationMs: 0, probes: [0] }));
}
const c = /^(\d+)x(\d+)\+(\d+)\+(\d+)$/.exec(opt('crop', ''));
const crop = c ? { w: +c[1], h: +c[2], x: +c[3], y: +c[4] } : null;
const sheetTool = await ensureSheetTool(path.join(os.homedir(), '.cache/visual-verify'));
const result = await buildScenario({
  scenario, raw: video, outMp4: opt('mp4'), sheetPath: path.join(outDir, `${scenario}.sheet.png`), tmpDir, sheetTool, crop, events,
});
result.timings.totalS = +((Date.now() - t0) / 1000).toFixed(1);
const report = { adapter: 'video', ok: result.ok, scenarios: [result] };
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
fs.rmSync(tmpDir, { recursive: true, force: true });
console.log(`${result.ok ? 'PASS' : 'FAIL'} ${scenario} sheet=${result.sheet} report=${path.join(outDir, 'report.json')}`);
