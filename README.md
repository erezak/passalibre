# Passalibre

Passalibre is a local desktop library for EPUB books, built by Erez Korn / Booklane Labs. The first MVP slice gives you a single library with a cover grid, a book inspector, and the original files available to your system's EPUB reader.

## Run from source

Use Node.js 24 and [Corepack](https://github.com/nodejs/corepack) with the repository's pinned pnpm version.

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

Choose **Import EPUBs** to select one or more DRM-free EPUB files. Try the bundled [sample EPUB](examples/books/the-evergreen-door.epub). Search by title or author, select a book for details, and choose **Open in reader** to open the managed copy. Set a default EPUB reader in your OS first. Passalibre keeps its own byte-for-byte copy. The source you selected stays in place.

**Appearance** switches between Parchment and Evergreen. **Sidebar** and **Details** in the workspace toolbar toggle the two panes. Drag their dividers or use the arrow keys when a divider is focused.

## Store and move a library

The library folder lives inside Electron's per-user application data directory. It contains `catalog.sqlite`, `books/`, and `extensions/`. Quit Passalibre before copying the entire library folder. Book locations are relative to that folder. Treat `books/` as managed storage and keep personal files outside it. The app records startup and import outcomes in `application.log` alongside the library folder.

## Install an example extension

Choose **Open extensions folder** in the sidebar, copy a JSON manifest from [examples/plugins](examples/plugins), and restart Passalibre. Copper & Paper appears in Appearance. Clear library search appears as a sidebar command. Remove the manifest and restart to deactivate it.

## Build and verify

```sh
corepack pnpm typecheck
corepack pnpm test
corepack pnpm test:desktop
corepack pnpm package:dir
```

Run the desktop smoke test after the build. Linux needs a graphical session or `xvfb-run -a corepack pnpm test:desktop`. An unpacked app lands in `release/`. Use `corepack pnpm package` on the target OS for the configured Windows NSIS installer, macOS ZIP, or Linux AppImage. Local packages are unsigned by default.

See [progress and scope](docs/PROGRESS.md), [architecture decisions](docs/adr), and [extension manifests](docs/EXTENSIONS.md).
