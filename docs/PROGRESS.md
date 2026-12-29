# Passalibre MVP progress

## Library Health

Source builds after 0.1.6 add a local health workspace. Worker and compiled renderer tests cover scanning, dismissal, restart, bulk preview and edition comparison. A synthetic catalog exercises 5,000 records. Native Electron testing remains open because the headless sandbox denied creation of Chromium’s singleton socket. Storage cleanup and individual integration checks are outside this slice. See [the design decision](adr/0012-library-health.md).

OneDrive v5 adds a background backup with a dedicated progress dialog, a status bar entry, and account-scoped resume checkpoints. Backups reuse one folder per library and keep its managed author and book paths.

## Booklane background sync

Passalibre 0.1.4 and its matching Booklane plugin run an approved Wi-Fi or USB sync after the setup dialog closes. Passalibre 0.1.5 keeps titles in the transfer dialog and adds Pause, Resume, and Stop between sync items.

## OneDrive plugin

Source builds can sign in to personal OneDrive, select a remote folder, detect a Calibre catalog, and preview a merge with local books. Choose Copy to import EPUB and PDF files into the local library’s managed author and title subfolders. The optional plugin saves sign-in and copy history, resumes interrupted jobs, shows failures by file, and backs up the active library to its OneDrive app folder. See the [OneDrive plugin guide](ONEDRIVE.md).

## Community reading adapters and Hardcover status sync

Current source builds add signed community adapters with global opt-in, per-plugin grants, and sandboxed reading event delivery. The official Hardcover plugin adds separate reading authorization and per-book status review and transfer. The updated Hardcover package installs through **Plugins** from the verified package shipped with the source build.

## Reading dashboard

Current source builds show Continue Reading, Want to Read, Reading, and Finished shelves. A successful built-in EPUB open records recency, and readers can set status in the library or mark a book finished in the reader.

## Library backup and restore

Current source builds can back up the catalog, managed files, and portable reading and workspace state. Restore verifies the backup in a separate profile before offering to open it.

## Reflowable EPUB reader

Current source builds render formatted chapters with images, tables, footnotes, and book-provided contents. Reading preferences are stored locally. The app keeps a chapter location when text reflows and falls back to extracted text for sections without supported rich content.

## Hardcover sign-in

Source builds bundle Hardcover v13. Update the plugin under Plugins after rebuilding. It recognizes equivalent permission sets from [Hardcover capabilities](https://api.hardcover.app/capabilities) and reports safe token exchange diagnostics. Reading sync still requires a separate opt-in. Automated tests use simulated token responses. A live account sign-in remains unverified.

## Hardcover background sync

Current source builds can sync the Hardcover library after reading access is authorized. The plugin owns matching, checkpoints, status reconciliation, and the status-bar view. Group By can use namespaced plugin fields, including Hardcover match status.

## Library grouping

Current source builds group covers by read status, primary author, or series. The verified Hardcover package adds grouping by whether a book contains a Hardcover identifier. Group headers and pages share the same ordering and filtering, and older views saved with series grouping still open by series.

## Series grouping and order

Current source builds can group the cover grid by series. The catalog returns group sizes for matching books, and the grid keeps loading covers by page. Workspace tabs and saved views remember the setting. From a series heading, edit individual numbers or preview and save consecutive numbering for the full series.


This is a historical implementation log. Statements about planned or remaining work describe the project at the time each slice was recorded; they are not current status. For present capabilities and limitations, see the [README](../README.md), [roadmap](ROADMAP.md), and [limitations](LIMITATIONS.md).

## Dark sidebar and community extensions in Preview 6

Manually installed theme files use the community extension loader. If an enabled official theme and a manually installed copy share an ID, Passalibre reports the usual duplicate-extension error. [Remove old copies manually](USER-GUIDE.md#remove-manually-installed-theme-copies) to switch to the official plugin. The sidebar shortcut is gone, and fresh libraries open without an extensions folder. Preview 6 ships the dark sidebar texture in the corrected Lamp-lit Library package and reuses the other four Preview 5 packages.

## Official themes in Preview 5

Current source builds recognize the published Preview 5 Lamp-lit Library package and offer an explicit update that preserves its enabled or disabled setting. The older package is not loaded.

Copper & Paper and Lamp-lit Library install through **Plugins** in current source builds. Lamp-lit Library keeps its textured dark palette and **Focus library search** command. The Preview 5 workflow stages five version-matched plugin packages alongside the desktop installers. See [plugin setup](USER-GUIDE.md#install-optional-plugins).

## Booklane Wi-Fi sync (source builds)

Source builds add local service discovery, manual address fallback, six-digit
phone confirmation and pinned HTTPS transfers without ADB. Automated desktop
and Android checks cover the handshake; an isolated physical-phone harness
confirmed discovery, pairing and real Passalibre preview and EPUB apply. The
user also reported a successful unplugged manual UI pairing and synthetic EPUB
transfer with an isolated desktop profile and a non-debuggable, debug-key-signed
Android release variant. Published builds remain unverified. See
[Booklane sync](BOOKLANE-SYNC.md).

Desktop review fixed repeated discovery on rerenders and added an explicit
confirmation before polling the phone for approval. The selected address stays
fixed through pairing and sync. The renderer regression test covers these
checks, and the transport test verifies that a certificate mismatch prevents
the desktop from sending a bearer token.

## Dedicated plugin dialog

**Plugins** now sits beside **Settings** in the library toolbar. The dialog lists the three Booklane Labs integrations and offers a separate **Install from file…** action. Preview 3 accepts the existing Preview 2 plugin packages.

## Optional plugins in Preview 2

Hardcover, Android Folder Sync and Booklane install separately through **Settings → Plugins**. Preview 2 stages their version-matched downloads alongside the three desktop packages and includes the plugin files in the release checksums. The app checks downloads against its built-in catalog. See [plugin setup](USER-GUIDE.md#install-optional-plugins).

## Sync the Booklane library over USB

The desktop previews EPUB copies in both directions and progress changes for the focused book, checked books or the entire library. A temporary ADB forward talks to Booklane’s authenticated loopback session. File imports use Passalibre’s managed library workflow. A simulated Android peer exercises transfer and progress through the HTTP protocol. A compatible Booklane Android build and a physical USB round trip are pending. See the [protocol and workflow](BOOKLANE-SYNC.md).

## Jump by percentage in the EPUB reader

The reader estimates a book-wide position by measuring readable text across sections on demand. It skips sections without text when estimating intermediate positions, validates that the active EPUB is still the same, and saves the destination through the existing reading-position workflow. See the [user guide](USER-GUIDE.md#browse-and-read).

## Review duplicate EPUBs during import

Manual file and folder imports still reuse byte-identical active EPUBs. When different bytes match an existing title and author set, readers can choose an entry and attach or replace its EPUB, keep a separate entry, or skip the file. Replacements retain the previous file. Passalibre rechecks the source and the selected format before applying the decision. See the [user guide](USER-GUIDE.md#import-books).

## EPUB accessibility information

The offline EPUB reader displays publisher-declared accessibility metadata without modifying the library or reading position. It reads supported declarations from the package document in existing and newly imported EPUBs. The release announcement and the [official 9.20 notes](https://calibre-ebook.com/whats-new) informed the related reader, import, and conversion items on the [roadmap](ROADMAP.md#reader-import-and-conversion-priorities).

## Booklane reading progress

The included desktop plugin imports and exports a bounded versioned JSON file, matches by ISBN, title/author/edition, or EPUB hash in that order, and previews changes before updating the local reader. Sections with existing different positions are opt-in. Positions on the same section keep their local scroll offsets. Remapping across different EPUB files requires a unique matching section fingerprint. The [wire contract](BOOKLANE-PROGRESS.md) documents the Android implementation and book fixture. Android integration and library transfer remain separate work.

## Sync the Android folder with the library

Android Folder Sync now uses the managed library on the desktop side. New Android EPUBs and PDFs are imported through the library worker. Same-format, byte-identical files match regardless of filename, including retained files in Trash for inbound deduplication. PDF import shares the format-aware rollback journal and derives the title from the filename. The one-way **Send to Android…** action still works for selected books.

## Send selected books to Android

The library's **Send to Android…** action sends active EPUB and PDF formats directly to the chosen Android folder. It reuses the included USB plugin and its compare-before-copy workflow. The preview reports conflicts and unavailable files. The main process resolves catalog paths again at apply time and checks the uploaded bytes before publishing. See the [user guide](USER-GUIDE.md#send-catalog-books-to-android).

## Android Folder Sync

The included plugin previews copies and conflicts and transfers missing EPUBs and PDFs in both directions over USB. It uses an Android SDK Platform-Tools executable supplied by the user. This original version used a desktop exchange folder. The library sync above replaced that workflow. See the [user guide](USER-GUIDE.md#sync-an-android-folder) and [device integration decision](adr/0004-device-folder-sync.md).

Verification covers the preload and dialog workflow, two-direction nested copies through a simulated ADB executable, conflict and filename handling, source or destination changes after preview, and a changed device transport. The physical handset and its USB permissions still need a device test.

## Workspace layouts

Catalog sidebar is the default, with direct Author, Series, and Tag browsing. Cover-first provides larger tiles and puts the selected book’s actions below the library. The toolbar selector saves the layout for the user profile independently from each tab’s Covers or List view. Both layouts use the same theme and library data. See the [user guide](USER-GUIDE.md#workspace-layouts) and the [project site](https://erezak.github.io/passalibre/#layouts).

## Slice 31 · Hardcover metadata plugin

Hardcover is the first included metadata plugin. Users connect with a personal API token under **Settings → Included plugins → Hardcover settings…**, then select Hardcover under **Download metadata…**. The existing comparison and apply flow handles the results. Open Library remains the default. The shared proxy governs both providers. The plugin keeps the token only for the current app session and supports catalog lookup without account library synchronization.

The production build, type check, and 99 automated tests passed. The Linux unpacked package contains the compiled plugin. An independent review prompted a catalog-only connection probe. The local environment blocked Electron's startup socket, so the native smoke check and a live authenticated lookup remain open.

Hardcover HTML descriptions now retain their format when applied. The download preview and Book Details share the restricted HTML renderer, including for legacy formatted descriptions associated with a Hardcover identifier.

Passalibre can open Hardcover sign-in in the default browser. The plugin supports the desktop URL scheme `dev.booklane.passalibre` and an ephemeral loopback fallback. It requests catalog read access and keeps credentials in memory. The project’s registered public client ID enables browser sign-in in regular builds.

Hardcover now uses browser sign-in only. The app restores credentials from the OS-encrypted profile file across restarts, saves rotated refresh tokens, and clears the file on disconnect.

## Slice 32 · Browse filter values

Open **Filters…** to browse authors, series, and tags already in the library. Search the bounded list and select a value to fill an exact filter. Counts cover active books across the library. Applying filters still affects the current tab and combines the selected values with the tab’s text search.

## Slice 30 · Export an updated EPUB

**Book details → Manage files → Export updated EPUB…** writes catalog metadata and cover art into a new EPUB. The export keeps the original publication identifier, reading order, navigation, and unrelated resources. The existing **Save EPUB copy…** action remains byte-for-byte. Updated exports use the same staged, no-overwrite publication path as other single-file exports.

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

## Slice 2 · Workspace and release foundations

All Books remains the first, permanent view. New tabs, duplication, rename, reordering, close and reopen, keyboard navigation, and restoring separate search, book selection, and scroll state are available. The tab strip disappears with just All Books open.

At this point in the project, repository foundations included Apache 2.0 and attribution, contribution and governance, security reporting and threat modeling, dependency update and audit configuration, CI, native packaging commands, and a four-tier catalog benchmark. The roadmap then tracked remaining MVP work and a separate MMP proposal.

Eight automated tests pass, including a built renderer test for independent tab state, pinned-tab protection, keyboard focus after close, and restored search, selection, and scroll. The 50,000-book catalog p95 was 22.35 ms for title search and 23.04 ms for author search on the benchmark host. It took 413.79 ms to materialize the full list at p95. These figures cover the catalog, and the [benchmark notes](BENCHMARKS.md) track end-to-end desktop measurements separately.

Dependency policy blocks high and critical advisories. The full audit reports two moderate instances of a single transitive build-tool advisory. The [threat model](THREAT-MODEL.md) records the advisory and dependency paths.

The Linux unpacked build succeeded, and its archive contains the license, notice, and attribution files. The local desktop smoke attempt stopped before an Electron window opened because the execution environment denied a Chromium local socket. Native GUI and Windows/macOS packaging results remain open.

## Slice 3 · Large-library browsing

The catalog returns at most 100 books per request. The grid mounts only visible and nearby rows and loads more metadata as users scroll. The inspector retrieves the selected book independently of grid pages. Tabs restore their scroll position after the grid is ready. The desktop keeps at most 256 encoded covers or 32 MiB in an LRU cache.

The benchmark measured a 3.08 ms p95 for the first page at 50,000 books and a 4.76 ms p95 at 100,000 books. The automated renderer test verifies bounded card mounting, keyboard navigation to a distant page, and selection retention. See [benchmarks](BENCHMARKS.md) for full timings and their limits.

The first hosted desktop run reached the test script on all three platforms and found that the script invoked a pnpm shim the runners lacked. Nested commands now use Corepack directly.

## Slice 4 · Declarative community palettes

Theme plugins can override a documented set of color roles. Values are parsed as data and limited to six-digit RGB colors. A single manifest can register a theme and a command together, as demonstrated by Lamp-lit Library. Existing manifest IDs and saved preferences remain compatible. Invalid, duplicate, or conflicting contributions register nothing from the affected manifest.

## Slice 5 · Published-work import fixture

Added a complete EPUB 3 edition of Charlotte Perkins Gilman's public-domain story with documented provenance. EPUBCheck 5.2.1 reported zero errors or warnings. The catalog test verifies metadata, author search, and byte-identical managed storage. All 14 local tests passed.

The hosted Desktop CI run for the paged-catalog checkpoint passed native Electron smoke tests and packaging on Linux, macOS, and Windows.

## Slice 6 · Scoped themes and native release checks

Theme manifests can now ship validated decorative stylesheets and declared local raster assets. Rules apply to six stable component hooks within the active theme. The offline protocol serves the compiled sheet and declared files only. The Lamp-lit Library example includes a stylesheet and a small raster texture. Tests exercise valid resources, forbidden CSS, unknown assets, and native stylesheet application and removal.

The virtual grid now retains a focused card while it is outside the mounted viewport. The regression scenario scrolls deep into the list, verifies focus retention, and jumps to the final book by keyboard.

The packaged Linux benchmark covers four catalog sizes. Desktop CI also runs native smoke checks against the built executable on each platform. The [release-readiness report](RELEASE-READINESS.md) records evidence and manual release checks.

## Slice 7 · Compact library list

The workspace now offers Covers and List in each tab. The list shows titles and authors, and reuses the paged catalog, selection, inspector, and external-reader actions. Layout persists across relaunch and is copied when duplicating a tab. Older tabs open in Covers. Changing layout starts at the top because the grid and list use different row heights.

Renderer and desktop tests cover switching layout without losing the search or selection, restoring a list tab after relaunch, and reaching the final row of a 1,000-book catalog by keyboard while keeping mounted rows bounded.

## Slice 8 · Folder import

**Import folder…** adds EPUBs from one directory or includes its subfolders (IMP-03 and IMP-04). The worker discovers files incrementally and reuses the file import pipeline. Symbolic links and the managed books directory are skipped. The status bar distinguishes cancellation, an empty selection, and completed imports with individual failures. Successful imports preserve source files byte for byte.

## Slice 9 · Reuse exact EPUB imports

File and folder imports reuse the existing record for an EPUB with identical bytes and report already-present files separately. The catalog adds a fingerprint table and discovers legacy file sizes during import. Matching compares streamed SHA-256 digests, including the current managed file on an indexed hit. Existing duplicate records and editions with different bytes remain separate.

## Slice 10 · Managed book folders

New libraries group each book in an author and title directory, with a stable ID in the title folder (LIB-12). The catalog records relative paths so the entire library remains portable. Existing flat libraries can be backed up and recreated from the original EPUBs.

## Slice 11 · Edit details, sorting, and desktop branding

The inspector now edits title and authors (MED-02, MET-01, MET-03). Saves update catalog display and search together while preserving the managed EPUB. The workspace sorts by title or date added in either direction, with stable pagination and a saved preference per tab (UI-08).

The app sets the Passalibre Dock icon on macOS and uses the packaged app's taskbar identity and the Passalibre window icon on Windows.

## Slice 12 · macOS development bundle name

Running the bare Electron development binary still showed Electron in the macOS system menu bar. The development launcher now builds and runs a local Passalibre app bundle whose native metadata carries the Passalibre name. The launcher selects the previous development profile by default and accepts an explicit profile override.

The shared application icon uses a transparent canvas around the rounded book artwork. The desktop window, Dock, and packaged application use the updated asset.

## Slice 13 · Metadata-only records and file attachments

Create a book without a format, then attach an EPUB or PDF from the inspector (IMP-20, IMP-21, REC-01, REC-02). Each attached file has its own stored fingerprint and can be opened in the system reader. Catalog v4 promotes existing EPUB fingerprints to format rows through an in-app transaction. The record IDs, paths, covers, metadata, and EPUB bytes are retained.

## Slice 14 · Standard book metadata

Create and edit individual records with the standard fields in MET-01–23, plus page count, producer, rights and publication type. Comments support plain text and a restricted HTML preview. The inspector displays file size, formats, last modified, a stable numeric record ID and the library UUID. Choose or remove a local cover through native controls (COV-03, COV-07). The imported file stays byte-for-byte intact.

New EPUB imports read common Dublin Core, EPUB and Calibre metadata. Schema v5 upgrades existing folder-based libraries in place. Its migration preserves the existing metadata and uses the date added as the initial last-modified fallback. Extra fields from existing EPUBs are populated on new imports only. Reimporting identical bytes still reuses the existing record.

Bulk metadata workflows, automated sort name and page count generation, custom columns and metadata download remain open.

## Slice 15 · Replace an existing format

Use **Manage files** to replace an attached EPUB or PDF (IMP-22). The app validates the selected file and activates it on the same record. Catalog metadata, cover, paths of the other formats, and the selected source file are preserved. The new file size and last modified time appear in the inspector. EPUB duplicate detection uses the active copy.

Schema v6 adds active file revisions and upgrades existing libraries in place. The staged file and journal let startup clean up a replacement interrupted before commit. Superseded copies remain in the managed book folder. The app has no revision browser or restore control in this slice.

## Slice 16 · ISBN and online metadata suggestions

ISBNs have a dedicated field in the inspector and editor. Newly entered ISBN-10 and ISBN-13 values get checksum feedback. Existing typed ISBNs and valid bare book identifiers are recognized. New EPUB imports recognize valid bare ISBNs. Existing ISBN values stay editable alongside the book's other identifiers.

**Download metadata…** searches Open Library using the selected ISBN or the title and author in the form. Following Calibre's single-book workflow, the app prefills a valid stored ISBN, displays candidates, and lets the reader choose which suggested changes to apply. Edition matches can supply publication details, ISBNs, page counts and tags. Work matches can supply title, authors and tags. Applying adds tags and identifiers to the existing lists and changes other selected fields on the catalog record. Downloaded covers, descriptions and bulk lookup remain open.

References: [Calibre metadata editing](https://manual.calibre-ebook.com/metadata.html) · [Open Library Books API](https://openlibrary.org/dev/docs/api/books) · [Open Library Search API](https://openlibrary.org/dev/docs/api/search)

## Slice 17 · Recoverable whole-book Trash

Select one or more books in either view and move them to Trash. Restore selected records from the paged Trash view (UI-27, REC-12–13, REC-18–19). A book's UUID, metadata, cover, formats and older file revisions survive the round trip. Trashed records leave active search, counts, and exact EPUB import matching. An EPUB reimported while its previous record is in Trash gets a new active record. Restoring the previous record keeps both.

Schema v7 records the trash timestamp in the catalog. Managed files stay in place. The library can restore whole books across restarts. Format-level trash and permanent removal remain open.

## Slice 18 · Recoverable format Trash

Use **Manage files** to move a single format or all formats to Trash and restore each format independently. The book remains available for metadata editing and keeps its cover, files, IDs, and earlier file revisions. Schema v8 records format visibility separately from the state of the entire book. Trashed formats are unavailable to the reader and active import matching. Restoring a book from the library Trash preserves its format choices.

## Slice 19 · Save a copy

Use **Manage files** to save a byte-for-byte copy of an active EPUB or PDF (EXP-01, EXP-05, EXP-15). The native save dialog suggests a sanitized title-based name. The desktop process validates that the destination is outside the library and publishes without overwriting. The default publication uses an exclusive hard link from a synced stage. Filesystems without hard links use an exclusive copy. A process stop can leave a staging file, and an interruption during the fallback copy can leave an incomplete destination.

## Slice 20 · Export selected books

Choose **Export selected…** while selecting books. Save all active formats, a chosen format, or one preferred format with EPUB first. Choose a flat folder or one folder per book (EXP-02–07, EXP-15). The catalog ID disambiguates file names. Exports protect existing paths and report per-file or per-book issues while continuing with the rest of the selection.

## Slice 21 · Export catalog metadata and covers

Batch export can save a standalone OPF sidecar from the current catalog fields and a separate copy of the stored cover (EXP-11–12). An OPF cover reference appears when the corresponding cover was saved successfully. A title-only catalog record can export OPF without a book file. EPUB and PDF copies use their existing embedded metadata. Reading standalone sidecars back into the catalog remains open.

Reference: [Calibre filesystem export options](https://manual.calibre-ebook.com/generated/en/calibredb.html#export).

## Slice 22 · Metadata dialog and network settings

Metadata lookup and comparison now use a viewport-sized dialog with a scrollable body, reachable actions, and keyboard focus restoration. Settings provides a persistent system, direct, or custom proxy for Open Library. Lookup errors can open Settings while preserving the current search. **Test connection** checks Open Library through the saved route without sending book data.

## Slice 23 · Visible ISBN search and book descriptions

The download form always shows ISBN, title, and author. A filled ISBN takes priority. Clearing it enables a title and author search. The selected Open Library match loads its description from the work or ISBN edition record when available. An ISBN match can also provide language codes. Failed detail requests preserve the initial suggestions and can be retried. Downloaded descriptions use plain text in the catalog Comments field. Replacing existing comments requires selecting the Description change. Online covers, more metadata sources, and bulk lookup remain open.

## Slice 24 · Book Details, EPUB reading and online covers

Double-click or press **E** on a selected book to open **Book details**. Use the same screen to edit fields, download metadata or a cover, and manage files. **Convert…** marks the future conversion entry point. Press **V** or choose **Read EPUB** to open the active EPUB in a local, plain-text reader. It follows the publication spine and supports section navigation. Full publisher layout, inline images, and reading-position persistence remain open.

**Download cover…** looks up the current book in Open Library and Google Books, displays vetted candidates with their sources, and applies the selected preview to the catalog. Coverage varies by provider, and Google Books may require credentials from some networks. The saved network proxy now configures the workspace and provider sessions and Electron runtime networking. External applications have independent network settings.

## Slice 25 · Reader resume

The built-in EPUB reader remembers the section and scroll offset across app restarts (RDR-04–05). A changed EPUB fingerprint starts a fresh reading position. Edits to catalog metadata preserve the position. The profile stores up to 500 recent book positions.

## Slice 26 · Bulk metadata

Use **Select books → Edit selected metadata…** to set or clear publisher and series, or add or remove tags across the selection. Clearing series also clears its index. Edits update search and report the number of changed records. A stale selection rolls back the entire operation.

## Slice 27 · Convert EPUB to an attached PDF

**Book details → Convert…** creates an A4 text PDF in reading order from an active EPUB and attaches it alongside the original. Passalibre extracts bounded text and uses Chromium to print a local document. Images and publisher styling are omitted. Conversion checks the source fingerprint again at commit and leaves existing PDFs, including trashed PDFs, in place.

## Slice 28 · Exact library filters

Choose **Filters…** to narrow the active tab by author, series, and tag alongside free-text search. Filled filters combine, are case-insensitive, and apply across the entire active catalog before sorting and paging. Each tab saves its own filters in the local profile. The catalog schema is unchanged. Filtered queries read the existing metadata in the library worker. The unfiltered count and page path stays in place.

## Slice 29 · Named saved library views

Use **Saved views…** to store the active search, filters, sort, and layout under a name. Opening it creates a new tab with live catalog results. Presets survive relaunch in the local profile independently of the tabs. This does not change the catalog format or library export.
