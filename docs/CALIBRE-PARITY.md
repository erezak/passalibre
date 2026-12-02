# Native Calibre workflow parity

Use the supplied [Calibre 9.19.0 inventory](calibre-9.19-feature-inventory.md) as the versioned reference for Passalibre's native workflows. Sections 1 through 4 contain 1,345 uniquely identified capability rows across 70 groups. Rows can overlap and represent different amounts of work.

The parity target includes standalone desktop features, bundled readers and editors, format conversion, compatible devices, integrations with online services, local dependencies, server and browser workflows, and command-line use cases. Native workflows remain in scope when Calibre delivers them through bundled components implemented as plugins.

Community plugin features in Section 5 are deferred. Existing Passalibre declarative themes and commands can continue to work.

| Inventory IDs | Scope for native development |
| --- | --- |
| PLG-01, PLG-04 | Defer community package installation and removal. |
| PLG-02, PLG-03, PLG-05–13 | Track configuration, visibility, controls, and automation for eligible bundled capabilities. Defer community package administration. |
| EXT-01–22 | Track bundled workflows under their native feature groups. Defer third-party extension hooks. |
| EXT-23–29 | Track native library, format, custom metadata, conversion, editor, and recipe automation. Calibre's Python API compatibility remains an open decision. |
| EXT-30 | Defer packaging third-party plugins. |

## Current coverage

These are entry points in the current Passalibre build. Treat them as partial wherever the reference supports additional formats, settings, fields, or operating modes.

| Flow | Inventory IDs | Current behavior |
| --- | --- | --- |
| Manage a local collection | LIB-13, IMP-01, IMP-02, IMP-11 | One SQLite library. Select one or more EPUBs for import. Distinct files create separate records with managed copies. |
| Browse managed book folders | LIB-12 | New libraries group each book under its first listed author and a title folder with a stable ID. The path is fixed at import. |
| Import a directory | IMP-03, IMP-04 | Native folder picker with optional recursion for EPUBs. Imports valid books, reports failures by relative path, and leaves sources in place. More input formats remain open. |
| Reimport an EPUB | IMP-18 (partial) | Reuses a record with identical file bytes in the current library. Title-and-author matching and merge decisions remain open. |
| Read metadata and covers on import | IMP-13–15, COV-01 | Reads EPUB Dublin Core fields, supported Calibre OPF fields and EPUB refinements, and raster covers. Missing titles fall back to the filename. |
| Search and browse | SRC-01, SRC-03, SRC-04, SRC-14, UI-01, UI-02, UI-19, UI-23, UI-29, UI-32 | Substring search includes title, authors, sort names, publisher, series, tags, languages, and identifiers. Browse in a compact list or a cover grid with a collapsible inspector. |
| Edit book details | MED-02, MED-07, MET-01–23, COV-03, COV-07 | The individual editor handles the standard fields, including multiple typed IDs, fractional series positions, dates, ratings and HTML comments. Set or remove the catalog cover. The inspector shows derived formats, file sizes, last modified, record ID and UUID. |
| Sort library results | UI-08 | Sort by title or date added in either direction, including across filtered pages. Each tab saves its own sort order. |
| Create and attach files | IMP-20, IMP-21, REC-01, REC-02 | Create a record with a title and authors. Attach one EPUB and one PDF to the same stable book folder and open either in its system reader. |
| Replace an attached file | IMP-22 | Choose and confirm a replacement EPUB or PDF. The selected format changes on the existing record while its metadata, cover, other formats and previous bytes are retained. |
| Download metadata for one book | MED-27, MDB-01–03, MDB-06–07, MDB-09–10, MDB-12, MDB-15, MDB-21 | Visible ISBN lookup with checksum validation and title/author fallback. Compare the selected Open Library match with the catalog and apply selected fields, including the description where available. ISBN matches also offer edition-specific fields. Download coverage varies by provider record. |
| Download a cover for one book | MED-27 | Preview and select a cover from Open Library or Google Books using a stored ISBN or the book’s title and author. Cover availability depends on the source and exact match. |
| Move whole books to Trash and restore them | UI-27, REC-12–13, REC-18–19 | Select books in the cover grid or list and send them to Trash. Restore selected books from the paged Trash view. Their metadata, covers, formats and previous file revisions stay in their managed folders. |
| Remove and restore formats | REC-14–16, REC-18, REC-20 | Move one or all active formats to Trash. The book stays in the library, and each format can be restored from Manage files. |
| Save a copy of a chosen format | EXP-01, EXP-05, EXP-15 | Choose an active format and save a byte-for-byte copy outside the library with a portable default file name. |
| Export selected books | EXP-02–07, EXP-15 | Export all active formats, a specific format, or EPUB first with PDF as fallback. Choose a flat destination or one folder per record. File names use the catalog ID to separate same-title books. |
| Export catalog metadata and covers | EXP-11–12 | Optionally save OPF metadata and catalog cover images beside the book files. Catalog-only records can export OPF. A cover reference is included when the corresponding cover was saved. |
| Inspect and open a book | REC-03, DET-01, DET-02, DET-04, DET-09, FNT-06, RDR-01 (partial), RDR-04–05, RDR-08 | Double-click a book or press E to open Book Details. Press V for the built-in EPUB text reader with continuous scrolling and section navigation. The reader resumes the saved position for the same EPUB contents. |
| Edit selected metadata | MED (partial) | Set or clear publisher and series, or add or remove tags across the selection atomically. |
| Convert an EPUB | CNV, PDO (partial) | Convert a readable EPUB into a text-only A4 PDF and attach it to the same record. The catalog preserves the original EPUB and an existing PDF. |
| Change appearance | CFG-01, CFG-02 | Bundled Parchment and Evergreen themes. |
| Run on desktop | SYS-01–03, SYS-14 | Windows, macOS, and Linux source and packaged smoke tests pass. Interactive installation and accessibility acceptance remain open. |

Physical-library selection, additional formats, and full EPUB rendering remain open. The compact list lacks configurable columns, and the sidebar lacks the category browser.

## Implementation order

Start with local workflows that build on the existing store. Finish each work slice with a working user flow and evidence against its inventory IDs. Dependency and risk can change the order within the native backlog.

| Order | Work slice | Starting inventory IDs | Acceptance |
| --- | --- | --- | --- |
| 1 | Folder import | IMP-03, IMP-04 | Implemented for EPUBs. Catalog tests cover traversal depth, mixed results, symlinks, and byte-for-byte copies. Desktop smoke tests cover the native picker routes. |
| 2 | Edit book metadata | MED-02, MET-01–23 | Standard fields available for individual records. Bulk editing supports publisher, series and tag changes. More bulk fields, sort-name generation, custom columns, page count computation, and advanced metadata workflows remain open. |
| 3 | Sort library results | UI-08 | Implemented for title and date added. Tests cover filtering, stable page boundaries, and restoring each tab's choice. |
| 4 | Expand the record and file model | IMP-20–22, REC-01, REC-02 | Create metadata-only records, attach EPUB/PDF files, and replace either existing format. Catalog tests cover interrupted replacements, concurrent changes, and original-byte preservation. |
| 5 | Manage books safely | UI-27, REC-12–16, REC-18–20 | Restore whole books and individual formats through the library Trash and Manage files workflows. |
| 6 | Export books | EXP-01–16 | Save one or more active EPUBs and PDFs, with optional OPF metadata and cover images. Embedded metadata, sidecar reimport, and configurable naming templates remain open. |

| Remaining workflow family | Inventory groups |
| --- | --- |
| Libraries, ingestion, records, metadata, covers and categories | LIB, IMP, REC, MET, MED, COV, COL, ORG, NTE |
| Discovery, saved scopes, views and details | VIR, SRC, FTS, UI, DET |
| Reader, presentation, in-book search and annotations | RDR, APP, IRS, ANN |
| Conversion, format handling and polishing | CNV, TYP, STR, HEU, PDI, PDO, COM, POL |
| Editing, resources, validation, accessibility and revisions | EDT, RES, ESR, CLN, TOC, VAL, IMG, SPL, ACC, REV |
| Export, catalogs, server, preferences, templates and maintenance | EXP, CAT, SRV, CFG, TPL, PLB, URL, PLG, EXT, MNT, SYS, ADD |
| Supported device and firmware workflows | DEV, KBO, KND, DUI, DAU |
| External services, acquisition, news and reference tools | MDB, GET, NEW, RCP, SHR, DIC, AI, NET |
| Downloaded or local components, browser clients and synchronization | TTS, GRM, FNT, WEB, BRD, OPD, SYN, LAI, AUD |

The inventory also lists [conversion formats](calibre-9.19-feature-inventory.md#native-conversion-format-matrix), [database commands](calibre-9.19-feature-inventory.md#local-database-command-reference), and command-line tools under each dependency tier. Track those matrices alongside the IDs, including operation-specific format limitations and supported device, platform and provider combinations. Compatibility with Calibre's CLI syntax, on-disk layout, URL scheme, scripting API and migration data needs its own decisions and acceptance tests. The Calibre Python shell (MNT-15) is an explicit part of that review. Build Passalibre's implementations independently.

## Evidence for parity

Use the inventory IDs in feature notes and tests where practical. Mark a workflow complete when someone can run it end to end on the documented platforms and applicability conditions, with handling for legacy data and failures where relevant. Record environment and versions for dependencies such as devices, providers, downloaded models, and companion clients. Update the reference deliberately if the target Calibre release changes. The 9.19 inventory is a documentation-based baseline and should be refined as runtime checks uncover omissions.
