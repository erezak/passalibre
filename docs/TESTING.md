# Testing Passalibre

| Check | Coverage |
| --- | --- |
| `corepack pnpm typecheck` | Strict TypeScript checks for the renderer, desktop, and library service |
| `corepack pnpm test` | Production build, temporary SQLite catalogs, EPUB import and recovery, preload and renderer assets, and built renderer interactions in a simulated DOM |
| `corepack pnpm test:desktop` | Playwright drives Electron with isolated profiles, stages fixture paths at native dialog boundaries, and checks deep keyboard navigation in a 1,000-book grid |
| `corepack pnpm benchmark` | Synthetic catalog scale and real sample EPUB import. See [measurement methods](BENCHMARKS.md) |
| `corepack pnpm package:dir` | Native-host unpacked packaging smoke check |

Run the Electron smoke test after a build. On headless Linux run it with `xvfb-run -a`. CI builds on Linux, macOS, and Windows. The files in `release/` require a packaging run on the platform you want to exercise.

For a GUI pass, try both built-in themes, keyboard tab actions, the smallest window size, long tab names, the empty library, and a book with and without a cover. Verify a search in one tab does not alter another, and close and restart the app with a secondary tab active. Check import, cover display, external reading, and library recovery separately from build success.
