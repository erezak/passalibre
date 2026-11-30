# ADR 0001 · Local library and dedicated service

Status: accepted for the first MVP slice.

Passalibre uses an Electron shell, a React renderer, and a TypeScript library service in a dedicated Node worker. The service owns SQLite, managed files, extensions, and EPUB parsing. Its catalog and parser modules run in Node without Electron or React. The main process owns native dialogs, window security, and OS handoff. The sandboxed renderer has a narrow typed bridge and receives book metadata and raster covers.

A portable library is a directory with a versioned SQLite catalog and a managed EPUB per book UUID. The import copies the source into a staging file, validates metadata, renames the staging file, and inserts the catalog row. A failed import deletes its copies. Startup removes abandoned staging files and unreferenced managed originals. Copy or move the entire directory while the app is closed.

The reader handoff passes the original managed file to the OS. Passalibre parses bounded ZIP and XML metadata and renders validated raster covers through a restricted local protocol. EPUB chapter HTML, SVG covers, DRM-protected content, and external resource requests stay outside the renderer.
