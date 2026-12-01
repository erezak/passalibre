# Passalibre roadmap

Passalibre is a cover-first personal e-book library from Booklane Labs. It aims to become an independent, extensible alternative to Calibre. Users own their files and metadata. The app works locally without an account, cloud service, or telemetry. Booklane integration is a future option.

Native Calibre workflow parity is the feature development target. The [Calibre parity tracker](CALIBRE-PARITY.md) links the pinned 9.19 inventory, maps the current Passalibre flows, and orders the next feature slices. The v0.1 milestone below records the smaller initial release scope. Community plugin expansion follows native workflows.

## v0.1 MVP

| Area | Working | Remaining before release |
| --- | --- | --- |
| Library | Single local catalog, EPUB 2/3 import, metadata and covers, title and author search, byte-preserved copies, external reader handoff, and a complete public-domain EPUB fixture | Broader corpus coverage, migration evolution, and an architecture review of works, editions, and formats |
| Workspace | Cover grid, compact title and author list, inspector, collapsible and resizable panes, permanent All Books, and optional tabs with independent layout, search, selection, and scroll | Native accessibility and overflow checks at varied sizes and with large libraries |
| Themes and plugins | Shared versioned manifests, bundled EPUB handler and themes, live appearance switching, sample community theme and command, multi-contribution manifests, validated palette tokens, scoped component stylesheets and local raster assets, fallback, and load error isolation | Validate theme install/removal and visual contrast across release packages. Review public SDK boundaries and the activation/deactivation lifecycle |
| Security | Sandboxed renderer and validated IPC, bounded EPUB extraction, non-destructive file handling, reporting policy, threat model, dependency audits, and update configuration | Independent final security review and remaining threats tracked in the [threat model](THREAT-MODEL.md). Keep executable community code disabled until enforceable capabilities are demonstrated |
| Scale | Background catalog service, virtual cover grid, lazy covers with a bounded cache, 100-row IPC pages, indexed title ordering, catalog benchmarks at 500, 5,000, 50,000, and 100,000 books, and a packaged desktop benchmark workflow | Validate representative release hardware against the [performance budgets](BENCHMARKS.md) |
| Quality and delivery | Type checks, catalog and renderer tests, Electron smoke scenario, build commands, and native-host CI configuration | Installed-package and native visual acceptance on target architectures. See [release readiness](RELEASE-READINESS.md) |

Architecture decisions are recorded in [the ADRs](adr). [Progress](PROGRESS.md) records hands-on and automated results by slice. [The testing guide](TESTING.md) explains what each check covers.

## Native parity feature slices

A more complete personal library starts with folder import, metadata editing and sorting, then moves through record and format management and the rest of the [native workflow backlog](CALIBRE-PARITY.md#implementation-order). Release boundaries for these slices are open.

Booklane integration and a community marketplace are separate product decisions.
