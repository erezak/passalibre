# Passalibre

Passalibre is a local desktop library for EPUB books, built by Erez Korn / Booklane Labs. The first MVP slice gives you a single library with a cover grid, a book inspector, and the original files available to your system's EPUB reader.

## Run from source

Use Node.js 24 and [Corepack](https://github.com/nodejs/corepack) with the repository's pinned pnpm version.

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

If the first Corepack download needs a proxy, set `HTTPS_PROXY` to your proxy address and run `NODE_USE_ENV_PROXY=1 corepack pnpm install --frozen-lockfile` on Node 24. Check that `NO_PROXY` does not bypass your package registry. These shell settings apply before Passalibre starts.

On macOS, development runs build and launch a local `Passalibre.app` in `release/dev-mac` so the system menu bar uses the Passalibre name. They open the existing development library profile.

Choose **Import EPUBs** to select one or more DRM-free EPUB files. Try the bundled [sample EPUB](examples/books/the-evergreen-door.epub). Search by title or author, select a book for details, and choose **Open in reader** to open the managed copy. Set a default EPUB reader in your OS first. Passalibre keeps its own byte-for-byte copy. The source you selected stays in place.

Choose **Import folder…**, then **This folder only** or **Include subfolders**, and pick a directory. Passalibre skips other file types, symbolic links, and its managed books directory. If any EPUB fails, the status bar reports the result and **View import failures** shows the path relative to the folder you picked.

Importing the exact same EPUB again reuses its existing library entry, even when the source filename changes. The status bar reports how many files were already in the library. EPUBs with different contents remain separate. Existing duplicate entries are kept.

Choose **New book** to create a catalog entry without a file. In its details, choose **Attach file…** to add an EPUB or PDF. A record holds one file of each format. If both are present, choose **Open EPUB** or **Open PDF** to use the corresponding system reader. Attachments use the library's existing managed folder and require a filesystem that supports hard links.

Open **Manage files** in a book's details to replace an attached EPUB or PDF. Select the new file and confirm the replacement. The catalog keeps the book's cover and metadata, and the reader opens the new file. Replacement requires hard-link support. Previous copies stay in the managed book folder and continue to use disk space.

**Appearance** switches between Parchment (Light) and Evergreen (Dark). **Sidebar** and **Details** in the workspace toolbar toggle the two panes. Drag their dividers or use the arrow keys when a divider is focused.

## Use workspace tabs

**All Books** stays open as the first tab. Choose **New tab** to open a separate library view. The tab strip appears when there is a second tab. Use **Tab actions** to duplicate, rename, move, or close a tab. **Reopen closed tab** restores the most recently closed tab. Each tab keeps its own search, selection, layout, and scroll position. The session is saved in the desktop profile and restored on relaunch.

Choose **Covers** for the cover grid or **List** for a compact title and author view. Single-click a book for a quick look. Double-click it or press `e` with a book selected to open **Book details**. Press `v` to open its active EPUB in the built-in reader. The reader works offline and displays text in spine order with section navigation. Reopening the same EPUB resumes the previous section and scroll position. Changed EPUB contents start at the beginning. For the original EPUB layout, images, or a PDF, open the file in your system reader. In List, use Up and Down to move between books and Home or End to jump to the first or last result.

Choose a sort order by title or date added in the workspace toolbar. An explicit title sort takes precedence over the display title. Sorting applies to the entire result set and each tab remembers its own choice.

Use the arrow keys, Home, and End to move among tabs. Delete closes a focused secondary tab.

## Edit book metadata

Open **Book details** and choose **Edit details**. The same screen provides metadata download, cover changes and file management. Edit title, authors and their sort values, series and series index, publisher, dates, rating, tags, languages, ISBNs, other identifiers and comments. Enter one ISBN-10 or ISBN-13 per line in **ISBN**. Passalibre checks newly entered ISBNs and accepts hyphens. Use `type:value` for other identifiers, for example `doi:10.1000/example`. Publication dates can include just the year or month if the full date is unknown. Comments support plain text and formatted HTML with a preview. Page count, book producer, rights and publication type are under **Additional fields**.

The inspector shows available formats, file size, last modified time, record ID and UUID. To change the catalog cover, open **Cover options** and choose a local PNG, JPEG, WebP or GIF. New EPUB imports fill in supported embedded metadata. Edits apply to the catalog and keep the managed book files byte-for-byte intact.

Use **Select books → Edit selected metadata…** to set or clear publisher or series, or add or remove tags across a selection. Clearing series also clears the series index. Tags match case-insensitively. The action applies to the whole selection together.

In **Book details → Convert…**, create an A4 PDF from an active EPUB. The PDF contains text in reading order and is attached alongside the original. Images and publisher layout are omitted. An existing PDF in the book or its format Trash occupies the PDF slot.

Choose **Download metadata…** to look up the selected book in [Open Library](https://openlibrary.org/). The ISBN field is always visible and starts with a valid stored ISBN when available. Clear it to search by title and author. Passalibre loads the description for the selected match when Open Library provides one. ISBN matches can also supply edition details such as publisher, publication date, page count, language and ISBNs. Review the suggested fields before applying them. A downloaded description can replace existing Comments if you select it. Search sends the entered ISBN or title and author, and the detail lookup sends only Open Library record IDs.

Choose **Download cover…**, search online and preview the matching covers before applying one. Passalibre tries [Open Library](https://openlibrary.org/dev/docs/api/covers) and [Google Books](https://developers.google.com/books/docs/v1/reference/volumes/list). It searches by a stored ISBN when available, or by title and author. Google Books may reject requests without a key. The catalog cover changes when you choose **Use selected cover**.

Open **Settings → Network proxy** to use your operating system proxy, connect directly, or enter a custom HTTP, HTTPS, or SOCKS5 proxy address. For example, `http://127.0.0.1:9051` points to port 9051 on the computer running Passalibre. The saved setting applies to Passalibre’s Electron networking, including provider searches and image downloads. System readers launched from Passalibre manage their own connections. **Test connection** sends a fixed sample request to Open Library without book or library information.

## Trash and restore books

To remove books from the library view, choose **Select books**, click the books you want, and choose **Move to Trash**. Open **Trash** in the sidebar to select books and restore them. Trash retains the complete records and their files in their managed folders, so moving books there keeps using the same disk space. Importing an EPUB whose only copy is in Trash creates a new active record. Restoring the earlier record keeps both.

To remove files from a book while keeping its catalog entry, use **Manage files** in the inspector. Move an individual format or all active formats to Trash and restore each format from the same menu. A trashed format must be restored before you can replace it.

To export a file, open **Manage files** and choose **Save EPUB copy…** or **Save PDF copy…**. Pick a new file name outside the library. Passalibre copies the current file byte for byte and protects any file already at the destination.

To export several books, choose **Select books**, pick the entries, and open **Export selected…**. Choose all active formats, EPUB or PDF, or the preferred format (EPUB first, PDF as fallback). Use one folder per book or put every file in one folder. Use **Include OPF metadata** and **Include catalog cover** to save those as separate files. Books without an EPUB or PDF can still export their metadata. The exporter reports collisions and missing files and continues with the other books.

## Store and move a library

The library folder lives inside Electron's per-user application data directory. It contains `catalog.sqlite`, `books/`, and `extensions/`. Quit Passalibre before copying the entire library folder. Book locations are relative to that folder. Treat `books/` as managed storage and keep personal files outside it. The app records startup and import outcomes in `application.log` alongside the library folder.

New libraries organize EPUBs as `books/<first listed author>/<title> [<book ID>]/book.epub`. Each book has its own directory. The stored path uses the import-time author and title and stays stable when displayed metadata changes. Books without an author use `Unknown Author`.

To recreate a library that uses the older flat layout, choose **Open extensions folder** in the old build and go up twice. Quit Passalibre, rename `library` to keep a backup, then launch the new build and reimport your source EPUBs. If needed, use the backup's `books/` directory as your import source. Keep the backup until you have verified the new library.

## Install an example extension

Choose **Open extensions folder** in the sidebar, copy a JSON manifest from [examples/plugins](examples/plugins), and restart Passalibre. For the Lamp-lit Library theme, copy both its manifest and sibling asset folder. Copper & Paper appears in Appearance. Clear library search appears as a sidebar command. Remove the manifest and restart to deactivate it.

## Build and verify

```sh
corepack pnpm typecheck
corepack pnpm test
corepack pnpm test:desktop
corepack pnpm package:dir
corepack pnpm benchmark
```

Run the desktop smoke test after the build. Linux needs a graphical session or `xvfb-run -a corepack pnpm test:desktop`. An unpacked app lands in `release/`. Run the packaging command on its target operating system.

| Target | Command | Output |
| --- | --- | --- |
| macOS | `corepack pnpm package:mac` | ZIP with the app |
| Windows | `corepack pnpm package:win` | NSIS installer |
| Linux | `corepack pnpm package` | AppImage |

These scripts never publish automatically. Local package signing depends on the signing setup on the host. See the [benchmark method and baseline](docs/BENCHMARKS.md).

See [progress and scope](docs/PROGRESS.md), [architecture decisions](docs/adr), and [extension manifests](docs/EXTENSIONS.md).

## Project

Passalibre is [Apache-2.0 licensed](LICENSE). See [attribution](docs/ATTRIBUTION.md), [contributing](CONTRIBUTING.md), [governance](GOVERNANCE.md), and [security reporting](SECURITY.md). The [roadmap](docs/ROADMAP.md) tracks the MVP gates and later milestones.
