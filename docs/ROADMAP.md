# Passalibre roadmap

Passalibre is an independent, local-first personal ebook library: a beautiful place to browse a collection by cover, with powerful tools to organize its catalog and manage its files. The long-term direction is to give readers ownership of their books and metadata, dependable local operation without mandatory accounts, privacy, portability, and a capable cross-platform desktop experience. The project is open source under Apache 2.0 and aims to grow through first-party work and carefully bounded community contributions.

This roadmap describes direction, not a delivery schedule. The “Next” priorities are proposals for discussion, not approved milestones or promises. Current behavior and practical limitations are documented in [Limitations](LIMITATIONS.md) and the [user guide](USER-GUIDE.md).

## Now — v0.1 public preview

The current public preview provides a working local collection and desktop workspace:

- **Import and organize:** Import EPUB 2/3 books individually or from folders, optionally including subfolders. Passalibre preserves the source and stores a managed copy, recognizes exact duplicate bytes, offers duplicate review for matching titles and authors, and groups files in per-book folders.
- **Browse a collection:** Use a cover grid or compact list, search catalog text, discover and filter by author, series, or tag, and sort by title or date added. Open named saved views or independent workspace tabs with saved searches, selections, layouts, and scroll positions.
- **Curate catalog details:** Edit book information and covers, look up metadata and cover candidates online, and choose which metadata suggestions to apply. Bulk editing currently supports publisher, series, and tags.
- **Read and manage files:** Read EPUB text offline with section navigation, saved reading position, and a view of publisher-declared accessibility information, or open managed EPUB/PDF files in the system's chosen application. Attach or replace EPUB and PDF files, create a text-only PDF from an EPUB, export files and catalog sidecars, and restore books or formats from Trash.
- **Customize the workspace:** Switch between Catalog sidebar and Cover-first, with a separate Covers or List view per tab. Use bundled themes, install a Booklane Labs theme through **Plugins**, or install declarative community theme and command manifests. The host supports constrained palettes, stylesheets, local raster images, and a small set of predefined library commands; it does not execute community code.
- **Copy books to and from Android:** The included Android Folder Sync plugin previews and copies missing EPUB/PDF files between the library and a chosen Android folder over USB. See [setup and limits](USER-GUIDE.md#sync-an-android-folder).
- **Sync with Booklane over USB:** The [Booklane plugin](BOOKLANE-SYNC.md) is implemented on the desktop side in source builds. A compatible Android build and physical-device testing are needed for the full workflow.
- **Build and verify:** The project provides source and local packaging workflows for macOS, Windows, and Linux, plus CI smoke and package checks. The first [installable preview](PREVIEW-INSTALL.md) covers macOS on Apple silicon and x64 Windows and Linux. Updates are manual.

These are complete workflows within stated boundaries, not claims of broad format support or a finished commercial product. See [Limitations](LIMITATIONS.md) for what those boundaries mean in practice.

## Next — toward a minimum marketable product

The following progression is a proposed way to make the app more useful to a broader range of readers. Priorities may change as users provide feedback and maintainers assess scope; there are no committed release dates or fixed milestone boundaries.

1. **Find and navigate a growing collection.** Build on exact filters and named saved views with easier discovery of catalog values and useful grouping. This work should precede adding more organization controls. Keep the interface responsive for large collections.
2. **Make catalog organization more adaptable.** Extend bulk operations and evaluate custom metadata and richer organization after the core search/navigation model is clear. These changes depend on stable catalog and migration design; introduce them incrementally so existing libraries and metadata remain safe.
3. **Improve reading for more books.** Explore richer EPUB presentation while retaining the safe, offline treatment of untrusted book content. This is a substantial renderer and content-security effort; first define what readers need and test accessibility, resource limits, and platform behavior.
4. **Build confidence in library care and portability.** Improve backup and recovery guidance, migration, and interoperability around user-owned books and catalog data. Prioritize safe recovery and clear data-preservation behavior before broadening format support or adding automation.
5. **Polish the complete desktop experience.** Continue accessibility and native interaction work, validate supported platforms and package installation, and make distribution and update expectations clear. This work supports every other capability and must be measured on real target platforms rather than inferred from a successful build alone.

This ordering favors frequent user value, existing architecture, and data safety. Broader formats, editing, service integration, and extension growth have dependencies on those foundations and should not be treated as automatic next steps.

### Reader, import, and conversion priorities

| Priority | Feature | Scope |
| --- | --- | --- |
| High | EPUB accessibility information | Shipped in the source build. Show declared access modes, accessibility features, hazards, summary, and conformance in the offline reader. |
| High | Resolve duplicates during import | Shipped in the source build. Review matching EPUBs during file and folder import. Attach or replace an EPUB on an existing entry, keep a separate record, or skip the file. |
| High | Navigate by percentage | Shipped in the source build. Jump to an approximate percentage of readable text, weighted by section length. |
| Medium | Reading preferences and bookmarks | Add reusable reading profiles with last-profile restoration. Support sorting bookmarks by reading position and date. |
| Medium | Read-aloud sleep timer | Add a timer when local text-to-speech is available. |
| Medium | Wide tables and page-turn effects | Make tables readable in a separate full-width view once structured EPUB rendering is available. Offer subtle, optional effects after paged mode, with reduced-motion support. |
| Medium | Searchable and scanned PDF conversion | Preserve embedded OCR text from searchable PDFs. Offer an explicit page-image output path for scans without useful text. |
| Later | DOCX export and EPUB cleanup | Preserve native footnotes and endnotes when DOCX output is supported. Add EPUB cleanup as a reversible operation with a reviewable report. |
| Later | Device and confirmation preferences | Remember device-list sorting and surface transfer progress. Allow individual confirmation prompts to be restored if suppression is introduced. |

### Contribution opportunities

Contributions are welcome when they align with local-first operation, user ownership, privacy, accessibility, and careful handling of books and library data. Suitable areas include:

- **Documentation and usability:** Clarify workflows, accessibility labels and keyboard behavior, error messages, or backup and migration guidance.
- **Bounded engineering:** Add focused tests, improve a documented UI interaction, or address a small issue with a reproducible case and no catalog-format change.
- **Coordinated engineering:** Search/index design, metadata schema or migration work, richer reading, new formats, and extension-contract changes need maintainer discussion before implementation.
- **Large initiatives:** Distribution and update infrastructure, device connectivity, server workflows, and broad extension capabilities require explicit product and architecture decisions.

Check the [contribution guide](../CONTRIBUTING.md) and [governance](../GOVERNANCE.md). An issue can help coordinate larger changes, but small fixes do not need a prior issue. Maintainers review proposals on their merits; a roadmap item or suggestion is not a promise of acceptance.

## Later — broader platform capabilities

If user needs, maintenance capacity, and architecture support them, future exploration could include:

- Broader ebook formats, advanced editing, and more conversion workflows.
- Broader device connectivity, including lower-friction Android connections, and additional external-service integrations.
- Library automation and richer first-party capabilities.
- Server or remote-access workflows.
- Declarative community layout themes that could arrange app-provided panels and actions. A future contract would preserve keyboard access, readable controls, and a built-in fallback. Existing themes would continue to work with either workspace layout.
- More capable extension APIs and, only after a separate enforceable trust and maintenance design, an ecosystem for community plugins.

These are opportunities, not approved implementation commitments. Executable community plugins, a marketplace, and background Booklane library sync are future possibilities.

## Historical implementation record

The [implementation history](PROGRESS.md) records work as it happened. Its earlier “remaining” statements are historical, not current product status; this roadmap and [Limitations](LIMITATIONS.md) describe the present direction and boundaries.
