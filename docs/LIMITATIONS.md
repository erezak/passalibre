# Current capabilities and limitations

Passalibre is an early public preview (v0.1) of the desktop app. This page describes current, verified behavior and its practical implications; it is not a list of defects. Product direction is in the [roadmap](ROADMAP.md), and everyday workflows are in the [user guide](USER-GUIDE.md).

## Availability and platforms

- **Preview distributions.** Desktop CI builds and smoke-tests Apple silicon macOS, x64 Windows, and x64 Linux packages. The macOS preview lacks Developer ID signing and notarization, and the Windows installer is unsigned. Operating-system or organization policies may block installation. Updates are manual. See the [preview installation guide](PREVIEW-INSTALL.md).
- **Platform coverage is not complete acceptance.** Automated checks do not replace accessibility, screen-reader, installation, and user-experience testing on every target device and configuration. These remain areas for follow-up.

## Books, formats, and reading

- **Import is EPUB-only.** Passalibre imports EPUB 2 and EPUB 3, including folder imports. Records can also be created without a file and accept one EPUB and one PDF attachment. Other formats are not currently imported or managed as book files.
- **DRM-protected books are not supported.** Imports are intended for DRM-free EPUBs. Passalibre does not remove or bypass DRM.
- **The built-in reader supports reflowable EPUBs.** The current source build displays semantic formatting, bounded local raster images, tables, and internal links. It applies supported presentation hints and uses app typography. Use the managed original in a compatible system reader for fixed-layout books or complete publisher presentation. The packaged preview uses the text reader.
- **Conversion is limited.** EPUB-to-PDF creates an A4 text-only document; images and publisher styling are omitted. Existing PDF files can be attached and opened, but Passalibre does not convert arbitrary formats.

## Finding and organizing books

- **Search and sorting are focused.** Search matches text across supported catalog fields. Sorting is by title or date added, ascending or descending. Exact author, series, and tag filters combine with the text query. The filter dialog can search existing values or accept exact entries. Saved views belong to the local application profile. A category browser, configurable list columns, and custom metadata fields remain outside the current scope.
- **Bulk edits cover a subset.** Bulk operations set or clear publisher and series, and add or remove tags. Other metadata fields are edited per book.
- **One local library is active.** The app uses a single catalog under its application profile; it does not provide an in-app library switcher or multi-library manager. Workspace tabs are separate views of that same catalog, not separate libraries.

## Storage, recovery, and portability

- **Books use managed copies.** Import leaves the selected source in place and stores a managed copy. Work with the managed file through Passalibre rather than changing files inside the library folder directly. Attaching or replacing formats requires a filesystem that supports hard links.
- **Trash and retained revisions use disk space.** Moving a book or format to Trash hides it from active views but keeps its catalog record and files so it can be restored. Replaced file revisions are also retained in the managed folder. There is no permanent deletion or revision cleanup workflow in the current UI.
- **Preview 6 backups are manual.** Current source builds offer backup and verified restore to a new profile. For the published preview, quit Passalibre before copying the complete `library` folder. Workspace tabs, reading positions, and network settings are stored in the separate application profile; a library-folder copy alone does not include them. Keep a backup until the copy has been reopened and checked.
- **Older flat libraries need a careful migration path.** The current build does not automatically migrate the older flat storage layout. Follow the [user-guide procedure](USER-GUIDE.md#recreate-an-older-library-with-a-flat-file-layout), retain the old folder as backup, and reimport original books. Catalog-only edits may need to be recreated from that backup.
- **Book files travel more readily than all application state.** Catalog paths and extensions are inside the library directory, while workspace tabs, reading positions, and network settings are in the separate application profile. A library-folder copy preserves extensions, but not that profile state. Copy the library only while the app is closed and separately preserve any profile data you need.

## Online services and extensions

- **Online metadata and covers need network access.** Browsing, editing, and the built-in reader work offline. Optional lookup sends the relevant ISBN or title and author to the selected external providers; results depend on provider availability and coverage. Google Books may require credentials in some environments. External reader applications manage their own networking.
- **Community extensions are declarative and constrained.** Manifests can add themes and a small set of predefined library commands, with limited stylesheets and local raster assets. Passalibre does not run executable community plugins and has no extension marketplace.

## Interoperability and future work

Updated EPUB export supports single-rendition, unsigned, DRM-free EPUB 2 and EPUB 3 files. EPUB 2 replacement covers must be PNG, JPEG, or GIF. The archive must fit within 512 MiB and the total uncompressed contents within 1 GiB. Individual resources are limited to 128 MiB. If no catalog cover is present, export keeps the embedded cover. Custom cover layouts can retain the original artwork after an image format change.

**Device transfers.** Android Folder Sync requires one USB device, USB debugging and separately installed Android SDK Platform-Tools. It copies missing EPUB/PDF files between the managed library and a folder in Android internal shared storage, recursing through subfolders. Selected catalog books can also be sent directly from the library. Transfers preserve file bytes and skip conflicts. Sync does not propagate deletions or reading progress. The separate Booklane desktop plugin exchanges section-level EPUB bookmarks through a [progress file](BOOKLANE-PROGRESS.md) with a compatible Android build. Different EPUB files need a matching edition and a uniquely matching chapter entry. Automatic pairing, library transfer, and precise cross-reader locations remain future work.

There is no general import from other library databases, no server or remote-access mode, and no broad editing or conversion suite. Export can write active EPUB/PDF files and optional OPF metadata and cover sidecars; exported OPF files cannot currently be imported back into the catalog. These are current scope limits, not confirmed defects. The [roadmap](ROADMAP.md) describes areas for further discussion without promising delivery.

## Accessibility and feedback

The app supports keyboard navigation in several workflows, but a full screen-reader and accessibility acceptance pass across platforms and varied display conditions is not complete. Feedback on specific assistive-technology or interaction barriers is useful; no particular fix or timeline is guaranteed.

For problems, use the repository's issue forms and include only sanitized, redistributable information. Keep private books, library databases, credentials, and unreviewed logs out of public reports.
