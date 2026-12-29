# Passalibre user guide

## Import books

Choose **Add books → Import EPUBs…** to select one or more DRM-free EPUB files. You can try the [sample EPUB](../examples/books/the-evergreen-door.epub). Passalibre keeps a byte-for-byte managed copy and leaves the source file in place. Supported embedded metadata is added to the catalog during import.

To bring in a directory, choose **Add books → Import folder…**, select **This folder only** or **Include subfolders**, and pick the directory. Passalibre skips other file types, symbolic links, and its managed books directory. If an EPUB fails to import, check **View import failures** in the status bar for the path relative to the directory you selected.

Importing the exact same EPUB again reuses its active library entry, even if the source filename changed. The status bar reports how many files were already in the library. When a different EPUB has the same title and the same set of authors as an active entry, **Possible duplicate EPUB** lets you review the match. Titles and authors are compared without regard to case, extra spaces, or author order. Files without author metadata still get the byte-identical check. Existing duplicate entries are kept.

- **Attach EPUB** adds the file to the selected entry if it has no EPUB. The imported EPUB can supply a cover if the entry has none.
- **Replace EPUB** makes the incoming file the active EPUB and retains the previous file in the library folder. The entry keeps its catalog details, cover, and other formats. Restore an EPUB from Trash before replacing it.
- **Keep as separate book** imports a new entry. **Skip file** moves to the next match. Use **Skip remaining** to set aside the rest of the review. Books that have already been imported stay in the library.

Duplicate review runs for manual file and folder imports.

## Library Health

Available in source builds after 0.1.6. Open **Health** in the toolbar and choose **Run full scan**. You can close the dashboard while the worker checks the library. Click the status bar progress to return. Passalibre checks catalog changes automatically. Run a full scan again after changing files outside Passalibre.

Choose a category, severity and check. Counts represent findings, so a group of four matching editions counts once. Errors flag unreadable content. Warnings call for investigation. Suggestions include optional ISBNs, missing covers and gaps in series. **Dismiss** hides a finding across restarts. Open **Dismissed** to restore it.

- **Review** shows details and lets you choose a replacement file with confirmation. Scans never change books. Only active records and formats are checked.
- **Edit**, **Series order**, **Find covers** and **Find metadata** open existing workflows. Online searches require an explicit provider action.
- **Fix selected** previews language, series, publisher or tag changes for up to 500 books before applying them. Filter by the relevant check first. Replacing languages sets the complete list of language codes.
- **Compare & merge** lets you choose which entry to keep. For groups larger than two, select a pair. Confirm only after comparing editions. The other entry and its files move to Trash. A matching title alone never creates a duplicate finding.

Full scans check file fingerprints, EPUB package, manifest and reading-order references, PDF headers and cover headers and dimensions. They do not validate every chapter link, decode every image or inspect detached files, retained revisions or Trash. A record without any attached formats is allowed.

## Browse and read

Use **Search library** to find books by title, author, or other metadata such as series, tags, or ISBN. Choose **Covers** for the cover grid or **List** for a compact title and author view. In **List**, use Up and Down to move between books, or Home and End to jump to the first or last result. The **Sort books** control orders the entire result set by title or date added. When a book has an explicit title sort value, title sorting uses that value.

In current source builds, use **Group by** in **Covers** to browse filtered results by series, read status, or primary author. Read status includes Reading, Want to read, Finished, and No read status. Primary author uses the first listed author for each book. The enabled Hardcover plugin adds **Hardcover match**, which groups books by matching outcome. For a duplicate match, select the book or open **Book details** to see and open the other local entry. Run sync to refresh matches recorded by an earlier version.

When grouping by series, numbered books come first in volume order, followed by books without a volume number. Books without a series appear under **Ungrouped**. Workspace tabs and saved views remember grouping. Choose **Edit series order** beside a series heading to edit the volume numbers for the entire series, including books outside the current search or filter. For consecutive numbering, select **Renumber consecutively from 1**, drag books or use the move buttons, review the proposed numbers, and save.

Choose **Filters…** to narrow the current tab by exact author, series, or tag. Use **Browse authors**, **Browse series**, or **Browse tags** to find and select values already in the library. The list shows up to 20 matching values and counts active books across the whole library. You can also type a value directly. Filters use the same Unicode normalization and lowercase matching as search. A book must match every filled field and any text in **Search library**. Reopen the dialog to change or clear its filters. Filters are saved with the tab.

Single-click a book to select it. Open **Book details** by double-clicking the book, pressing `e` with the book selected, or choosing **Book details…** from the details pane or the selection bar.

- For the built-in reader, select a book with an active EPUB and press `v`, or choose **Read EPUB** in **Book details**. The reader works offline. In current source builds, reflowable EPUBs can display formatted text, bundled raster images, tables, and footnotes. Use **Contents** when the book has a table of contents, or use **Previous**, **Next**, and the **Section** menu. Follow a footnote or other internal link and choose **Back to previous location** to return. **Reading settings** adjusts text size, line spacing, and theme. Reopening the same EPUB resumes the saved section and reading position. When the EPUB contents change, reading starts at the beginning.
- Choose **Go to percentage…**, enter a number from 0 to 100, and press **Go** or Enter. Passalibre uses the amount of readable text in each section and scrolls to an approximate position. Zero opens the beginning and 100 opens the end. Books beyond the scan limit (500 sections or 32 MiB of section XHTML) and books with no measurable text still use the **Section** menu.
- Choose **Accessibility information** in the reader to see any access modes, accessibility features, hazards, summaries, and conformance declared in the EPUB. These are publisher declarations about the book. The panel reports when the EPUB provides none and works offline with books already in your library.
- To use your system's default app for a format, set its file association in your operating system. In **Book details**, choose **Open EPUB in default app** for an EPUB. Use **Open in reader** in the details pane when the book has one active format, or **Open EPUB** or **Open PDF** when it has both. The system app opens the managed file and can display the original EPUB layout and images or read a PDF.

## Reading dashboard

In current source builds, choose **Reading** in the toolbar. **Continue Reading** resumes books in the built-in EPUB reader and uses saved positions from earlier versions. **Want to Read**, **Reading**, and **Finished** show books by their reading status. Set **Reading status** in the selected book’s details, or choose **Mark as finished** in the EPUB reader. Opening an EPUB moves it to Reading unless it is already Finished.

## Workspace layouts

Use **Workspace layout** in the top toolbar to switch between two layouts. Passalibre remembers the choice across restarts. Each tab still keeps its own **Covers** or **List** setting.

- **Catalog sidebar** is the default. The sidebar gives you direct access to **Authors**, **Series**, and **Tags**. Use **Sidebar** and **Details** to show or hide the panes. Drag a divider to resize a pane, or use the arrow keys when the divider has focus. In the details pane, expand **More book actions** for metadata and cover downloads, file management, and cover options.
- **Cover-first** gives the library more space. Select a book to get reading and editing controls below the grid, plus a **More** menu for book details, metadata downloads, and cover downloads. Open **Library** in the toolbar to reach navigation, Trash, and **Appearance**.

## Use workspace tabs and themes

**All Books** stays open as the first tab. Choose **New tab** to open a separate view of the library. The tab strip appears when there is a second tab. **Tab actions** lets you duplicate a tab or rename, move, and close a secondary tab. **Reopen closed tab** restores the most recently closed tab. Each tab keeps its search, selection, Covers or List view, sort order, and scroll position. Passalibre saves the workspace session in the desktop profile and restores it on relaunch.

Choose **Saved views…**, enter a name, and select **Save current view** to keep the current search, filters, sort, and layout. Open a saved view in a new tab from the same dialog. It runs against the current catalog. Changing or closing the tab does not edit the view. **Remove** deletes the saved view and leaves any tabs opened from it intact. The profile holds up to 20 saved views.

Use the arrow keys, Home, and End to move among tabs. Delete closes a focused secondary tab. Use **Appearance** in the sidebar to choose **Parchment (Light)**, **Evergreen (Dark)**, or an installed theme.

## Create entries and manage files

Choose **Add books → New book**, fill in the catalog details, and choose **Create book** to save an entry without a file. Open **Book details** for the entry and choose **Attach file…** to add an EPUB or PDF. Each entry has one slot per format.

To replace a file, open **Manage files** in the book's details and choose **Replace EPUB…** or **Replace PDF…**. Pick the new file and confirm with **Replace EPUB** or **Replace PDF**. The catalog keeps the book's cover and metadata, and the reader opens the new file. Previous copies remain in the managed book folder and still take up disk space. Attachment and replacement require a filesystem that supports hard links.

To convert a book, open **Book details**, choose **Convert…**, then **Create PDF**. Passalibre creates an A4 PDF from the active EPUB's text in reading order and attaches it alongside the EPUB. The generated PDF contains text only. An existing PDF, including one in the format Trash, occupies the PDF slot.

## Edit metadata and covers

Open **Book details** and choose **Edit details**. Edit the title, authors and their sort values, series and series index, publisher, dates, rating, tags, languages, ISBNs, other identifiers, and comments. Enter one ISBN-10 or ISBN-13 per line in **ISBN**. Passalibre validates newly entered ISBNs and accepts hyphens. Enter other identifiers one per line in `type:value` form, such as `doi:10.1000/example`. For an incomplete publication date, use a year or a year and month. Comments support plain text and formatted HTML with a preview. **Additional fields** holds page count, book producer, rights, and publication type. Choose **Save details** to apply your edits to the catalog. The managed book files keep their original bytes.

The details pane shows the available formats, file size, last modified time, record ID, and UUID. To set a local catalog cover, open **Cover options** and choose **Choose cover…**. Use a PNG, JPEG, WebP, or GIF image.

To make the same edit across books, choose **Select books**, pick the entries, and choose **Edit selected metadata…**. Set or clear the publisher or series, or add or remove tags. Clearing the series also clears its index. Tags match case-insensitively. Passalibre applies the change to the whole selection together.

### Download metadata or covers

Choose **Download metadata…** to look up a book in [Open Library](https://openlibrary.org/). **ISBN** is always visible and starts with a valid stored ISBN when available. Leave **ISBN** blank to search by title and author. If it is filled, choose **Clear ISBN**. Passalibre loads the description for the selected match when Open Library provides one. ISBN matches can also supply edition details such as publisher, publication date, page count, language, and ISBNs. Review the fields and choose **Apply selected changes**. Selecting a downloaded description can replace existing **Comments**. Search sends the entered ISBN or title and author. The detail lookup sends only Open Library record IDs.

Choose **Download cover…** in **Book details** or under **More book actions → Cover options** in the details pane. Passalibre checks Open Library using a stored ISBN when available, or the title and author. Install Google Books or enable and sign in to Hardcover under **Plugins** to add results to the same picker. If several covers are available, choose one and select **Use selected cover**. Provider errors appear alongside any results.

## Install optional plugins

Open **Plugins** beside **Settings** in the library toolbar. The dialog lists the official themes and integrations from Booklane Labs. Choose **Install** for the plugin you want. You can also download a `.passalibre-plugin.json` file from the [plugin catalog](https://erezak.github.io/passalibre/#plugins) and choose **Install official plugin from file…**. When building from source, use the matching files generated under `release/plugins/` by `corepack pnpm build`.

Choose **Disable** to hide a plugin’s theme or actions. Choose **Enable** to resume using it, or **Remove** to uninstall it. If upgrading from Preview 5, use **Update** on Lamp-lit Library in builds that offer it. Update preserves whether the plugin was enabled. In the published Preview 6 build, use **Install** to get the corrected theme, then choose **Disable** if you want to keep it disabled. Your other official plugins carry over. If upgrading from an earlier preview, install the plugins you use from the dialog. See the [extension documentation](EXTENSIONS.md) for the plugin and theme formats.

### Install a theme

In **Plugins**, install **Copper & Paper** for a light palette with a copper accent, or **Lamp-lit Library** for a textured dark palette and the **Focus library search** sidebar command. Select the installed theme under **Appearance**.

### Remove manually installed theme copies

If you previously installed either theme by copying its files, Passalibre loads that copy as a community extension. Enabling the matching official plugin while the manual copy is present produces a duplicate extension ID error. To use the official version, remove the manual copy yourself.

1. Close Passalibre and open `library/extensions/` under your [application data directory](#back-up-or-move-your-library).
2. For **Copper & Paper**, delete `copper-theme.json`. For **Lamp-lit Library**, delete `lamp-lit-library.json` and the `examples.lamp-lit` folder.
3. Reopen Passalibre. In **Plugins**, install or enable the official theme, then choose it under **Appearance**.

### Connect Hardcover

Open **Plugins → Hardcover settings…**. Choose **Sign in with Hardcover** and approve catalog access in your default browser. Passalibre encrypts the credentials using your OS credential store and keeps you signed in after restarting. It renews access when needed. **Disconnect** removes the saved credentials from this device. To revoke the app's authorization, use [Authorized Apps](https://hardcover.app/account/api/authorized-apps) in Hardcover.

If the browser immediately returns to Passalibre, an existing authorization may have skipped the consent screen. In source builds with Hardcover v13, check the sign-in message for a token exchange error. For HTTP 429, wait before retrying. For a timeout or connection failure, check Passalibre’s proxy settings. Start a fresh sign-in for a rejected code. Never share the callback address, code or tokens.

Linux requires an available desktop keyring. On macOS, rebuilding an unsigned development app may prompt for Keychain access again. Passalibre uses its selected proxy for OAuth token requests and metadata lookups. The default browser uses its own network settings during authorization.

In a book's **Download metadata…** dialog, select **Hardcover** under **Metadata source**. Search by ISBN or clear ISBN to search by title and author. Review the suggested changes and apply the fields you want, including the Hardcover identifier if offered. Formatted descriptions display in the review and Book Details. For an older saved description that still shows tags, edit the book and set **Comments format** to **HTML**. The search sends only the search terms and the authentication header. Cover downloads use their existing providers. Metadata lookup does not change reading activity.

In current source builds, open **Plugins → Hardcover settings… → Authorize reading status sync** to grant account access. In the book inspector or Book Details, choose **Review Hardcover status…**. Passalibre matches the book by ISBN and shows both statuses. Choose **Send to Hardcover** or **Copy to Passalibre**. Each transfer requires a review. Local changes alone do not send a status to Hardcover.

### Enable community reading plugins

In current source builds, open **Plugins → Turn on community plugins**, then **Install community plugin from file…**. Choose **Enable…** beside the installed adapter and review the data and destination before granting access. Turning off the global switch pauses all community code while keeping installed packages. See [Community reading plugins](COMMUNITY-READING-PLUGINS.md) for the package format and supported events.

### Configure a network proxy

Open **Settings** and use **Proxy mode** under **Network proxy** to choose **Use system proxy**, **Connect directly**, or **Use a custom proxy**. For a custom proxy, enter an HTTP, HTTPS, or SOCKS5 address without credentials. For example, `http://127.0.0.1:9051` points to port 9051 on the computer running Passalibre.

Choose **Save changes** to apply the setting to Passalibre's Electron networking, including provider searches and image downloads. System readers manage their own connections. **Test connection** uses the saved setting and sends a fixed sample request to Open Library without book or library information.

## Merge duplicate entries

Choose **Select books**, select two entries, and choose **Merge books…**. Pick the entry to keep and review which copy goes to Trash. The kept entry keeps any file it already has, and Passalibre copies available formats that are missing. The duplicate and its original files stay recoverable in Trash. Restoring it brings back the original entry while leaving the keeper’s additions in place.

## Trash and restore

To move whole books to Trash, choose **Select books**, pick the entries, and choose **Move to Trash**. To bring them back, open **Trash** in the sidebar, select the books, and choose **Restore selected**. Trash retains the complete records and their managed files, so the books still take up disk space. Importing an EPUB whose only copy is in Trash creates a new active entry. If you restore the earlier entry, both remain in the library.

To remove just the files and keep the catalog entry, open **Manage files** and choose **Move EPUB to Trash**, **Move PDF to Trash**, or **Move all formats to Trash** when both formats are active. Use **Restore EPUB** or **Restore PDF** in the same menu to bring back an individual file. Restore a trashed format before replacing it.

## Export files

To export one file, open **Manage files** and choose **Save EPUB copy…** or **Save PDF copy…**. Pick a new filename outside the library. Passalibre copies the current file byte for byte and protects any existing file at the destination.

To embed catalog changes in an ebook, open **Book details → Manage files → Export updated EPUB…**. Choose a new destination outside the library. Passalibre writes the current catalog metadata and cover into a separate EPUB, preserving the publication's chapters, navigation, and styling. If the catalog has no cover, the embedded cover stays in the export. Some publisher-designed cover pages can still show their original artwork when the cover image format changes.

For several books, choose **Select books**, pick the entries, and open **Export selected…**. Set **Formats** to **All active formats**, **EPUB only**, **PDF only**, or **Preferred format (EPUB first)**, which falls back to PDF if EPUB is unavailable. Set **Layout** to **One folder per book** or **Single folder**. Select **Include OPF metadata** or **Include catalog cover** to export those as separate files. You can include metadata for books without an EPUB or PDF. Choose **Choose export folder…** to start. If a file is missing or a destination name is taken, export continues with the remaining books. Open **View export failures** for details.

## Sync an Android folder

Install **Android Folder Sync** from **Plugins** in the library toolbar. Your Passalibre library is paired with one Android folder for each sync.

1. Install [Android SDK Platform-Tools](https://developer.android.com/tools/releases/platform-tools). Enable **USB debugging** in Android's developer options, connect one unlocked phone or tablet by USB, and approve debugging for the computer.
2. Open **Plugins → Android Folder Sync…**. Choose `adb` (or `adb.exe` on Windows) inside Platform-Tools, then select **Refresh USB devices**.
3. Enter an existing folder in Android internal shared storage, such as `Books` or `Books/Reading`. Choose **Preview sync**. Passalibre checks the chosen Android folder and its subfolders, and compares them with your library.
4. Review **Copy to Android**, **Import into Passalibre**, and **Skip conflicts**, then choose **Apply sync**. Missing catalog EPUBs and PDFs go into the chosen Android folder. New device EPUBs and PDFs become library entries, with EPUB metadata read from the file and PDF titles taken from the filename.

Sync preserves the original bytes. Files with matching format and contents are skipped even if their filenames differ, and a different file at the intended Android destination is a conflict. Sync skips incoming copies that match a book or format in Trash. It never propagates deletes. Removing a catalog book's copy from Android can cause it to be sent again. The Android folder can contain up to 1,000 supported files. Symbolic links and nonportable names are skipped.

If a transfer fails, inspect the reported path and preview again. An interrupted Android write may leave an incomplete file or a hidden `.passalibre-sync-*` temporary folder. Check and remove an incomplete copy before retrying. You can disconnect the device and turn off USB debugging after finishing.

### Send catalog books to Android

Choose **Select books** in the library, select one or more books, then choose **Send to Android…**. Use the same USB setup and enter an existing Android shared-storage folder. Choose **Preview transfer**, review the copies and conflicts, and choose **Copy files**. All active EPUB and PDF files from the selection are eligible. The preview lists entries with no available files.

Files are copied directly into the chosen Android folder using the catalog title and record number in the filename. If the title changes, a later send can create a separate copy with the new name. Identical files are skipped and a differing file at the destination is a conflict. Both transfer modes preserve the original file bytes.

## Sync your library with Booklane

Install **Booklane** from **Plugins** in the library toolbar. Choose **Sync with Booklane…** in the Passalibre toolbar. Pick the current book, the books checked with **Select books**, or **Entire library**. The entire-library preview also discovers EPUBs that exist only in Booklane. Uncheck copies you want to skip, and choose the direction for any reading positions to apply. The two apps keep their existing EPUBs when both have a copy.

With Preview 4 and the matching Booklane plugin installed, open **Settings → Passalibre sync → Wi-Fi → Allow desktop sync** on the phone. Select the discovered phone in Passalibre or enter the address and port displayed by Booklane. Select **Pair with phone**, then enter the desktop’s six-digit code on the phone. Back in Passalibre, choose **I confirmed on my phone**, **Preview sync**, then **Apply sync**. Wi-Fi works with developer options off. See the [Wi-Fi setup guide](BOOKLANE-SYNC.md#wifi-session).

For USB, select **Advanced → USB via ADB**, connect a USB data cable, allow USB debugging, and select the Android SDK Platform-Tools `adb` executable in Passalibre. Enter Booklane's USB pairing code. See the [sync contract](BOOKLANE-SYNC.md) for formats, safeguards and limits.

After you choose **Apply sync**, the setup dialog closes and the approved transfer runs in the background. The status bar shows a short progress summary. Click **Booklane** to see the current book, transfer totals, and failures. **Pause** lets the current item finish before waiting for **Resume**. **Stop** lets the current item finish and skips the remaining items. Both keep completed changes. To sync the remaining items after stopping, start a new preview. Keep both apps open and connected during the session. These controls require Passalibre 0.1.5 and its matching Booklane plugin.

## Exchange Booklane reading progress

The **Booklane** plugin supports file-based reading progress exchange. After installing the plugin, open **Plugins → Booklane…**. Booklane for Android needs a build that supports the [progress file format](BOOKLANE-PROGRESS.md). The plugin matches by ISBN first, then title, authors and edition, then exact EPUB bytes.

- Choose **Export reading progress…** to save the current sections for the active EPUBs you have read in Passalibre.
- Choose **Open progress file…** to review incoming sections. New positions are selected by default. Select a different existing section explicitly before choosing **Apply selected positions**. Matching sections keep their existing scroll positions.

An applied position opens at the start of its section. If EPUB files differ, the plugin applies the position only when exactly one readable section has matching content bytes. The progress file travels separately from the books and can be shared by your preferred file-transfer method.

## Back up or move your library

The `library` folder and `application.log` live in Passalibre’s application data directory. For a default installation, look for `Passalibre` (or `passalibre` in source builds) under the directory for your system.

| System | Application data parent directory |
| --- | --- |
| Windows | `%APPDATA%` |
| macOS | `~/Library/Application Support/` |
| Linux | `${XDG_CONFIG_HOME:-~/.config}` |

The library contains `catalog.sqlite` and `books/`, plus `extensions/` if you have manually installed community extensions.

In current source builds, choose **Settings → Library backup**. Choose **Back up library…** and select a destination. The app creates a new folder containing the catalog, managed books, community extensions, and portable workspace state. Keep the whole folder together.

Choose **Restore to a new location…**, select the backup folder, and select a destination for the restored profile. The app verifies the backup before reporting success. **Restart into restored library** opens that profile. To reopen it on later launches, start Passalibre with `--user-data-dir="<restored profile folder>"`. An ordinary launch opens the default profile.

The backup includes saved views, workspace tabs, reading positions, and reader appearance. It excludes credentials, network configuration, official plugin installs, and unindexed older format revisions. Preview 6 uses the manual procedure below.

Quit Passalibre before copying the entire `library` folder. To move it to another Passalibre profile, locate that profile's library folder the same way, quit the app, and rename the destination's existing `library` folder to keep a backup. Place the copied folder there under the name `library` and reopen Passalibre to verify your books. Paths to books are relative to the library folder. Treat `books/` as managed storage and keep personal files outside it.

New libraries store EPUBs at `books/<first listed author>/<title> [<book ID>]/book.epub`. Each book has its own directory. Books without an author use `Unknown Author`. The stored path is set from the author and title at import and stays stable when you edit the displayed metadata.

Workspace tabs, saved views, reading positions, and network settings live in the application profile outside the `library` folder. A library-folder copy preserves the catalog, managed books, and extensions.

### Recreate an older library with a flat file layout

Follow these steps if Passalibre reports that the library uses an unsupported older storage layout.

1. In the old build, choose **Open extensions folder** and go up twice to the application data directory.
2. Quit Passalibre and rename `library` to keep it as a backup.
3. Launch the new build and reimport the original source EPUBs. If needed, use the backup's `books/` directory as the import source.
4. Verify the new library and keep the backup until you have confirmed the new catalog and files. Reimporting builds a fresh catalog from the files, so catalog-only edits remain in the backup.

## Install an example extension

Create `library/extensions/` under the application data directory and copy in a manifest such as [Clear library search](../examples/plugins/clear-search.json). Restart Passalibre to see the command in the sidebar. To deactivate the extension, remove its manifest from the extensions folder and restart. See [Extension manifests](EXTENSIONS.md).

## Copy books from OneDrive

In source builds, choose **Plugins → OneDrive** to copy books from an online OneDrive folder into your local library. See the [OneDrive plugin guide](ONEDRIVE.md) for setup, file handling, and recovery after a failed copy.


### Hardcover background sync

In current source builds, enable Hardcover and authorize reading access to start syncing automatically. The status-bar button opens sync progress, including the page being fetched, the number of books loaded so far, and the title of the book being checked or imported. It also opens match choices, recent failures, and a retry action. Hardcover searches by ISBN first, then by title and author. When several matches remain, it prefers the sole entry already on your Hardcover shelves. Choose among any remaining candidates in the status-bar review. Only a completed search with no match marks a book **Not found**.

Matched local books are added to Hardcover using their local status, or **Want to Read** when blank. Every Hardcover-only book appears as a fileless Passalibre entry. A status change on one side syncs to the other. On first sync and when both sides change, Hardcover wins. Unsupported Hardcover statuses remain intact and appear blank locally. Clearing a local status preserves the Hardcover status.

A removal stays in the app where you made it. A book removed from Hardcover stays in Passalibre, and a book in Passalibre Trash stays in Hardcover.

Automatic Hardcover sync runs at most once every 24 hours. Use **Sync now and retry matches** to run sooner. During a rate limit, the status panel shows when a manual retry is available. A shelf scan resumes from its last successful page while Passalibre stays open.

Hardcover shelf errors identify the failed stage. An entry with no usable title is reported individually so other books can still sync.
