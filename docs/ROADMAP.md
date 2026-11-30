# Passalibre roadmap

Passalibre is a cover-first personal e-book library from Booklane Labs. It aims to become an independent, extensible alternative to Calibre. Users own their files and metadata. The app works locally without an account, cloud service, or telemetry. Booklane integration is a future option.

## v0.1 MVP

| Area | Working | Remaining before release |
| --- | --- | --- |
| Library | Single local catalog, EPUB 2/3 import, metadata and covers, title and author search, byte-preserved copies, and external reader handoff | Public-domain EPUB corpus verification, migration evolution, and an architecture review of works, editions, and formats |
| Workspace | Cover grid, inspector, collapsible and resizable panes, permanent All Books, and optional tabs with independent search, selection, and scroll | Native accessibility and overflow checks at varied sizes and with large libraries |
| Themes and plugins | Shared versioned manifests, bundled EPUB handler and themes, live appearance switching, sample community theme and command, fallback, and load error isolation | Documented semantic selectors and asset and stylesheet support for expressive declarative themes. Review multi-contribution manifests, public SDK boundaries, and activation/deactivation lifecycle |
| Security | Sandboxed renderer and validated IPC, bounded EPUB extraction, non-destructive file handling, reporting policy, threat model, dependency audits, and update configuration | Independent final security review and remaining threats tracked in the [threat model](THREAT-MODEL.md). Keep executable community code disabled until enforceable capabilities are demonstrated |
| Scale | Background catalog service, lazy covers, indexed title ordering, and deterministic runs at 500, 5,000, 50,000, and 100,000 books | Virtualize the cover grid, page and cap IPC metadata, bound cover caches, and measure the complete desktop app against all [performance budgets](BENCHMARKS.md) |
| Quality and delivery | Type checks, catalog and renderer tests, Electron smoke scenario, build commands, and native-host CI configuration | Passing native desktop and packaging runs across Windows, macOS, and Linux, visual inspection and screenshots, and a factual release-readiness report |

Architecture decisions are recorded in [the ADRs](adr). [Progress](PROGRESS.md) records hands-on and automated results by slice. [The testing guide](TESTING.md) explains what each check covers.

## v0.2 MMP proposal

A more complete personal library with recursive import, drag and drop, metadata table, sorting, filters, multi-selection, metadata and covers editing, authors, series and tags, duplicates, backup and restore, and an extension management UI. This milestone follows MVP sign-off.

Later candidates include online metadata curation, Calibre migration, new formats and devices, OPDS and remote access, Booklane integration, conversion and repair, a community marketplace, and advanced automation. Their order is provisional.
