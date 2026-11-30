# Passalibre v0.1 release readiness

## Verified checkpoint

The [Desktop CI run for `7c6e597`](https://github.com/erezak/passalibre/actions/runs/46523236497) passed source and packaged-executable smoke tests on Windows x64, macOS ARM64, and Linux x64. The [dependency audit](https://github.com/erezak/passalibre/actions/runs/46523236426) passed. The [packaged Linux benchmark](https://github.com/erezak/passalibre/actions/runs/46523236387) completed at all four catalog sizes. See the [baseline and methodology](BENCHMARKS.md#first-packaged-linux-baseline).

## Previous checkpoint

The verified source is [GitHub main at `2afa1df`](https://github.com/erezak/passalibre/commit/2afa1df658bdd382920ea8c2f4b1cf011d22665f), tree `e9b769a714a27d94d73cceee254e3a4c28ba5846`. The working checkout's commit `ebffcb8` has the same tree. The [Desktop CI run](https://github.com/erezak/passalibre/actions/runs/46517084167) passed the production build, TypeScript checks, 14 automated tests, two native Electron smoke tests, and packaging on each runner.

| Runner | Architecture | Packaging command | Result |
| --- | --- | --- | --- |
| Windows | x64 | `package:win` | NSIS build passed |
| macOS | ARM64 | `package:mac` | macOS ZIP build passed |
| Ubuntu 24.04 | x64 | `package:dir` | Unpacked Linux build passed |

Native smoke tests run the app from the checked-out source on each OS and use isolated app profiles. They verify that the shell opens, EPUBs import and display covers, author search works, invalid extension manifests remain isolated, a community palette and a built-in theme apply, and a tab and its search return after restart. The tests intercept the file picker and external-reader handoff at the Electron boundary and compare the managed book with the original byte for byte. A 1,000-record test checks that a keyboard jump across catalog pages reaches the last book, keeps the mounted card count bounded, and preserves the inspector selection.

The run lists zero retained artifacts. Package creation ran as a separate CI step. Installation from the generated packages, launch of those exact packages, system file-picker interaction, and opening a book in a configured reader still require verification. The [latest path-triggered dependency audit at this checkpoint](https://github.com/erezak/passalibre/actions/runs/46515720141) passed the high-severity threshold on `cd3b54a`. See [the threat model](THREAT-MODEL.md) for limits and follow-up.

## Remaining release checks

- **Packaged-app acceptance.** Install or unpack the candidate distribution on Windows, macOS, and Linux. Launch it under a fresh profile, import a complete EPUB using the source file picker, restart, and open the managed copy with a configured reader. Exercise the Linux AppImage target if that is the distribution being offered. Record the build architecture, revision, and results, including any separately offered builds.
- **Visual and accessibility review.** Capture running-app screenshots and evaluate light and dark themes, empty and populated libraries, a minimum-size window, long tab names, and extension failures. Check keyboard and screen-reader navigation in the virtual grid. Review the native focus-retention regression and run a screen-reader pass with a populated library.
- **Extension and theme contract.** The [extension guide](EXTENSIONS.md) describes the stable hooks and constrained resources. Verify install, switching, and removal of the example theme in an installed release package.
- **Performance evidence.** Repeat the [packaged desktop benchmarks](BENCHMARKS.md) on reference hardware and measure startup with cold operating-system caches, total idle memory and representative large imports. Record the host, fixture and results against the budgets.
- **Architecture and security review.** Record the review of the catalog's work, edition and file evolution path, the extension API and execution boundary, EPUB handling, and the release dependency graph. Resolve material issues or list them in the release decision. Keep executable community plugins out of the MVP.
- **Release handoff.** Recheck native CI for the candidate commit. Review the retained binaries, upstream notices, current advisories, and installation guidance before a maintainer publishes a release.

## Scope after v0.1

The MVP is the single local library, EPUB import and retrieval, cover grid and inspector, search, optional tabs, bundled themes, and declarative extensions. The release checks above confirm those flows. The proposed v0.2 MMP includes recursive import, drag and drop, metadata table and editing, sorting and filters, duplicate management, backup and restore, and extension management UI. See the [roadmap](ROADMAP.md).
