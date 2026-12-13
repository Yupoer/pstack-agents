# ios-sim adapter (`scripts/ios-sim.mjs`)

Verifies JS-driven UI and motion in a React Native or Expo app on the iOS simulator without a native rebuild. It exports one Hermes bundle, swaps it into an existing Release `.app` whose native modules match, launches once, and runs every scenario in that session.

```bash
node scripts/ios-sim.mjs --config sim-verify.config.json [--scenarios a,b] [--out DIR] [--artifacts DIR] [--force-build] [--keep-raw] [--restore APP]
```

## Project setup

Keep these in the project repo, not in this skill:

- **Demo entry**: a standalone RN entry (for example `scripts/sim-verify/demo-entry.tsx`) that renders the screens under test with fixture data. It reads the scenario name from the launch argument with `Settings.get('<Arg>')`, fakes window sizes if the scenario needs other form factors, and runs a `setTimeout` timeline that drives the UI and prints the [marker contract](../SKILL.md#marker-contract).
- **Config** (`sim-verify.config.json`; paths are relative to the config file, `~` allowed):

| Key | Meaning |
| --- | --- |
| `udid` | Booted simulator. `SIMV_UDID` overrides it. |
| `bundleId` | App bundle id. |
| `baseApp` | Release `.app` built from a commit whose native modules match the JS under test. |
| `appRoot` | RN or Expo app directory. |
| `entry` | Demo entry, relative to `appRoot`. |
| `hashPaths` | Files and directories whose content decides a bundle cache hit. |
| `launchArg` | For example `-DemoMode`. |
| `scenarios` | Scenario names in run order. |
| `outputs` | `{scenario: "01-name.mp4"}` deliverable names. |
| `outDir`, `artifactDir` | Deliverables (sheets and report under `verify/`), and caches plus the installed app copy. |
| `hermesc`, `expo` | Optional tool paths. |
| `sheet` | Optional `{scenario: {cols, crop: {w,h,x,y}}}` tile layout and region. |

- **Wrapper**: a small `run.mjs` that locates this skill and calls the adapter with the config, so contributors run one project command.

## What it does

1. Hashes `hashPaths` and the entry. On a cache hit it skips `expo export:embed` and `hermesc`. If the simulator already holds the same bundle it skips the install.
2. Launches once with the scenario argument, streams `log stream` for `[simv]` lines, and starts a recorder per scenario that stops on `done`.
3. Finds the magenta flash to map log time to video time, detects each step's visual onset from pixel differences, and samples frames relative to onset. A JS stall therefore does not skew frames.
4. Post-processing of one scenario overlaps recording of the next. If the flash is missed, that scenario retries once and the raw video is kept under `failed/`.

## Gotchas

- Release builds surface only `console.error` in `simctl log`.
- A bundle built against different native modules can crash at launch. Check which commit built `baseApp` first.
- Cold mounts can stall JS for hundreds of ms. Add a warm repeat of first-open steps when judging entry motion.
