# Passalibre threat model

Passalibre manages book files and catalog metadata on the user's machine. Import, editing, library browsing and EPUB reading work offline. An explicit metadata or cover search sends the applicable ISBN or title and author to its named providers.

## Assets and trust boundaries

- The user owns the original EPUBs, managed copies, local SQLite catalog, workspace preferences, and application logs. Files selected for import and locally installed extension manifests are untrusted.
- The Electron renderer displays catalog data. The main process owns native dialogs, window permissions, and external reader handoff. The library worker owns catalog and managed-file operations.
- The renderer sandbox separates the renderer from Node.js. The library worker runs with application process permissions. Its worker boundary keeps parsing off the main thread.
- Local filesystem access follows operating-system account permissions. An installed EPUB reader is a separate application and processes the managed original when the user opens it.
- A build trusts Node.js, Corepack, the pinned pnpm version, the locked dependencies, the pinned Actions, and the underlying runner. Dependencies and build tools can affect distributed binaries.

## Threats and current controls

| Surface | Threat | Current control |
| --- | --- | --- |
| EPUB archive and metadata | Path traversal, decompression pressure, malformed XML, or executable book content | Reads selected entries with strict archive path handling and exact entry lookup. The import service caps book files at 512 MiB. The parser limits archives to 10,000 entries, XML entries to 2 MiB each, and covers to 8 MiB. It rejects XML DTD and entity declarations and does not extract chapter content. External resources are never fetched during import. |
| EPUB reading | Untrusted chapter markup and publisher resources | The library worker resolves spine entries inside the archive and reads bounded local XHTML. The workspace renders extracted text as text nodes and loads no publisher resources. |
| Cover rendering | Active image content or resource consumption | Accepts recognized raster formats up to 8 MiB, 4,096 pixels on either axis and 12 million pixels overall. The local cover protocol uses versioned book IDs and an explicit image MIME type. Cover replacement uses a native picker, and the renderer cannot supply a filesystem path. |
| Metadata comments | Active markup or remote resource loading | Comments are bounded to 20,000 characters. The renderer parses HTML in an inert template and recreates only supported formatting elements and text without attributes. |
| Online metadata lookup | Query disclosure, unexpected destinations or untrusted provider content | The desktop process validates the query and requests fixed Open Library HTTPS endpoints without cookies or redirects. Selected-match requests use validated record IDs and share the search rate limit. A connection test uses a fixed sample request. Responses are bounded, matched to requested record IDs where applicable, and mapped to supported fields. Descriptions are stored and rendered as plain text. The catalog changes when the user applies selected suggestions. Queries are not written to application logs. |
| Online cover lookup | Untrusted providers or overwriting a changed cover | Requests use constructed HTTPS URLs. Open Library redirects are bounded and checked against recognized Internet Archive cover-storage locations. Images are validated and capped at 4 MiB each before preview. Applying a cover requires a short-lived preview token and the original cover revision, and revalidates the saved bytes. |
| App network proxy | Requests leaving on the wrong route | The saved proxy is applied to owned Electron sessions and Electron runtime networking. Sessions close pooled connections when the route changes. Session HTTP and WebSocket requests are blocked if settings failed to load or apply. System applications opened from Passalibre manage their own networking. |
| Renderer and IPC | A renderer attempts to navigate outside the app or invoke privileged actions | Context isolation, sandboxing, and disabled Node integration. A restrictive content security policy limits resources. Navigation, new windows, webviews, and permission requests are denied. The main process allows a small set of preload operations, checks the sender window and top-level app URL, and validates search values and identifiers. |
| Managed file storage | Accidental overwrite, corrupt state, or an arbitrary path passed to the reader | Imports stage a fresh copy under a generated ID and rename into managed storage. Startup reconciles pending files and unreferenced managed copies. The app opens a managed path resolved from the catalog after checking its ID and file type. |
| Save a book copy | Overwrite or write into the managed library | The main process gets the destination from the native dialog, checks canonical directory paths against the library, and publishes with exclusive creation. The renderer sends a book ID and format. |
| Community extensions | Executable content or invalid declarations | The current host accepts JSON manifests up to 16 KiB with a known API version, checks identifiers, and supports allowlisted palette colors, predefined commands, and a limited decorative stylesheet grammar. Theme files are bounded regular files and declared raster images are served with their validated MIME type from a dedicated offline protocol. The stylesheet compiler rejects global selectors, layout properties, network references, and at-rules. Invalid or conflicting contributions reject the entire manifest. Other valid manifests still load. The EPUB format handler is bundled application code. |
| Workspace preferences and logs | Local exposure of reading history or state manipulation | Search terms and workspace state are stored in the application profile. Stored tab records are validated on load. Logs are local and can contain error messages. |
| Build and dependency chain | Vulnerable or substituted build dependencies, unsafe archive extraction, or unexpected install scripts | CI uses frozen installs with a digest-pinned pnpm, registry integrity checks, release-age and publisher-trust checks, blocked exotic transitive sources, and an explicit build-script allowlist. CI tokens have read-only contents scope and checkout credentials are not persisted. Actions use verified upstream commit pins. Dependabot and the registry advisory audit provide recurring checks. See the [dependency policy](DEPENDENCY-POLICY.md). |

## Security limits

- Catalog data, books, renderer preferences, and logs rely on host filesystem permissions. Users with equivalent filesystem access or control of the operating system can read or modify them.
- Existing parser limits bound several inputs. There is no per-import CPU or elapsed-time quota, and parsing or image-decoder flaws could still affect app availability or security.
- EPUB files are copied byte for byte. Validation covers the import path and does not establish that a managed EPUB is safe for every external reader.
- Community extensions are declarative. Executable extensions require their own enforceable isolation and capability model before they can be supported.
- Advisory scanning covers known registry findings in the npm graph. Electron's embedded components, operating-system inputs, and non-registry tooling need separate upstream tracking. Package evidence records unsigned candidate hashes and runtime versions. Artifact signing and independent provenance verification require a release workflow.

See the [security policy](../SECURITY.md) for reporting.
