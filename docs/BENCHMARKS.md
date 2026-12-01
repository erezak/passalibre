# Passalibre performance benchmarks

## Run the suite

Use Node.js 24 and the project's pinned pnpm version. The benchmark builds the application before running the compiled catalog service.

```sh
corepack pnpm benchmark
```

After a build, you can run one tier or write results to JSON for comparison:

```sh
node benchmarks/catalog.cjs --sizes 50000 --samples 20
node benchmarks/catalog.cjs --json > benchmark-results.json
```

## What is measured

The default suite uses 500, 5,000, 50,000 and 100,000 synthetic records. Every tier runs in a separate Node process against a temporary library. Each operation runs 20 times by default and reports the 50th- and 95th-percentile latency.

| Operation | What the timer covers |
| --- | --- |
| Catalog open | Opens SQLite, enumerates one managed-file entry per seeded record, and loads extension metadata |
| Full list | Reads, orders and materializes every book's metadata |
| First page | Reads the first 100 books and the total count |
| Deep page | Reads up to 100 books starting 90% of the way through the catalog, plus the total count |
| Title search | Searches across the catalog and returns one title |
| Author search | Searches across the catalog and returns 25 books at the default tiers |
| No-match search | Searches across the catalog and returns no books |
| Paged search | Repeats title, author and no-match searches through the 100-row endpoint. A broad title search matches the entire catalog and verifies the response cap |
| EPUB import | Copies, parses and catalogs five distinct generated EPUBs |

The benchmark seeds catalog metadata and managed file paths separately, so fixture creation is outside the timers. The seeded files are empty placeholders. The import test processes actual EPUB bytes and removes each batch before the next trial to keep the library at the target size. Open timings reflect catalog reopen during the run, without flushing the operating system's cache. The first page includes the catalog count. The deep page reuses that count, as a later page would in the app. Each timed paged search uses a different query from the previous paged search, so it counts current matches. Memory snapshots report only the benchmark Node process before opening and after reopening with a materialized list in memory. They include bookkeeping and allocations retained by Node.

## MVP performance budgets

Use a desktop with an SSD and at least 8 GB of RAM for release validation. The catalog benchmark provides a baseline for a subset of the performance budgets.

| Budget | Where to verify |
| --- | --- |
| Cold startup under 2 seconds | Measure from app launch to an interactive library in packaged Electron |
| Total idle memory under 250 MB | Measure Electron main, renderer, and service processes together |
| Search response under 100 ms at 50,000 books | Compare the catalog baseline, then measure visible results in Electron, including IPC and renderer work |
| View switch under 150 ms | Measure grid and table transitions in Electron |
| Scroll at 60 fps | Record frame timing while scrolling a populated view in Electron |
| Theme switch under 200 ms | Measure from theme selection to painted UI in Electron |
| Import causes no noticeable UI blocking | Interact with a populated workspace during a representative import from the SSD |

The native harness below defines repeatable end-to-end measurements. Release comparisons should record hardware, OS, packaging mode, fixture characteristics, and commit alongside the measurements.

## Slice 2 full-list baseline

One run on the Linux x64 development executor with Node v24.22.3. Each cell is p50 / p95 in milliseconds, over 20 samples.

| Books | Open | Full list | Title search | Author search | No match | Import five EPUBs |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 500 | 1.94 / 5.54 | 1.20 / 3.46 | 0.13 / 0.53 | 0.16 / 0.54 | 0.08 / 0.16 | 23.44 / 43.01 |
| 5,000 | 13.98 / 38.01 | 14.48 / 27.32 | 1.06 / 4.32 | 0.89 / 3.26 | 0.81 / 3.25 | 29.99 / 67.59 |
| 50,000 | 212.44 / 378.54 | 199.09 / 413.79 | 16.00 / 22.35 | 13.57 / 23.04 | 16.59 / 27.09 | 36.50 / 102.58 |
| 100,000 | 341.65 / 621.92 | 276.04 / 392.71 | 24.71 / 43.44 | 24.62 / 47.16 | 25.46 / 44.98 | 49.95 / 107.62 |

The Node process held 244.4 MiB RSS with the 50,000-book list and 285.7 MiB with the 100,000-book list. Full-list materialization is already a substantial memory cost at these tiers. Electron adds IPC transfer and renderer memory on top of this catalog work.

## Slice 3 paged baseline

One run on the Linux x64 development executor with Node v24.22.3. Values are p95 milliseconds over 20 samples. Each page contains up to 100 rows.

| Books | Full list | First page | Deep page | Paged title | Paged author | Broad search page |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 500 | 2.13 | 0.56 | 0.26 | 0.60 | 0.47 | 0.72 |
| 5,000 | 15.48 | 0.70 | 0.62 | 1.30 | 1.36 | 1.03 |
| 50,000 | 186.38 | 3.08 | 3.94 | 25.85 | 24.98 | 12.46 |
| 100,000 | 238.64 | 4.76 | 6.05 | 37.04 | 36.26 | 18.63 |

Full-list and paged results are from the same run. The renderer only requests visible and adjacent pages, so these durations measure individual catalog round trips. The native harness covers IPC, the rendered result, and scroll frame timing.

## Native desktop harness

Build the app and run the harness in a graphical session. The default library contains 50,000 books. It measures five warm-profile launches and interactive samples, 120 scroll frame intervals, and a ten-file import batch.

```sh
corepack pnpm build
node benchmarks/desktop.cjs
node benchmarks/desktop.cjs --sizes 500,5000,50000,100000 --samples 3 --json
```

On headless Linux, use `xvfb-run -a corepack pnpm benchmark:desktop` after the build. The Desktop Performance workflow packages Linux and measures all four catalog tiers. To measure a packaged app, pass its executable with `--executable` or set `PASSALIBRE_TEST_EXECUTABLE`. The harness uses a disposable profile for each library size and removes it at the end. Hosted runners provide repeatable regressions under that runner's constraints. Use the reference desktop and a native graphical session for release comparisons.

| Measurement | What it covers |
| --- | --- |
| Warm launch | Playwright launch request through the first visible book card and two animation frames, after one unmeasured launch with the same profile |
| Search | Filling the search field through the first visible match and two animation frames, including the input debounce, Playwright, IPC and rendering |
| Tab switch | Clicking between All Books and a searched tab through its first visible card and two animation frames |
| Theme switch | Selecting the light or dark theme through the changed appearance and two animation frames |
| Scrolling | Animation frame intervals while moving the cover grid, reported with mean frame rate and the number of intervals over 20 ms |
| Idle memory | A single snapshot of Electron process working sets after settling, plus proportional set size on Linux when readable for every reported process |
| Import | Time from clicking Import through successful completion and two animation frames, with animation frame intervals during the interaction |

The harness seeds book metadata, empty managed-file placeholders and small synthetic covers. For import it selects distinct generated EPUBs through a stubbed native file chooser and exercises the production import path. Earlier runs selected repeated copies of a bundled sample. The inputs changed when imports started reusing exact copies, so import timings from the two workloads are not directly comparable. Frame intervals track animation callbacks. The display, compositor and graphics configuration can affect those measurements. Summed process working sets include shared pages in each process. Cold operating-system caches and larger representative imports remain part of release validation.

Linux proportional set size allocates each shared page across the processes using it. The harness collects it from `/proc/<pid>/smaps_rollup`. It reports a total only when the main process and a renderer are present and every listed process has a measurement. Other platforms report working sets.

### First packaged Linux baseline

The [Desktop Performance run for `7c6e597`](https://github.com/erezak/passalibre/actions/runs/46523236387) used Ubuntu 24.04 x64, Xvfb and three samples per tier. Latency columns are p95 milliseconds.

| Books | Warm launch | Search | Tab switch | Theme switch | Mean scroll fps | Summed working sets (MiB) |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 500 | 697.68 | 203.74 | 254.60 | 50.32 | 60.51 | 559.62 |
| 5,000 | 675.26 | 220.53 | 233.18 | 50.39 | 60.00 | 564.61 |
| 50,000 | 785.70 | 207.67 | 233.86 | 50.00 | 60.00 | 597.37 |
| 100,000 | 1,003.59 | 205.92 | 233.84 | 49.98 | 60.51 | 618.40 |

This run preceded the shorter search debounce and the eight-query first-page cache. The cache keeps repeated tab switches from fetching the same first page, and an import or search retry invalidates it.
