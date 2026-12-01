# ADR 0001 · Local library and dedicated service

Status: accepted for the first MVP slice.

Passalibre uses an Electron shell, a React renderer, and a TypeScript library service in a dedicated Node worker. The service owns SQLite, managed files, extensions, and EPUB parsing. Its catalog and parser modules run in Node without Electron or React. The main process owns native dialogs, window security, and OS handoff. The sandboxed renderer has a narrow typed bridge and receives book metadata and raster covers.

A portable library is a directory with a versioned SQLite catalog and a managed EPUB per book UUID. The import copies the source into a staging file, validates metadata, renames the staging file, and inserts the catalog row. A failed import deletes copies that operation created. Startup cleans journaled interrupted imports and preserves other unindexed book folders. Copy or move the entire directory while the app is closed.

Schema v3 adopts author and title directories, following [Calibre's managed library layout](https://manual.calibre-ebook.com/en/faq.html#where-are-the-book-files-stored). The first listed author provides the first folder, and the title and UUID identify the book's folder. The UUID lets distinct editions share the same title. The catalog stores a portable path relative to `books/`. The path stays stable as catalog metadata changes, and the dedicated folder can accommodate more formats as support is added. Schema v3 starts with a new library. Users can retain the previous library as a backup and reimport from their sources.

The reader handoff passes the original managed file to the OS. Passalibre parses bounded ZIP and XML metadata and renders validated raster covers through a restricted local protocol. EPUB chapter HTML, SVG covers, DRM-protected content, and external resource requests stay outside the renderer.

Schema v4 stores one fingerprint per format. The catalog upgrades v3 inside a transaction and retains each existing book folder. Metadata-only records reserve a folder path when created. Their first attachment creates the folder. Attachments are published from staged copies with an exclusive hard link, which lets recovery identify the incomplete copy by its filesystem identity and preserve unrelated files. PDF attachments receive a bounded signature check and are handed to the external reader.

Schema v5 stores optional validated metadata in a catalog JSON column. The indexed title order uses the title sort override when available. Paged results omit extended metadata, and the inspector loads it for the selected record. The numeric ID is allocated in a separate catalog table and remains stable across edits and database maintenance. The existing UUID remains the file and IPC identity. Cover edits change the catalog raster and its revision without rewriting book files. HTML comments are rendered as text and allowed formatting elements without HTML attributes.

Schema v6 adds an optional active file revision to each format. A replacement is validated and linked into a new path inside the same book folder. The format fingerprint and active revision switch in one SQLite transaction. An interrupted pre-commit replacement can be cleaned using the journal and the staged file's identity. This avoids overwriting existing file paths and keeps older bytes available on disk at the cost of additional space. Reader handoff and duplicate detection use the active revision.

Schema v7 stores a nullable Trash timestamp on book records. Trash and restore update batches in one SQLite transaction while all assets stay in their existing locations. Trash has its own index and stable page ordering. Active catalog queries, editing, reader handoff and deduplication exclude trashed records. Startup reconciliation still recognizes their files as cataloged.

Schema v8 records format Trash independently of whole-book Trash. The existing format row reserves its slot until restoration, keeping the active revision and fingerprint together. Reader handoff, file sizes, and import matching use visible formats. Recovery looks at all physical references regardless of visibility.
