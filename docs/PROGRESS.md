# Passalibre MVP progress

## Slice 1 · Import and retrieve

- Import one or more EPUB 2 or EPUB 3 books into a local SQLite and filesystem library.
- Extract titles, authors, and supported raster covers. Browse the All Books cover grid, search by title or author, and inspect a book.
- Reopen the catalog after restart and hand the original managed EPUB to the OS reader.
- Switch between the bundled light and dark themes. Install example theme and command plugins as manifests.
- Keep the sidebar and inspector collapsible and resizable. Preserve the early workspace mockups and provisional evergreen book-and-portal artwork.

## Verification

- The type check and four catalog and worker tests passed. The same tests passed with Electron running its embedded Node runtime. They cover batch import, metadata and covers, title and author search, byte-exact retrieval after restart and relocation, malformed content, interrupted imports, and invalid plugin isolation.
- The Linux x64 unpacked build was produced, and its packaged worker imported and returned the sample EPUB byte for byte. The desktop smoke test could not launch a window in the development environment because Electron's local socket was blocked. The CI workflow targets Windows, macOS, and Linux for desktop smoke and unpacked builds.
- The packaged artifacts are configured for local, unsigned builds. Native GUI verification and platform installer testing remain open.

## Slice 1 startup fix

The compiled sandbox preload runs without Node module globals. The workspace uses an application-local origin for its HTML and Vite assets. An initial status message remains visible if the workspace bundle fails to start. Startup failures are recorded in `application.log`.

The build, type check, six catalog, worker, and startup tests, and the Linux unpacked package passed. The two startup regression tests also passed in Electron's embedded Node runtime. Native Windows GUI verification in Parallels remains open.

## Later MVP work

Harden native packaging and complete the desktop smoke matrix before an MVP release. Keep one flexible workspace with All Books always available. Additional tabs and library views can build on that workflow.

Table view, metadata editing, recursive or drag-and-drop import, duplicate handling, backup and restore UI, executable community extensions, conversion, a built-in reader, cloud sync, and integrations are outside Slice 1.

## Renderer build regression

The Windows development build exposed a renderer crash caused by Vite emitting calls to a missing global React. The Vite configuration now explicitly uses the automatic JSX runtime. The startup suite evaluates the production bundle and checks that the empty library and its import control mount.
