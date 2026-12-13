---
name: visual-verify
description: "Verify any change that has a screen (iOS simulator app, web page, HTML prototype, UI/UX mockup, recorded video) with scripted scenarios, event-driven recording, one labelled contact sheet per scenario, and a report.json of assertions. Use for every visual, layout, or motion change before calling it done. Skip pure CLI or back-end work."
---

# Visual verify

Run this before declaring any change with a screen done: UI, motion, layout, HTML prototypes, mockups, recordings. Pure terminal, CLI, or back-end work is exempt. Scripts record, align, extract, and tile. You read results. Never guess timestamps to pull frames, and never page through raw frames one by one.

Paths below are relative to this skill's directory.

## Pick an adapter

| Target | Adapter | Use |
| --- | --- | --- |
| iOS simulator, React Native or Expo Release app | `scripts/ios-sim.mjs` | `--config <project config>`. See [ios-sim](references/ios-sim.md). |
| Web page, HTML prototype or mockup, Expo web, a saved claude.ai artifact | `scripts/web.mjs` | Default `video` mode for motion and interaction. Add `--mode shots` for static layout, the fastest path. See [web](references/web.md). |
| Any existing mp4 | `scripts/sheet.mjs` | `--video x.mp4 [--markers m.json]`. Without markers it samples evenly. |

```bash
node scripts/web.mjs scenario.json [--viewports phone,ipad,desktop] [--mode shots] [--out DIR]
node scripts/web.mjs --url ./index.html --mode shots     # no scenario: load, no horizontal overflow, no console errors
node scripts/ios-sim.mjs --config sim-verify.config.json [--scenarios a,b] [--out DIR]
```

First web run: `cd scripts/web && PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm i`. It installs `playwright-core` only and drives the system Google Chrome.

A new adapter only has to run the scenario, record, and emit a raw video plus marker events. Then it calls `buildScenario()` in `scripts/lib/media.mjs`, or `buildStillSheet()` for stills. Crop, encode, onset detection, frame extraction, tiling, and the report all live there with no project paths.

## Marker contract

The app or page prints these from its scripted scenario with `console.error`, because Release iOS builds surface only errors:

- `[simv] <scenario> sync`: a full-frame magenta flash (#FF00FF, about 300 ms) has just laid out. The timeline starts here. Show it in its own light commit after the first heavy view mounts.
- `[simv] <scenario> <step> [durationMs] [probes=a,b,c]`: a step's action just fired. `durationMs=0` marks a static step with one frame. `probes` are ms after visual onset to sample. The default is 15/40/70/100% of the duration.
- `[simv] <scenario> done`: the runner stops recording. A hard timeout backs it up.
- `[simv] metric <name> <value> [pass=1|0] [expect="..."]`: a numeric assertion for report.json.

The web adapter owns its own timeline, so pages need no flash and no markers. Page markers are merged as extra steps.

Select iOS scenarios with a launch argument read through `Settings.get()`, so one bundle serves every scenario. The scenario script drives all touches, because external taps on the simulator are unreliable.

## Read results in this order

1. `report.json`: `ok`, then each scenario's `assertions[]` (`changes:<step>` means the step changed pixels; `marker:*`; metrics). If everything passes and motion quality is not in question, stop here.
2. To judge motion or layout, open one `*.sheet.png` per scenario, or per scenario and viewport on web. Each tile is labelled `step +ms` after visual onset.
3. Only if a tile is still ambiguous, open the video or pull one frame at `steps[].frames[].videoT`: `ffmpeg -ss <videoT> -i <mp4> -frames:v 1 f.png`. Do not re-extract in bulk.

`onsetMs` is the delay from marker to first visible change. `activeMs` is how long the step kept changing pixels. A value well under the declared duration means dropped frames or a stall.

## Verdicts

- **PASS**: every assertion passes and every sheet you reviewed matches the change's acceptance criteria. Each claim cites a sheet path and step name.
- **ISSUES**: any failed assertion, or a sheet that provably contradicts the criteria. List the sheet path, step, and what you saw.
- **BLOCKED**: missing markers or flash, or a broken simulator, so no evidence. Say where it stopped. Do not guess.
- Detail under 33 ms (single-frame flicker, dropped frames) is unproven on a sheet. Say so rather than calling it PASS.

## Environment

- Run one heavy job at a time (bundle export, xcodebuild, full test runs, recording). Disk contention stalls agents.
- `simctl io screenshot` may be denied write access outside the user's home by TCC. Stage files in `$TMPDIR`. If the simulator misbehaves: `xcrun simctl shutdown all && killall -9 com.apple.CoreSimulator.CoreSimulatorService`.
- Labels are drawn by `scripts/contact-sheet.swift` (CoreText), compiled once and cached, because many ffmpeg builds lack `drawtext`. It needs macOS `swiftc`.
- Web temp files go to `$TMPDIR`. Add `--serial` when the machine is busy.
- The iOS adapter leaves the demo app installed and reports `simStateAfter`. Pass `--restore <app>` to put the original back.
