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
| Title search | Searches across the catalog and returns one title |
| Author search | Searches across the catalog and returns 25 books at the default tiers |
| No-match search | Searches across the catalog and returns no books |
| EPUB import | Copies, parses and catalogs a five-file batch using the bundled sample EPUB |

The benchmark seeds catalog metadata and managed file paths separately, so fixture creation is outside the timers. The seeded files are empty placeholders. The import test processes actual EPUB bytes and removes each batch before the next trial to keep the library at the target size. Open timings reflect catalog reopen during the run, without flushing the operating system's cache. Memory snapshots report only the benchmark Node process before opening and after reopening with a materialized list in memory. They include bookkeeping and allocations retained by Node.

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

End-to-end measurements remain open. Release comparisons should record hardware, OS, packaging mode, fixture characteristics, and commit alongside the measurements.


## Slice 2 baseline

One run on the Linux x64 development executor with Node v24.22.3. Each cell is p50 / p95 in milliseconds, over 20 samples.

| Books | Open | Full list | Title search | Author search | No match | Import five EPUBs |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 500 | 1.94 / 5.54 | 1.20 / 3.46 | 0.13 / 0.53 | 0.16 / 0.54 | 0.08 / 0.16 | 23.44 / 43.01 |
| 5,000 | 13.98 / 38.01 | 14.48 / 27.32 | 1.06 / 4.32 | 0.89 / 3.26 | 0.81 / 3.25 | 29.99 / 67.59 |
| 50,000 | 212.44 / 378.54 | 199.09 / 413.79 | 16.00 / 22.35 | 13.57 / 23.04 | 16.59 / 27.09 | 36.50 / 102.58 |
| 100,000 | 341.65 / 621.92 | 276.04 / 392.71 | 24.71 / 43.44 | 24.62 / 47.16 | 25.46 / 44.98 | 49.95 / 107.62 |

The Node process held 244.4 MiB RSS with the 50,000-book list and 285.7 MiB with the 100,000-book list. Full-list materialization is already a substantial memory cost at these tiers. Electron adds IPC transfer and renderer memory on top of this catalog work.
