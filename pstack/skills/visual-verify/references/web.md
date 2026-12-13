# web adapter (`scripts/web.mjs`)

Headless Google Chrome through `playwright-core`. It downloads no browser and does not use Playwright's ffmpeg. Each scenario × viewport × color scheme gets one browser context, one sheet, and one report.json entry.

```bash
node scripts/web.mjs scenario.json [--viewports phone,ipad,1280x720@2] [--scenarios a,b]
     [--mode video|shots] [--out DIR] [--url URL|FILE] [--serial|--parallel N] [--fresh] [--cursor] [--keep-frames] [--verbose] [--headed]
node scripts/web.mjs --url ./index.html --mode shots --viewports phone,desktop   # no scenario: load, no horizontal overflow, no console errors
```

- First install: `cd scripts/web && PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm i` (playwright-core only, about 14 MB). Chrome defaults to `channel: 'chrome'`. Set `SIMV_CHROME_PATH` to use another binary.
- `--out` defaults to `$TMPDIR/visual-verify/<scenario file name>/`. It writes `<scenario>.<viewport>[.<scheme>].sheet.png`, an `.mp4` in video mode, and `report.json`. Re-running into the same directory merges into report.json, replacing entries with the same id. `--fresh` starts over. `--keep-frames` keeps shots-mode stills in `out/frames/`.
- Exit codes: 0 all pass, 1 an assertion failed, 2 a run error.

## Modes

| Mode | What it does | Use for |
| --- | --- | --- |
| `video` (default) | Records a Chrome screencast, marks each step, detects onset, and samples frames. Motion steps (`durationMs > 0`) get three tiles at +20/50/100%. | Motion, transitions, drags, scrolls |
| `shots` | No video. One viewport still per step, at CSS size, with CSS animations fast-forwarded and the cursor hidden. | Static layout, many viewports, light and dark checks. The fastest mode. |

## Scenario file

JSON, or an `.mjs` default export. It may be one object, an array, or `{scenarios: [...]}`.

```jsonc
{ "name": "team-panel",
  "target": "index.html",                 // URL, localhost:8081, or a file path relative to the scenario file (~ allowed)
  "viewports": ["phone", "ipad", "desktop", "1024x768@2", { "name": "fold", "width": 700, "height": 800, "dpr": 2, "mobile": true, "touch": true }],
  "colorScheme": "light",                 // or ["light", "dark"]; the id gains .dark
  "settleMs": 150, "waitUntil": "load", "failOnConsoleError": false, "sheetCols": 4,
  "steps": [ { "name": "open", "click": "[data-act=team-toggle]", "durationMs": 600, "assert": [ … ] } ],
  "assert": [ { "noHOverflow": true } ] }  // runs after the last step
```

Viewport presets:

| Preset | Size |
| --- | --- |
| `phone` | 390x844@3, mobile |
| `phone-small` | 375x667@2 |
| `phone-landscape` | 844x390@3 |
| `ipad` | 1366x1024@2, landscape |
| `ipad-portrait` | 1024x1366@2 |
| `laptop` | 1280x800 |
| `desktop` | 1440x900 |
| `wide` | 1920x1080 |

Any `WxH[@dpr]` also works. The default set is phone, ipad, and desktop.

Step options:

- Without a `goto` step the runner adds a `load` step.
- `only: [viewport or scheme]` and `skip: [...]` filter a step.
- `optional: true` skips a step whose element is missing after an 800 ms timeout.
- `durationMs` (video mode) is the animation length. The runner waits an extra 250 ms so late onsets finish.
- `probes: [ms, ...]` overrides the sample points after onset.
- `settleMs` overrides the wait for a static step.

### Step actions

One action per step, or `do: [{…}, {…}]` to combine several.

| Key | Meaning |
| --- | --- |
| `goto` | `true` for the target, or a URL or path. |
| `click` `dblclick` `hover` | Selector string (`css`, `text=Team`, `role=button[name="x"]`) or `{sel, nth, position: {x, y}, button}`. Sends real mouse events at the element centre, about 10 ms. `strict: true` uses Playwright actionability instead, which adds about 300 ms of idle time. |
| `tap` | Touch. The viewport needs `touch`. |
| `type` + `into` / `fill` + `into` / `press` (+ `on`) / `select` + `into` | Typing, filling, key presses, `<select>` options. |
| `scroll` | `{y}` `{by}` `{sel}` `"bottom"`. `in:` names a container. `smooth: true` animates. |
| `drag` | `{from, to, ms, steps}`. `from` and `to` are selectors or `[x, y]`. |
| `waitFor` (selector or `{sel, state, timeout}`) / `waitForFn` / `wait` (ms) | Waits. |
| `eval` (+ `as`) | Runs JS in the page. `as: "name"` stores the result as a metric for a later `{metric: "name", …}` assertion. |
| `resize` / `setViewport` | `{width, height}`. Video is letterboxed to the first frame's size. |
| `emulate` | `{colorScheme: "dark"}`, `{reducedMotion: "reduce"}`, `{media: "print"}`. |
| `reload`, `run` (`.mjs` only: `async (page, env) => {}`) | |

### Assertions

Each assertion is a flat object with one type key, plus optional `name`, `only`, `skip`, and `timeout`. By default each retries for up to 1000 ms so transitions can settle.

| Type | Example | Passes when |
| --- | --- | --- |
| `visible` / `hidden` | `{"visible": "#sheet"}` | At least one match is visible, opacity and visibility included / no match is visible |
| `count` | `{"count": ".row", "min": 3}` | `eq`, `min`, `max` hold |
| `inViewport` | `{"inViewport": ".toolbar", "tolerance": 1}` | Every visible match's box is inside the viewport |
| `noHOverflow` | `{"noHOverflow": true}` | `scrollWidth <= clientWidth`. A failure lists the overflowing elements. |
| `notClipped` | `{"notClipped": "h1, .label", "vertical": true}` | No non-scrolling match has `scrollWidth > clientWidth` (clipped text) |
| `minTapTarget` | `{"minTapTarget": "button", "size": 44}` | Every visible match is at least `size` wide and tall |
| `style` | `{"style": ".x", "prop": "opacity", "equals": "1"}` | Computed style meets `eq`/`equals`/`min`/`max`/`matches` |
| `text` | `{"text": "#toast", "contains": "Saved"}` | `innerText` meets `equals`/`contains`/`matches` |
| `js` | `{"js": "document.title === 'x'"}` | The page expression is truthy. `.mjs` may pass `(page, env) => …`. |
| `metric` | `{"metric": "fps", "min": 50}` | A page `[simv] metric` value, or an `eval` + `as` value, is in range |
| `noConsoleErrors` | `{"noConsoleErrors": true}` | No console.error, pageerror, or failed request. `failOnConsoleError: true` appends this automatically. |

Step-level `assert` runs after that step's action and wait, and is named `@<step>`. Scenario-level assertions are named `@end`. A step that throws produces a failed `step:<name>`.

## Page markers

A page may log `[simv] <scenario> <step> [durationMs] [probes=a,b]`, which becomes an extra step stamped at receipt time. `[simv] metric <name> <value> [pass=0|1]` becomes an assertion. Page `sync` and `done` lines are ignored, because the runner owns the timeline. Pages need no instrumentation.

## Timeline and limits

- **Recording.** It uses `page.screencast.start({onFrame})`. JPEG frames carry epoch-ms timestamps on the same clock as `Date.now()`, so no sync flash is needed. Frames arrive only when the screen changes. The runner concatenates them losslessly at a variable frame rate with ffmpeg into a raw mkv for the core. Video size is the viewport size, capped at 1280 on the long edge, and ignores DPR.
- **Onset timing.** For motion steps the marker fires just before input is sent; for a click, that is before the mouse events. `onsetMs` runs from the marker to the first measurable change. The threshold is 0.08 and can be tuned with `onsetThreshold`. Slow ease-in curves make onset look 50–150 ms late. For static steps the marker fires after the action plus settle, so the frame shows that state.
- **Frame rate.** Detail under 33 ms stays unproven. Screencast caps at about 60 fps, and sampling runs at 30 fps.
- **Pages without a viewport meta tag.** In mobile emulation (`mobile: true`) such a page renders at a 980 px layout width, scaled down, which matches a real phone. A one-frame transparent outline repaint after navigation fixes blank video.
- **Not captured.** Native dialogs, `<select>` popups, and logged-in cross-site sessions. Save a storageState first, or use a local file.
- **Local files.** They open over `file://` by default. Relative assets load; CDN scripts need the network. Saved claude.ai artifacts open the same way.
- **Parallelism.** Four contexts run at once by default. Add `--serial` when the machine or disk is busy. Temp files live in `$TMPDIR` and are removed at the end. `--keep-tmp` keeps them for debugging.

## Examples

`examples/transition.scenario.json` with `transition.html` is a minimal CSS transition that proves motion frames bracket the transition.
