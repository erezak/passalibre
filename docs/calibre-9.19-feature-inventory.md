# Calibre 9.19.0 — Dependency-prioritized feature inventory

**Reference date:** 2026-12-01  
**Latest stable release verified:** 9.19.0, 2026-11-21 ([release notes](https://calibre-ebook.com/whats-new))  
**Purpose:** competitive feature reference and requirements discovery for Passalibre / Booklane Labs.

## Classification and scope

Priority is the order requested, not an assertion that every standalone feature is more valuable than every device integration. Each capability is placed according to its minimum meaningful dependency. Alternative implementations of one capability (such as hosted vs. local AI) are deliberately split. Built-in components internally implemented as plugins are still native. Supported formats, devices and online providers are conditional; an entry does not imply support for every combination.

| Priority | Category | Groups | Enumerated capability entries |
| --- | --- | ---: | ---: |
| 1 | Native standalone | 48 | 1027 |
| 2 | Native requiring specific devices | 5 | 54 |
| 3 | Native requiring external services | 8 | 129 |
| 4 | Native with other dependencies | 9 | 135 |
| 5 | Plugins | 5 | 52 |
| | **Total** | **75** | **1397** |

Counts are inventory rows, not independent product features or engineering estimates. Some related capabilities overlap intentionally. The CLI and format reference tables are supplemental and not included in these totals.

**Evidence standard:** Based on the 9.19 online manual, current release history and the official third-party plugin index. This is a detailed documentation-based inventory, not a runtime or source-code certification. The third-party catalog is a verified selection, not an exhaustive listing of every plugin. Individual preference values, template functions, recipes, device models, and provider-specific options are not enumerated exhaustively. IDs are stable within this file and supersede the draft chat inventory.

## Contents

- [1. Native standalone](#priority-1)
- [2. Native requiring specific devices](#priority-2)
- [3. Native requiring external services](#priority-3)
- [4. Native with other dependencies](#priority-4)
- [5. Plugins](#priority-5)
- [Boundaries and non-native capabilities](#boundaries)
- [Sources and audit notes](#sources)

<a id="priority-1"></a>
## 1. Native standalone

Included in Calibre and usable on a normal supported computer with local files, without a separate reader device, online service, extra application, or separately downloaded model. Ordinary operating-system and bundled runtime requirements are implicit.

### LIB — Physical library administration

A physical library owns its managed copies. Separate physical libraries are not searched simultaneously by the standard library search.

| ID | Capability |
| --- | --- |
| LIB-01 | Create a new managed library |
| LIB-02 | Open an existing library |
| LIB-03 | Maintain multiple independent libraries |
| LIB-04 | Switch libraries |
| LIB-05 | Quickly switch to recently used libraries |
| LIB-06 | Rename libraries |
| LIB-07 | Move library to a new location |
| LIB-08 | Remove a library from the known-library list without deleting its files |
| LIB-09 | Copy books between libraries |
| LIB-10 | Move books between libraries |
| LIB-11 | Maintain independent custom fields and preferences per library |
| LIB-12 | Organize book files into managed author/title directories |
| LIB-13 | Store metadata in a local database |
| LIB-14 | Automatically back up record metadata as OPF |
| LIB-15 | Restore a damaged library database |
| LIB-16 | Check library consistency |
| LIB-17 | Export Calibre data for migration |
| LIB-18 | Import Calibre data from a migration export |
| LIB-19 | Verify migration data without restoring it (9.18) |
| LIB-20 | Select a random book |
| LIB-21 | Clone a library structure without copying books via CLI |

References: [source 1](https://manual.calibre-ebook.com/gui.html) · [source 2](https://manual.calibre-ebook.com/generated/en/calibredb.html)

### IMP — Local book ingestion

| ID | Capability |
| --- | --- |
| IMP-01 | Import a single file |
| IMP-02 | Import multiple selected files |
| IMP-03 | Import books from a directory |
| IMP-04 | Recursively import directory trees |
| IMP-05 | Drag and drop files |
| IMP-06 | Import supported ZIP archives |
| IMP-07 | Import supported RAR archives |
| IMP-08 | Import supported 7z archives |
| IMP-09 | Auto-add from a monitored folder |
| IMP-10 | Detect in-progress file downloads before auto-add |
| IMP-11 | Treat files as distinct book records |
| IMP-12 | Treat files in a folder as alternative formats of the same book |
| IMP-13 | Read embedded metadata |
| IMP-14 | Extract embedded cover |
| IMP-15 | Infer metadata from filenames |
| IMP-16 | Configure filename parsing regex |
| IMP-17 | Assign default tags to imports |
| IMP-18 | Detect matching titles/authors during import |
| IMP-19 | Configure automatic merging of imported formats |
| IMP-20 | Create empty book records |
| IMP-21 | Add a format to an existing book |
| IMP-22 | Replace a format in an existing book |
| IMP-23 | Add a book file to a selected record from clipboard |
| IMP-24 | Create an empty format file for supported workflows |
| IMP-25 | Attach arbitrary ancillary data files |
| IMP-26 | Import using command-line tools |

References: [source 1](https://manual.calibre-ebook.com/gui.html) · [source 2](https://manual.calibre-ebook.com/generated/en/calibredb.html)

### REC — Book records and stored files

| ID | Capability |
| --- | --- |
| REC-01 | Maintain records without book-format files |
| REC-02 | Associate multiple formats with a record |
| REC-03 | Open a selected format |
| REC-04 | Set preferred format opening order |
| REC-05 | Open a record's filesystem folder |
| REC-06 | Merge book records |
| REC-07 | Merge metadata |
| REC-08 | Merge formats |
| REC-09 | Merge while keeping source records where offered |
| REC-10 | Merge and remove source records |
| REC-11 | Duplicate book records |
| REC-12 | Delete individual records |
| REC-13 | Delete multiple records |
| REC-14 | Remove individual formats |
| REC-15 | Keep one format and remove the others |
| REC-16 | Remove all formats and retain metadata |
| REC-17 | Remove covers |
| REC-18 | Retain recently deleted books/formats in trash |
| REC-19 | Restore deleted books |
| REC-20 | Restore deleted formats |
| REC-21 | Manage associated data files |
| REC-22 | Preserve original format copies in applicable reconversions |
| REC-23 | Restore retained original formats |
| REC-24 | Write library metadata into supported book files |

References: [source 1](https://manual.calibre-ebook.com/gui.html) · [source 2](https://manual.calibre-ebook.com/generated/en/calibredb.html)

### MET — Standard metadata and derived values

Some properties are derived or system-managed, rather than editable fields. ISBN is an identifier type, not a separate mandatory book field.

| ID | Capability |
| --- | --- |
| MET-01 | Title |
| MET-02 | Title sort |
| MET-03 | Multiple authors |
| MET-04 | Author sort |
| MET-05 | Publisher |
| MET-06 | Series |
| MET-07 | Fractional or integer series index |
| MET-08 | Multiple tags |
| MET-09 | Publication date |
| MET-10 | Date added |
| MET-11 | Last modification timestamp |
| MET-12 | Rating |
| MET-13 | Multiple language codes |
| MET-14 | Comments/description |
| MET-15 | Rich text and HTML comments |
| MET-16 | ISBN identifier |
| MET-17 | Other typed identifiers |
| MET-18 | Multiple identifiers |
| MET-19 | Cover image |
| MET-20 | Available formats |
| MET-21 | File size |
| MET-22 | Database record ID |
| MET-23 | UUID |

References: [source 1](https://manual.calibre-ebook.com/metadata.html) · [source 2](https://manual.calibre-ebook.com/generated/en/calibredb.html)

### MED — Local metadata editing

| ID | Capability |
| --- | --- |
| MED-01 | Inline book-list editing |
| MED-02 | Individual metadata editor |
| MED-03 | Bulk metadata editor |
| MED-04 | Set common fields for selected books |
| MED-05 | Add tags in bulk |
| MED-06 | Remove tags in bulk |
| MED-07 | Clear fields |
| MED-08 | Calculate author sort |
| MED-09 | Calculate title sort |
| MED-10 | Swap author and title |
| MED-11 | Manage canonical author names |
| MED-12 | Manage author sort names |
| MED-13 | Manage publisher names |
| MED-14 | Manage series names |
| MED-15 | Manage tags globally |
| MED-16 | Rename category values across books |
| MED-17 | Merge category values |
| MED-18 | Assign sequential series indices |
| MED-19 | Configure series numbering behavior |
| MED-20 | Search and replace metadata |
| MED-21 | Regular-expression replacement |
| MED-22 | Template-based transformations |
| MED-23 | Copy metadata to clipboard |
| MED-24 | Paste metadata into other records |
| MED-25 | Read metadata from a chosen existing format |
| MED-26 | Embed metadata into book files |
| MED-27 | ISBN validation |
| MED-28 | Edit custom fields |
| MED-29 | Navigate between books in metadata editor |
| MED-30 | Autocomplete existing values |
| MED-31 | Word-prefix autocomplete |
| MED-32 | Manage author link values |
| MED-33 | Map/normalize tags using configured rules |

References: [source 1](https://manual.calibre-ebook.com/metadata.html) · [source 2](https://manual.calibre-ebook.com/gui.html)

### COV — Local cover management

| ID | Capability |
| --- | --- |
| COV-01 | Extract embedded cover from a book |
| COV-02 | Choose a cover from an available format |
| COV-03 | Load cover from local image |
| COV-04 | Drag and drop a cover |
| COV-05 | Paste cover from clipboard |
| COV-06 | Copy cover to clipboard |
| COV-07 | Delete cover |
| COV-08 | Generate a typographic cover from metadata |
| COV-09 | Configure generated cover designs and colors |
| COV-10 | Trim cover borders |
| COV-11 | Generate covers in bulk |
| COV-12 | Update covers embedded in supported files |

References: [source 1](https://manual.calibre-ebook.com/metadata.html) · [source 2](https://manual.calibre-ebook.com/gui.html)

### COL — Custom metadata schema

Custom columns can model reading status, ownership, acquisition source, personal scores, etc. A user-defined model is not a dedicated native workflow. Count Pages is a separately installed plugin; paper-edition page mappings in the reader are native.

| ID | Capability |
| --- | --- |
| COL-01 | Create custom columns |
| COL-02 | Single-value text |
| COL-03 | Multiple-value text |
| COL-04 | Text displayed as a category |
| COL-05 | Integer |
| COL-06 | Floating-point number |
| COL-07 | Date |
| COL-08 | Boolean with undefined state |
| COL-09 | Rating |
| COL-10 | Enumeration |
| COL-11 | Long text/comments |
| COL-12 | Custom series |
| COL-13 | Custom series index |
| COL-14 | Computed column |
| COL-15 | Template-based text column |
| COL-16 | Computed multi-value column |
| COL-17 | Configure field defaults where supported |
| COL-18 | Define lookup names |
| COL-19 | Change display labels |
| COL-20 | Configure number/date formatting |
| COL-21 | Set enumeration colors |
| COL-22 | Search custom fields |
| COL-23 | Sort custom fields |
| COL-24 | Edit fields in bulk |
| COL-25 | Use custom values in export templates |
| COL-26 | Use custom values in conditional formatting |
| COL-27 | Define virtual libraries using custom values |
| COL-28 | Display custom values in book details |
| COL-29 | Create hierarchical custom categories |
| COL-30 | Quickly add commonly used columns such as formats and ISBN |

References: [source 1](https://manual.calibre-ebook.com/gui.html) · [source 2](https://manual.calibre-ebook.com/template_lang.html)

### ORG — Categories, organization and temporary marks

| ID | Capability |
| --- | --- |
| ORG-01 | Browse by author |
| ORG-02 | Browse by tag |
| ORG-03 | Browse by series |
| ORG-04 | Browse by publisher |
| ORG-05 | Browse by rating |
| ORG-06 | Browse by language |
| ORG-07 | Browse by format |
| ORG-08 | Browse eligible custom fields |
| ORG-09 | Hierarchical tags |
| ORG-10 | Hierarchical series or custom category values where configured |
| ORG-11 | User-defined categories |
| ORG-12 | Nested user categories |
| ORG-13 | Group existing metadata values in user categories |
| ORG-14 | Grouped search terms |
| ORG-15 | Display category counts |
| ORG-16 | Sort category values |
| ORG-17 | Search category browser |
| ORG-18 | Filter category browser |
| ORG-19 | Include values in search |
| ORG-20 | Exclude values from search |
| ORG-21 | Include/exclude whole hierarchies |
| ORG-22 | Combine category selections |
| ORG-23 | Drag books onto category values to assign metadata |
| ORG-24 | Drag values into user categories |
| ORG-25 | Temporarily mark books |
| ORG-26 | Named text marks |
| ORG-27 | Filter by marks |
| ORG-28 | Category icons |
| ORG-29 | Sort hierarchy-only parent values before other entries (9.16) |

References: [source 1](https://manual.calibre-ebook.com/gui.html)

### VIR — Virtual libraries

| ID | Capability |
| --- | --- |
| VIR-01 | Create virtual libraries |
| VIR-02 | Define membership by search expression |
| VIR-03 | Automatically update membership when metadata changes |
| VIR-04 | Edit virtual library definitions |
| VIR-05 | Rename virtual libraries |
| VIR-06 | Delete definitions |
| VIR-07 | Display virtual libraries as tabs |
| VIR-08 | Reorder tabs |
| VIR-09 | Hide/restore tabs |
| VIR-10 | Restrict visible book list |
| VIR-11 | Restrict category browser to the active virtual library |
| VIR-12 | Apply additional searches within a virtual library |
| VIR-13 | Search by virtual library membership |
| VIR-14 | Combine membership criteria |
| VIR-15 | Return to complete physical library |
| VIR-16 | Retain search on switching when configured |
| VIR-17 | Lock tab reordering |

References: [source 1](https://manual.calibre-ebook.com/virtual_libraries.html)

### SRC — Metadata search and filtering

| ID | Capability |
| --- | --- |
| SRC-01 | General keyword search |
| SRC-02 | Field-specific search |
| SRC-03 | Title search |
| SRC-04 | Author search |
| SRC-05 | Description search |
| SRC-06 | Identifier search |
| SRC-07 | Tags search |
| SRC-08 | Series and series-index search |
| SRC-09 | Format search |
| SRC-10 | Date search |
| SRC-11 | Rating search |
| SRC-12 | Custom-field search |
| SRC-13 | Exact-value match |
| SRC-14 | Substring match |
| SRC-15 | Regex match |
| SRC-16 | AND/OR/NOT |
| SRC-17 | Parenthesized nested expressions |
| SRC-18 | Numeric comparisons |
| SRC-19 | Date comparisons |
| SRC-20 | Relative date expressions (including lastmonth, thisyear, lastyear, monthsago, yearsago in 9.18) |
| SRC-21 | File-size queries |
| SRC-22 | Count values in multi-valued fields |
| SRC-23 | Find missing metadata |
| SRC-24 | Find populated metadata |
| SRC-25 | Find undefined Boolean values |
| SRC-26 | Hierarchical prefix/component matching |
| SRC-27 | Case-sensitive search option |
| SRC-28 | Accent-insensitive matching |
| SRC-29 | Configurable punctuation handling |
| SRC-30 | Advanced search dialog |
| SRC-31 | Search history |
| SRC-32 | Saved searches |
| SRC-33 | Edit saved searches |
| SRC-34 | Reference saved searches in other expressions |
| SRC-35 | Combine category filters and text queries |
| SRC-36 | Search active virtual library |
| SRC-37 | Template-based search |
| SRC-38 | Highlight matches without filtering |
| SRC-39 | Navigate highlighted matches |
| SRC-40 | Copy search as a calibre URL |

References: [source 1](https://manual.calibre-ebook.com/gui.html) · [source 2](https://manual.calibre-ebook.com/template_lang.html)

### FTS — Full-text indexing and discovery

Separate from metadata search. Indexing requires extractable text; it does not perform OCR.

| ID | Capability |
| --- | --- |
| FTS-01 | Enable or disable library full-text indexing |
| FTS-02 | Index supported book contents |
| FTS-03 | Index newly added books |
| FTS-04 | Background indexing |
| FTS-05 | Display index progress |
| FTS-06 | Rebuild index |
| FTS-07 | Reindex selected books |
| FTS-08 | Search text across indexed books |
| FTS-09 | Exact phrase search |
| FTS-10 | Boolean search |
| FTS-11 | Prefix search |
| FTS-12 | Proximity search |
| FTS-13 | Optional stemming |
| FTS-14 | Show matching excerpts |
| FTS-15 | Open book at matching location |
| FTS-16 | Restrict search to selected books |
| FTS-17 | Compact result view |
| FTS-18 | Cover-card results (9.6) |
| FTS-19 | Manage index and query via CLI |

References: [source 1](https://manual.calibre-ebook.com/gui.html) · [source 2](https://manual.calibre-ebook.com/generated/en/calibredb.html)

### UI — Library visualization and interaction

| ID | Capability |
| --- | --- |
| UI-01 | Tabular book list |
| UI-02 | Cover grid |
| UI-03 | Cover browser |
| UI-04 | Bookshelf spine view (9.0) |
| UI-05 | Resize columns |
| UI-06 | Reorder columns |
| UI-07 | Show/hide columns |
| UI-08 | Ascending/descending sorting |
| UI-09 | Multicolumn sorting |
| UI-10 | Configure column alignment |
| UI-11 | Configure interface fonts |
| UI-12 | Conditional column colors |
| UI-13 | Conditional column icons |
| UI-14 | Icon-only columns |
| UI-15 | Conditional cover emblems |
| UI-16 | Position cover emblems |
| UI-17 | Configure cover-grid size and spacing |
| UI-18 | Configure cover-grid background |
| UI-19 | Display metadata under covers |
| UI-20 | Configure bookshelf appearance and grouping |
| UI-21 | Relative bookshelf book heights |
| UI-22 | Show/hide category browser |
| UI-23 | Show/hide details pane |
| UI-24 | Show/hide cover browser |
| UI-25 | Wide/narrow layouts |
| UI-26 | Save/restore layouts |
| UI-27 | Multiple selection |
| UI-28 | Context menus |
| UI-29 | Keyboard navigation |
| UI-30 | Drag and drop |
| UI-31 | Job monitor |
| UI-32 | Book counts |

References: [source 1](https://manual.calibre-ebook.com/gui.html) · [source 2](https://calibre-ebook.com/whats-new)

### DET — Book details and related books

| ID | Capability |
| --- | --- |
| DET-01 | Details pane for selected book |
| DET-02 | Cover preview |
| DET-03 | Enlarge cover |
| DET-04 | Show standard metadata |
| DET-05 | Show custom metadata |
| DET-06 | Render rich-text description |
| DET-07 | Clickable author/tag/series values |
| DET-08 | Clickable identifier links (link construction is local) |
| DET-09 | Open formats |
| DET-10 | Open book folder |
| DET-11 | View associated data files |
| DET-12 | Configure metadata display ordering and visibility |
| DET-13 | Template-based details presentation |
| DET-14 | Find similar books by author |
| DET-15 | Find similar books by series |
| DET-16 | Find similar books by tags |
| DET-17 | Find similar books by publisher |
| DET-18 | Configure similar-book searches |
| DET-19 | Quickview of books sharing a value |
| DET-20 | Docked Quickview |
| DET-21 | Floating Quickview |
| DET-22 | Follow current selection |
| DET-23 | Navigate to related records |
| DET-24 | Edit metadata from Quickview |

References: [source 1](https://manual.calibre-ebook.com/gui.html) · [source 2](https://manual.calibre-ebook.com/template_lang.html)

### NTE — Category notes

| ID | Capability |
| --- | --- |
| NTE-01 | Attach notes to authors |
| NTE-02 | Attach notes to series |
| NTE-03 | Attach notes to tags |
| NTE-04 | Attach notes to publishers |
| NTE-05 | Attach notes to supported custom categories |
| NTE-06 | Rich-text notes |
| NTE-07 | Embedded images |
| NTE-08 | Hyperlinks |
| NTE-09 | Search notes |
| NTE-10 | Browse notes independently of book list |
| NTE-11 | Import notes as HTML |
| NTE-12 | Export notes as HTML |
| NTE-13 | Direct links to notes |
| NTE-14 | CLI note management (9.18) |

References: [source 1](https://manual.calibre-ebook.com/gui.html) · [source 2](https://manual.calibre-ebook.com/generated/en/calibredb.html)

### RDR — Desktop reader and navigation

PDF and fixed-layout documents are subject to the viewer limitations described in the manual. Do not equate the viewer with a full-featured PDF editor.

| ID | Capability |
| --- | --- |
| RDR-01 | Integrated viewer for supported reflowable formats |
| RDR-02 | Standalone reader |
| RDR-03 | Open files outside library |
| RDR-04 | Remember reading location |
| RDR-05 | Resume reading location |
| RDR-06 | Recent books |
| RDR-07 | Paginated mode |
| RDR-08 | Continuous flow mode |
| RDR-09 | Single or multiple pages per screen |
| RDR-10 | Full-screen mode |
| RDR-11 | Auto-scroll |
| RDR-12 | Configure auto-scroll speed |
| RDR-13 | Keyboard navigation |
| RDR-14 | Mouse page turning |
| RDR-15 | Table of contents |
| RDR-16 | Nested ToC |
| RDR-17 | Chapter navigation |
| RDR-18 | Jump to percentage |
| RDR-19 | Jump to internal location |
| RDR-20 | Jump to paper edition page if mapped |
| RDR-21 | Reference mode with numbered locations |
| RDR-22 | Back/forward navigation |
| RDR-23 | Internal hyperlinks |
| RDR-24 | Keyboard-only link selection |
| RDR-25 | Footnote popups |
| RDR-26 | Copy text |
| RDR-27 | Copy images |
| RDR-28 | Save images |
| RDR-29 | Zoom images |
| RDR-30 | Reset image zoom |
| RDR-31 | View metadata |
| RDR-32 | Print to PDF |
| RDR-33 | Copy link to current reading location |
| RDR-34 | Open editor at current location where supported |
| RDR-35 | Developer inspector |
| RDR-36 | Display mapped paper edition page |
| RDR-37 | Reading statistics |
| RDR-38 | Reset reading statistics |
| RDR-39 | Save/use viewer window sizes |

References: [source 1](https://manual.calibre-ebook.com/viewer.html) · [source 2](https://calibre-ebook.com/whats-new)

### APP — Reader styling and controls

| ID | Capability |
| --- | --- |
| APP-01 | Adjust font size |
| APP-02 | Select serif font |
| APP-03 | Select sans-serif font |
| APP-04 | Select monospace font |
| APP-05 | Foreground color |
| APP-06 | Background color |
| APP-07 | Link color |
| APP-08 | Light scheme |
| APP-09 | Dark scheme |
| APP-10 | Sepia scheme |
| APP-11 | Custom color schemes |
| APP-12 | Background images |
| APP-13 | Margins |
| APP-14 | Pages per screen |
| APP-15 | Separate landscape/portrait layouts |
| APP-16 | Apply custom CSS |
| APP-17 | Override typography through CSS |
| APP-18 | Override paragraph spacing through CSS |
| APP-19 | Override alignment through CSS |
| APP-20 | Override line spacing through CSS |
| APP-21 | Configure headers |
| APP-22 | Configure footers |
| APP-23 | Display book title |
| APP-24 | Display chapter/ToC title |
| APP-25 | Display parent ToC section |
| APP-26 | Display progress |
| APP-27 | Display estimated time remaining |
| APP-28 | Display mapped paper-edition page |
| APP-29 | Customize toolbar |
| APP-30 | Customize selection bar |
| APP-31 | Configure reader shortcuts |
| APP-32 | Configure scrolling |
| APP-33 | Optional scrollbar |
| APP-34 | Respect reduced motion where supported |

References: [source 1](https://manual.calibre-ebook.com/viewer.html)

### IRS — Search inside an open book

| ID | Capability |
| --- | --- |
| IRS-01 | Search book text |
| IRS-02 | Partial-word search |
| IRS-03 | Whole-word search |
| IRS-04 | Nearby-word search |
| IRS-05 | Configure proximity distance |
| IRS-06 | Regular-expression search |
| IRS-07 | Case-sensitive search |
| IRS-08 | Accent/punctuation matching behavior |
| IRS-09 | Navigate occurrences |
| IRS-10 | Restrict search to current chapter (9.18) |

References: [source 1](https://manual.calibre-ebook.com/viewer.html) · [source 2](https://calibre-ebook.com/whats-new)

### ANN — Bookmarks, highlights and annotations

| ID | Capability |
| --- | --- |
| ANN-01 | Create bookmarks |
| ANN-02 | Rename bookmarks |
| ANN-03 | Delete bookmarks |
| ANN-04 | Navigate bookmarks |
| ANN-05 | Preserve bookmarks across sessions |
| ANN-06 | Store bookmarks in EPUB where configured |
| ANN-07 | Highlight selected text |
| ANN-08 | Highlight across page boundaries |
| ANN-09 | Set highlight colors |
| ANN-10 | Customize highlight styles |
| ANN-11 | Attach annotation notes |
| ANN-12 | Edit notes |
| ANN-13 | Edit highlight selection |
| ANN-14 | Delete highlights |
| ANN-15 | Display notes when hovering |
| ANN-16 | Browse in-book highlights |
| ANN-17 | Group highlights by chapter |
| ANN-18 | Navigate to highlights |
| ANN-19 | Browse annotations across library |
| ANN-20 | Search highlight text |
| ANN-21 | Search annotation notes |
| ANN-22 | Search bookmark titles |
| ANN-23 | Filter by styles |
| ANN-24 | Filter by custom styles |
| ANN-25 | Change style of multiple selected highlights |
| ANN-26 | Export annotations |
| ANN-27 | Export annotations in machine-readable format |
| ANN-28 | Export standalone HTML (9.11) |
| ANN-29 | Search/filter exported HTML |
| ANN-30 | Light/dark theme in exported HTML |
| ANN-31 | Manage annotations via CLI (9.18) |

References: [source 1](https://manual.calibre-ebook.com/viewer.html) · [source 2](https://calibre-ebook.com/whats-new) · [source 3](https://manual.calibre-ebook.com/generated/en/calibredb.html)

### CNV — Conversion workflow

| ID | Capability |
| --- | --- |
| CNV-01 | Convert a single book |
| CNV-02 | Batch convert books |
| CNV-03 | Select input format |
| CNV-04 | Select output format |
| CNV-05 | Choose preferred input format automatically |
| CNV-06 | Remember per-book conversion settings |
| CNV-07 | Configure default conversion options |
| CNV-08 | Configure format-specific settings |
| CNV-09 | Choose input profile |
| CNV-10 | Choose output profile |
| CNV-11 | Preserve other formats in library |
| CNV-12 | Retain original copies where applicable |
| CNV-13 | Background conversion |
| CNV-14 | Monitor progress |
| CNV-15 | Inspect logs |
| CNV-16 | Cancel eligible jobs |
| CNV-17 | Convert via CLI |
| CNV-18 | Export conversion debug intermediates |

References: [source 1](https://manual.calibre-ebook.com/conversion.html) · [source 2](https://manual.calibre-ebook.com/generated/en/ebook-convert.html)

### TYP — Conversion typography and appearance

| ID | Capability |
| --- | --- |
| TYP-01 | Rescale font sizes |
| TYP-02 | Base font size |
| TYP-03 | Font-size mapping |
| TYP-04 | Minimum line height |
| TYP-05 | Line height |
| TYP-06 | Paragraph indentation |
| TYP-07 | Remove paragraph spacing |
| TYP-08 | Insert paragraph spacing |
| TYP-09 | Margins |
| TYP-10 | Text justification |
| TYP-11 | Subset already embedded fonts |
| TYP-12 | Smart punctuation |
| TYP-13 | Unsmart punctuation |
| TYP-14 | Extra CSS |
| TYP-15 | Filter CSS properties |
| TYP-16 | CSS transformation rules |
| TYP-17 | HTML transformation rules |
| TYP-18 | Expand CSS shorthand |
| TYP-19 | Remove formatting properties |
| TYP-20 | Input character encoding |
| TYP-21 | ASCII transliteration where supported |

References: [source 1](https://manual.calibre-ebook.com/generated/en/ebook-convert.html)

### STR — Conversion structure and navigation

| ID | Capability |
| --- | --- |
| STR-01 | Detect chapters |
| STR-02 | Configure chapter detection |
| STR-03 | XPath chapter headings |
| STR-04 | Insert chapter page breaks |
| STR-05 | Insert chapter separators |
| STR-06 | Configure page-break detection |
| STR-07 | Generate ToC |
| STR-08 | Preserve source ToC |
| STR-09 | Replace source ToC |
| STR-10 | Multilevel ToC |
| STR-11 | XPath ToC rules |
| STR-12 | Generate ToC from links |
| STR-13 | Limit ToC entries |
| STR-14 | Filter unwanted ToC entries |
| STR-15 | Generate inline ToC |
| STR-16 | Insert metadata jacket |
| STR-17 | Remove metadata jacket where configured |
| STR-18 | Configure first-image cover behavior |
| STR-19 | Regex search/replace during conversion |
| STR-20 | Split large HTML documents |
| STR-21 | Configure EPUB split size |
| STR-22 | Set generated HTML and cover language (9.18) |

References: [source 1](https://manual.calibre-ebook.com/generated/en/ebook-convert.html)

### HEU — Heuristic conversion processing

Heuristics can misinterpret source content.

| ID | Capability |
| --- | --- |
| HEU-01 | Join hard-wrapped lines |
| HEU-02 | Detect and mark chapter headings |
| HEU-03 | Renumber or repair inconsistent chapter formatting where supported |
| HEU-04 | Remove unnecessary blank lines |
| HEU-05 | Detect scene breaks |
| HEU-06 | Normalize scene breaks |
| HEU-07 | Replace scene-break markers |
| HEU-08 | Detect potential italicized content |
| HEU-09 | Remove inappropriate hyphenation |
| HEU-10 | Convert space-based indentation to CSS |

References: [source 1](https://manual.calibre-ebook.com/conversion.html) · [source 2](https://manual.calibre-ebook.com/generated/en/ebook-convert.html)

### PDI — PDF input

No general-purpose OCR. Layout reconstruction is best effort; 9.16–9.19 enhanced the engine.

| ID | Capability |
| --- | --- |
| PDI-01 | Convert PDFs containing extractable text |
| PDI-02 | Calibre PDF input engine |
| PDI-03 | Legacy PDF input engine |
| PDI-04 | Detect headers and footers |
| PDI-05 | Remove detected headers and footers |
| PDI-06 | Configure header/footer exclusion |
| PDI-07 | Line-unwrapping control |
| PDI-08 | Extract images |
| PDI-09 | Suppress images |
| PDI-10 | Extract PDF outlines |
| PDI-11 | Convert outlines to ToC |
| PDI-12 | Detect paragraphs and headings |
| PDI-13 | Join paragraphs across pages |
| PDI-14 | Join paragraphs across columns |
| PDI-15 | Detect multicolumn layouts |
| PDI-16 | Detect narrow gutters |
| PDI-17 | Join wrapped headings |
| PDI-18 | Dehyphenate line endings |
| PDI-19 | Remove running chapter headers |
| PDI-20 | Right-to-left text support |
| PDI-21 | Improved page-number detection |

References: [source 1](https://manual.calibre-ebook.com/generated/en/ebook-convert.html) · [source 2](https://calibre-ebook.com/whats-new)

### PDO — PDF output

| ID | Capability |
| --- | --- |
| PDO-01 | Generate PDF |
| PDO-02 | Paper sizes |
| PDO-03 | Custom page dimensions |
| PDO-04 | Use output profile dimensions |
| PDO-05 | Page margins |
| PDO-06 | Page headers |
| PDO-07 | Page footers |
| PDO-08 | Page numbers |
| PDO-09 | Header/footer templates |
| PDO-10 | Printable ToC |
| PDO-11 | Hyperlinks |
| PDO-12 | Serif/sans-serif/monospace font selection |
| PDO-13 | Default font sizes |
| PDO-14 | Cover handling |
| PDO-15 | Page layout options |

References: [source 1](https://manual.calibre-ebook.com/generated/en/ebook-convert.html)

### COM — Comics and format-specific conversion

| ID | Capability |
| --- | --- |
| COM-01 | CBZ input |
| COM-02 | CBR input |
| COM-03 | CB7 input |
| COM-04 | CBC collection input |
| COM-05 | Convert comics to supported output formats |
| COM-06 | Resize images |
| COM-07 | Grayscale |
| COM-08 | Normalize contrast |
| COM-09 | Sharpen |
| COM-10 | Trim borders |
| COM-11 | Handle landscape pages |
| COM-12 | Split double-page spreads |
| COM-13 | Right-to-left manga conversion option |
| COM-14 | Disable image processing |
| COM-15 | AVIF image reading (9.16) |
| COM-16 | Text input with Markdown formatting |
| COM-17 | Text input with Textile formatting |
| COM-18 | EPUB 2/3 output |
| COM-19 | Legacy and newer MOBI variants |
| COM-20 | KEPUB input/output |

References: [source 1](https://manual.calibre-ebook.com/generated/en/ebook-convert.html) · [source 2](https://calibre-ebook.com/whats-new)

### POL — Polish without full conversion

Supports EPUB, KEPUB and AZW3. Online resource retrieval and embedding locally installed fonts are classified separately.

| ID | Capability |
| --- | --- |
| POL-01 | Update embedded metadata |
| POL-02 | Update or insert cover |
| POL-03 | Insert metadata jacket |
| POL-04 | Remove metadata jacket |
| POL-05 | Subset embedded fonts |
| POL-06 | Smarten punctuation |
| POL-07 | Remove unused CSS |
| POL-08 | Add soft hyphens |
| POL-09 | Remove soft hyphens |
| POL-10 | Losslessly compress images |
| POL-11 | Upgrade book internals |
| POL-12 | Upgrade EPUB 2 to EPUB 3 |
| POL-13 | Polish selected books in bulk |
| POL-14 | Polish via CLI |

References: [source 1](https://manual.calibre-ebook.com/generated/en/ebook-polish.html)

### EDT — Integrated source editor

| ID | Capability |
| --- | --- |
| EDT-01 | Edit EPUB |
| EDT-02 | Edit KEPUB |
| EDT-03 | Edit AZW3 |
| EDT-04 | Standalone editor |
| EDT-05 | Create empty book |
| EDT-06 | Open book from disk |
| EDT-07 | Import other supported formats as editable EPUB |
| EDT-08 | Edit HTML/XHTML |
| EDT-09 | Edit CSS |
| EDT-10 | Edit XML/OPF |
| EDT-11 | Edit SVG source |
| EDT-12 | Edit supported raster images |
| EDT-13 | Live HTML preview |
| EDT-14 | Live CSS panel |
| EDT-15 | Synchronize source and preview locations |
| EDT-16 | Multiple editing tabs |
| EDT-17 | Syntax highlighting |
| EDT-18 | Context-sensitive help |
| EDT-19 | Autocompletion |
| EDT-20 | HTML tag completion |
| EDT-21 | CSS completion |
| EDT-22 | Code snippets |
| EDT-23 | Insert HTML tags |
| EDT-24 | Configure insertion actions |
| EDT-25 | Insert special Unicode characters |
| EDT-26 | Favorite special characters |
| EDT-27 | Undo/redo |
| EDT-28 | Configure editor appearance |
| EDT-29 | Configure shortcuts |
| EDT-30 | Preview zoom |
| EDT-31 | Inspector |
| EDT-32 | Save book |
| EDT-33 | Save a copy |
| EDT-34 | Color preview under CSS colors and color-wheel editing (9.18) |

References: [source 1](https://manual.calibre-ebook.com/edit.html)

### RES — Editor internal resources

| ID | Capability |
| --- | --- |
| RES-01 | Browse internal files |
| RES-02 | Group by type |
| RES-03 | Browse text documents |
| RES-04 | Browse stylesheets |
| RES-05 | Browse images |
| RES-06 | Browse fonts |
| RES-07 | Browse miscellaneous resources |
| RES-08 | Reorder spine documents |
| RES-09 | Rename file |
| RES-10 | Update references on rename |
| RES-11 | Bulk rename |
| RES-12 | Delete file |
| RES-13 | Create blank file |
| RES-14 | Import resources |
| RES-15 | Import multiple resources |
| RES-16 | Export resources |
| RES-17 | Replace resources |
| RES-18 | Update references on replacement |
| RES-19 | Copy resources between editor instances |
| RES-20 | Paste resources |
| RES-21 | Arrange folders by type |
| RES-22 | Mark cover image |
| RES-23 | Mark cover HTML page |
| RES-24 | Preview images |
| RES-25 | Split HTML documents |
| RES-26 | Split at live preview location |
| RES-27 | Merge HTML documents |
| RES-28 | Link stylesheets to selected HTML files |

References: [source 1](https://manual.calibre-ebook.com/edit.html)

### ESR — Editor search and replace

| ID | Capability |
| --- | --- |
| ESR-01 | Search current file |
| ESR-02 | Search multiple files |
| ESR-03 | Search entire book |
| ESR-04 | Search selected file types |
| ESR-05 | Replace occurrence |
| ESR-06 | Replace all |
| ESR-07 | Regex search |
| ESR-08 | Regex replacement |
| ESR-09 | Count matches |
| ESR-10 | Case-sensitive search |
| ESR-11 | Search ignoring HTML markup |
| ESR-12 | Save search/replace operations |
| ESR-13 | Organize saved searches |
| ESR-14 | Filter saved searches |
| ESR-15 | Run a sequence of saved searches |
| ESR-16 | Python replacement function mode |
| ESR-17 | Automatic checkpoints for major edits |

References: [source 1](https://manual.calibre-ebook.com/edit.html)

### CLN — Editor cleanup and transformation

| ID | Capability |
| --- | --- |
| CLN-01 | Fix malformed HTML |
| CLN-02 | Serialize well-formed XHTML |
| CLN-03 | Beautify HTML |
| CLN-04 | Beautify CSS |
| CLN-05 | Remove unused CSS |
| CLN-06 | Remove unused images using relevant tools |
| CLN-07 | Filter style properties |
| CLN-08 | Transform CSS properties with rules |
| CLN-09 | Normalize punctuation |
| CLN-10 | Subset embedded fonts |
| CLN-11 | Add cover |
| CLN-12 | Replace cover |
| CLN-13 | Generate inline ToC |
| CLN-14 | Upgrade internal book structures |

References: [source 1](https://manual.calibre-ebook.com/edit.html)

### TOC — Navigation and semantics authoring

| ID | Capability |
| --- | --- |
| TOC-01 | Dedicated ToC editor |
| TOC-02 | Add entries |
| TOC-03 | Delete entries |
| TOC-04 | Rename entries |
| TOC-05 | Reorder entries |
| TOC-06 | Nest entries |
| TOC-07 | Select targets |
| TOC-08 | Visually select destinations |
| TOC-09 | Generate ToC from headings |
| TOC-10 | Generate ToC from XPath |
| TOC-11 | Generate ToC from files |
| TOC-12 | Sort ToC entries |
| TOC-13 | Create inline ToC |
| TOC-14 | Assign semantic landmarks |
| TOC-15 | Identify cover |
| TOC-16 | Identify title page |
| TOC-17 | Identify ToC |
| TOC-18 | Identify start of text |
| TOC-19 | Navigate ToC from editor |
| TOC-20 | Indicate ToC entries in current file (9.16) |

References: [source 1](https://manual.calibre-ebook.com/edit.html)

### VAL — Validation, inspector and reports

| ID | Capability |
| --- | --- |
| VAL-01 | Check book structure |
| VAL-02 | Detect malformed HTML |
| VAL-03 | Detect invalid CSS |
| VAL-04 | Detect missing resources |
| VAL-05 | Detect broken internal links |
| VAL-06 | Detect duplicate IDs |
| VAL-07 | Detect invalid IDs |
| VAL-08 | Detect unreferenced resources |
| VAL-09 | Detect manifest problems |
| VAL-10 | Detect spine problems |
| VAL-11 | Detect dangling ARIA references |
| VAL-12 | Automatically fix supported problems |
| VAL-13 | Update links and CSS selectors when fixing IDs |
| VAL-14 | Navigate to issues |
| VAL-15 | Skip issue types |
| VAL-16 | Inspect rendered elements |
| VAL-17 | Inspect effective CSS |
| VAL-18 | Inspect CSS rules and selectors |
| VAL-19 | Reports on book files |
| VAL-20 | Image report |
| VAL-21 | Font report |
| VAL-22 | CSS report |
| VAL-23 | Link report |
| VAL-24 | Word usage report |

References: [source 1](https://manual.calibre-ebook.com/edit.html) · [source 2](https://calibre-ebook.com/whats-new)

### IMG — Embedded image processing

| ID | Capability |
| --- | --- |
| IMG-01 | Preview image |
| IMG-02 | Resize |
| IMG-03 | Crop |
| IMG-04 | Rotate |
| IMG-05 | Trim borders |
| IMG-06 | Preserve/adjust aspect ratio when resizing |
| IMG-07 | Compress images |
| IMG-08 | Lossless compression |
| IMG-09 | Lossy compression where supported |
| IMG-10 | Bulk compression |
| IMG-11 | Convert supported images to other supported encodings using editor tools |

References: [source 1](https://manual.calibre-ebook.com/edit.html) · [source 2](https://calibre-ebook.com/whats-new)

### SPL — Spelling tools using installed dictionaries

| ID | Capability |
| --- | --- |
| SPL-01 | Inline spelling checks |
| SPL-02 | Whole-book spelling review |
| SPL-03 | Language-aware spelling |
| SPL-04 | Suggestions |
| SPL-05 | Replace selected word |
| SPL-06 | Replace all occurrences |
| SPL-07 | Ignore word for session |
| SPL-08 | Add to personal dictionary |
| SPL-09 | Maintain multiple user dictionaries |
| SPL-10 | Exclude selected files |
| SPL-11 | List unique words |
| SPL-12 | Word frequency |
| SPL-13 | Navigate to occurrences |

References: [source 1](https://manual.calibre-ebook.com/edit.html)

### ACC — Accessibility authoring

Dedicated accessibility tool added in 9.18. Automated checks do not establish full accessibility compliance.

| ID | Capability |
| --- | --- |
| ACC-01 | Set book language |
| ACC-02 | Set HTML document languages |
| ACC-03 | Edit alternative text |
| ACC-04 | Review all image alt text |
| ACC-05 | Edit inline SVG alt text |
| ACC-06 | Edit EPUB accessibility metadata |
| ACC-07 | Declare access modes |
| ACC-08 | Declare sufficient access modes |
| ACC-09 | Declare accessibility features |
| ACC-10 | Declare accessibility hazards |
| ACC-11 | Accessibility summary |
| ACC-12 | Declare accessibility conformance |
| ACC-13 | Semantic landmarks |
| ACC-14 | Detect missing image alt text |
| ACC-15 | Detect HTML without language |
| ACC-16 | Detect skipped heading levels |
| ACC-17 | Detect epub:type without matching ARIA role |
| ACC-18 | Detect missing accessibility metadata |
| ACC-19 | Automatically repair supported accessibility issues |

References: [source 1](https://manual.calibre-ebook.com/edit.html) · [source 2](https://calibre-ebook.com/whats-new)

### REV — Checkpoints and comparisons

| ID | Capability |
| --- | --- |
| REV-01 | Create checkpoints |
| REV-02 | Name checkpoints |
| REV-03 | Automatic checkpoints before major edits |
| REV-04 | Restore checkpoint |
| REV-05 | Compare current book with earlier state |
| REV-06 | Compare supported book files |
| REV-07 | Display textual/markup differences |
| REV-08 | Compare changed images |

References: [source 1](https://manual.calibre-ebook.com/edit.html) · [source 2](https://manual.calibre-ebook.com/diff.html)

### EXP — Filesystem export

| ID | Capability |
| --- | --- |
| EXP-01 | Export a book |
| EXP-02 | Export selected books |
| EXP-03 | Export all formats |
| EXP-04 | Export preferred format |
| EXP-05 | Export chosen format |
| EXP-06 | Organize exported directories |
| EXP-07 | Export to single directory |
| EXP-08 | Configure filenames |
| EXP-09 | Configure directory hierarchy |
| EXP-10 | Metadata templates |
| EXP-11 | Export cover files |
| EXP-12 | Export OPF metadata |
| EXP-13 | Embed updated metadata on export |
| EXP-14 | Apply plugboards |
| EXP-15 | Sanitize filenames |
| EXP-16 | Reimport exported books with accompanying metadata where supported |

References: [source 1](https://manual.calibre-ebook.com/gui.html) · [source 2](https://manual.calibre-ebook.com/generated/en/calibredb.html) · [source 3](https://manual.calibre-ebook.com/template_lang.html)

### CAT — Library catalog generation

| ID | Capability |
| --- | --- |
| CAT-01 | Catalog all books |
| CAT-02 | Catalog selected books |
| CAT-03 | Catalog search results |
| CAT-04 | CSV |
| CAT-05 | XML |
| CAT-06 | BibTeX |
| CAT-07 | EPUB |
| CAT-08 | MOBI |
| CAT-09 | AZW3 where supported by catalog options |
| CAT-10 | Set catalog title |
| CAT-11 | Select exported metadata fields |
| CAT-12 | Organize by author |
| CAT-13 | Organize by title |
| CAT-14 | Organize by series |
| CAT-15 | Organize by genre |
| CAT-16 | Recently added section |
| CAT-17 | Descriptions |
| CAT-18 | Cover thumbnails |
| CAT-19 | Thumbnail size |
| CAT-20 | Derive genre from metadata |
| CAT-21 | Exclude genres |
| CAT-22 | Exclude books via rules |
| CAT-23 | Conditional listing prefixes |
| CAT-24 | Custom metadata in descriptions |
| CAT-25 | Generate catalog cover |
| CAT-26 | Reuse cover |
| CAT-27 | CLI catalog generation |

References: [source 1](https://manual.calibre-ebook.com/gui.html) · [source 2](https://manual.calibre-ebook.com/catalogs.html) · [source 3](https://manual.calibre-ebook.com/generated/en/calibredb.html)

### SRV — Self-hosted server engine and administration

Hosting engine is bundled. Actually accessing it from browsers, OPDS clients or remote computers is in Section 4.

| ID | Capability |
| --- | --- |
| SRV-01 | Start/stop Content Server from desktop |
| SRV-02 | Run standalone server |
| SRV-03 | Serve multiple libraries |
| SRV-04 | Configure listening address and port |
| SRV-05 | Create users |
| SRV-06 | Username/password authentication |
| SRV-07 | Restrict to read-only |
| SRV-08 | Restrict libraries |
| SRV-09 | Restrict books by search expression |
| SRV-10 | Configure unauthenticated access |
| SRV-11 | Configure write access for selected IP ranges |
| SRV-12 | Authentication failure banning |
| SRV-13 | Non-ASCII passwords (9.19) |
| SRV-14 | Configure logs |
| SRV-15 | Configure timeouts |
| SRV-16 | Configure URL prefix |

References: [source 1](https://manual.calibre-ebook.com/server.html) · [source 2](https://manual.calibre-ebook.com/generated/en/calibre-server.html)

### CFG — Appearance, behavior and preferences

| ID | Capability |
| --- | --- |
| CFG-01 | Light mode |
| CFG-02 | Dark mode |
| CFG-03 | Follow system appearance |
| CFG-04 | Choose installed icon themes |
| CFG-05 | Separate light/dark icon themes |
| CFG-06 | Override individual icons |
| CFG-07 | Interface fonts |
| CFG-08 | Toolbar icon size |
| CFG-09 | Toolbar label visibility |
| CFG-10 | Customize main toolbar |
| CFG-11 | Customize connected-device toolbar layout |
| CFG-12 | Customize context menus |
| CFG-13 | Customize other menus |
| CFG-14 | Keyboard shortcuts |
| CFG-15 | Double-click action |
| CFG-16 | Startup behavior |
| CFG-17 | Confirmation dialogs |
| CFG-18 | System-tray behavior where supported |
| CFG-19 | Search preferences |
| CFG-20 | Metadata-download preferences |
| CFG-21 | Import preferences |
| CFG-22 | Export preferences |
| CFG-23 | Conversion defaults |
| CFG-24 | Device preferences |
| CFG-25 | Advanced tweaks |
| CFG-26 | Open configuration directory |
| CFG-27 | Localized UI |
| CFG-28 | Help entry points |
| CFG-29 | Welcome wizard |
| CFG-30 | Configure proxy behavior |

References: [source 1](https://manual.calibre-ebook.com/gui.html) · [source 2](https://manual.calibre-ebook.com/customize.html)

### TPL — Metadata template language

| ID | Capability |
| --- | --- |
| TPL-01 | Substitute metadata fields |
| TPL-02 | Access custom fields |
| TPL-03 | Concatenate |
| TPL-04 | Text formatting |
| TPL-05 | Number formatting |
| TPL-06 | Date formatting |
| TPL-07 | Arithmetic |
| TPL-08 | Comparison |
| TPL-09 | Conditionals |
| TPL-10 | Boolean operations |
| TPL-11 | List manipulation |
| TPL-12 | String operations |
| TPL-13 | Regex functions |
| TPL-14 | Series-index access |
| TPL-15 | Identifier access |
| TPL-16 | Derived metadata access |
| TPL-17 | Computed columns |
| TPL-18 | File and directory export templates |
| TPL-19 | Conditional column colors |
| TPL-20 | Conditional column icons |
| TPL-21 | Cover emblems |
| TPL-22 | Customize details panel |
| TPL-23 | Advanced search |
| TPL-24 | Metadata transformation |
| TPL-25 | Single Function Mode |
| TPL-26 | Template Program Mode |
| TPL-27 | General Program Mode |
| TPL-28 | Python Template Mode |
| TPL-29 | Reusable template functions |
| TPL-30 | Stored templates |
| TPL-31 | Template testing |
| TPL-32 | Syntax validation |
| TPL-33 | Template debugging |
| TPL-34 | Supported library-access functions |

References: [source 1](https://manual.calibre-ebook.com/template_lang.html)

### PLB — Metadata plugboards

Rules can be authored locally. Actual device delivery is in Section 2.

| ID | Capability |
| --- | --- |
| PLB-01 | Define metadata transformation rules |
| PLB-02 | Target output formats |
| PLB-03 | Target device types |
| PLB-04 | Apply rules on filesystem export |
| PLB-05 | Compute outgoing values from templates |
| PLB-06 | Override title |
| PLB-07 | Override author |
| PLB-08 | Override series and series index |
| PLB-09 | Override other supported fields |
| PLB-10 | Separate per-format and per-device rules |

References: [source 1](https://manual.calibre-ebook.com/template_lang.html)

### URL — Application URL scheme

| ID | Capability |
| --- | --- |
| URL-01 | Switch to named library |
| URL-02 | Select book |
| URL-03 | Open book in viewer |
| URL-04 | Open chosen format |
| URL-05 | Open precise reading location |
| URL-06 | Run search |
| URL-07 | Open details |
| URL-08 | Open category notes |
| URL-09 | Copy calibre:// links |
| URL-10 | Handle registered application URLs |

References: [source 1](https://manual.calibre-ebook.com/url_scheme.html)

### PLG — Built-in plugin administration

Bundled format/device/provider components implemented internally as plugins remain native. Separately installed extensions are Section 5.

| ID | Capability |
| --- | --- |
| PLG-01 | Install plugin ZIP from local disk |
| PLG-02 | Enable eligible plugins |
| PLG-03 | Disable eligible plugins |
| PLG-04 | Remove user plugins |
| PLG-05 | Configure plugins |
| PLG-06 | View plugin details |
| PLG-07 | Group by type |
| PLG-08 | Distinguish bundled from user-installed plugins |
| PLG-09 | Add plugin actions to toolbar |
| PLG-10 | Add plugin actions to menus |
| PLG-11 | Assign supported keyboard shortcuts |
| PLG-12 | Configure applicable plugin priorities |
| PLG-13 | CLI plugin administration |

References: [source 1](https://manual.calibre-ebook.com/plugins.html) · [source 2](https://manual.calibre-ebook.com/generated/en/calibre-customize.html)

### EXT — Native extensibility and developer APIs

These are extensibility mechanisms, not built-in implementations of every potential integration. APIs may evolve.

| ID | Capability |
| --- | --- |
| EXT-01 | GUI actions |
| EXT-02 | Import file-type hooks |
| EXT-03 | Post-import hooks |
| EXT-04 | Conversion hooks |
| EXT-05 | Post-conversion hooks |
| EXT-06 | Export hooks |
| EXT-07 | Metadata readers |
| EXT-08 | Metadata writers |
| EXT-09 | Metadata-provider interfaces |
| EXT-10 | Cover-provider interfaces |
| EXT-11 | Input conversion plugins |
| EXT-12 | Output conversion plugins |
| EXT-13 | Device driver interface |
| EXT-14 | Catalog generators |
| EXT-15 | Store extensions |
| EXT-16 | Library-processing actions |
| EXT-17 | Preference plugins |
| EXT-18 | Editor tool plugins |
| EXT-19 | Editor toolbar actions |
| EXT-20 | Template functions |
| EXT-21 | AI provider extensions |
| EXT-22 | Content Server extension mechanisms where supported |
| EXT-23 | Python database API |
| EXT-24 | Read and modify records |
| EXT-25 | Manage formats |
| EXT-26 | Access custom metadata |
| EXT-27 | Conversion infrastructure |
| EXT-28 | Book-container editing APIs |
| EXT-29 | News recipe framework |
| EXT-30 | Package Python plugins |

References: [source 1](https://manual.calibre-ebook.com/plugins.html) · [source 2](https://manual.calibre-ebook.com/creating_plugins.html) · [source 3](https://manual.calibre-ebook.com/db_api.html) · [source 4](https://manual.calibre-ebook.com/polish.html)

### MNT — Jobs, maintenance and debugging

| ID | Capability |
| --- | --- |
| MNT-01 | Background job scheduling |
| MNT-02 | Conversion workers |
| MNT-03 | Full-text indexing workers |
| MNT-04 | Configure concurrency |
| MNT-05 | View running jobs |
| MNT-06 | View completed jobs |
| MNT-07 | View logs |
| MNT-08 | Stop eligible jobs |
| MNT-09 | Thumbnail cache |
| MNT-10 | OPF backup |
| MNT-11 | Database consistency check |
| MNT-12 | Database restoration |
| MNT-13 | Trash maintenance |
| MNT-14 | Debug information |
| MNT-15 | Run Python inside Calibre environment |
| MNT-16 | Launch components in debug mode |
| MNT-17 | Inspect conversion intermediates |
| MNT-18 | Verify migration export |
| MNT-19 | Test regex |
| MNT-20 | Inspect configuration |

References: [source 1](https://manual.calibre-ebook.com/gui.html) · [source 2](https://manual.calibre-ebook.com/generated/en/calibre-debug.html)

### SYS — Platform and local accessibility

| ID | Capability |
| --- | --- |
| SYS-01 | Windows desktop |
| SYS-02 | macOS desktop |
| SYS-03 | Linux desktop |
| SYS-04 | Windows portable distribution |
| SYS-05 | Standalone viewer |
| SYS-06 | Standalone editor |
| SYS-07 | Standalone server |
| SYS-08 | Headless CLI |
| SYS-09 | File associations |
| SYS-10 | Unicode metadata |
| SYS-11 | Multilingual UI |
| SYS-12 | RTL text handling |
| SYS-13 | High DPI |
| SYS-14 | Keyboard-based library navigation |
| SYS-15 | Keyboard reader navigation |
| SYS-16 | Keyboard link selection |
| SYS-17 | Accessible reader dialogs |
| SYS-18 | Accessible footnote popups |
| SYS-19 | Accessible audio controls |
| SYS-20 | Accessible appearance settings |
| SYS-21 | Accessible selection controls |
| SYS-22 | Screen-reader improvements |
| SYS-23 | Reduced-motion support |
| SYS-24 | Adjustable text size and contrast |

References: [source 1](https://manual.calibre-ebook.com/faq.html) · [source 2](https://manual.calibre-ebook.com/viewer.html) · [source 3](https://calibre-ebook.com/whats-new)

### ADD — Additional verified recent local capabilities

Reader-generated progress/page information is distinct from batch page/word estimation by the Count Pages plugin.

| ID | Capability |
| --- | --- |
| ADD-01 | Create a reading progress column based on Calibre viewer progress (9.5) |
| ADD-02 | Template function reading_progress for supported display formats |
| ADD-03 | Show pages read/total in reading-progress output when available |
| ADD-04 | Configure column tooltip templates |
| ADD-05 | Search shortcuts by key combination |
| ADD-06 | Transform series names with mapping rules |
| ADD-07 | Automatically set page progression for Hebrew and Arabic books if not already set |
| ADD-08 | Export spell-check word list as CSV |
| ADD-09 | Convert ISBN-10 to ISBN-13 during add-from-ISBN preparation |
| ADD-10 | Search tag-mapping and CSS/HTML transformation rules |

References: [source 1](https://calibre-ebook.com/whats-new) · [source 2](https://manual.calibre-ebook.com/template_lang.html)

### Native conversion format matrix

The official FAQ lists these input and output formats. DRM, content type and format-specific restrictions still apply.

| Format | Input | Output |
| --- | :---: | :---: |
| AZW | Yes | — |
| AZW3 | Yes | Yes |
| AZW4 | Yes | — |
| CB7 | Yes | — |
| CBC | Yes | — |
| CBR | Yes | — |
| CBZ | Yes | — |
| CHM | Yes | — |
| DJVU | Yes | — |
| DOCX | Yes | Yes |
| EPUB | Yes | Yes |
| FB2 | Yes | Yes |
| FBZ | Yes | — |
| HTML | Yes | — |
| HTMLZ | Yes | Yes |
| KEPUB | Yes | Yes |
| LIT | Yes | Yes |
| LRF | Yes | Yes |
| MOBI | Yes | Yes |
| ODT | Yes | — |
| OEB | — | Yes |
| PDB | Yes | Yes |
| PDF | Yes | Yes |
| PML | Yes | — |
| PMLZ | — | Yes |
| PRC | Yes | — |
| RB | Yes | Yes |
| RTF | Yes | Yes |
| SNB | Yes | Yes |
| TCR | Yes | Yes |
| TXT | Yes | Yes |
| TXTZ | Yes | Yes |
| ZIP | — | Yes |

DJVU requires embedded text. PRC and PDB are generic containers with limited supported variants. DOCX support applies to Word 2007 and later. KFX is not a native conversion format in this list. Source: [FAQ](https://manual.calibre-ebook.com/faq.html#what-formats-does-calibre-support-conversion-to-from).

### Local database command reference

All 29 documented `calibredb` subcommands in the 9.19 manual:

```text
list
add
remove
add_format
remove_format
show_metadata
set_metadata
export
catalog
saved_searches
add_custom_column
custom_columns
remove_custom_column
set_custom
restore_database
check_library
list_categories
backup_metadata
clone
embed_metadata
search
fts_index
fts_search
notes
items
virtual_libraries
annotations
trash
data_files
```

Commands can also target an authenticated Content Server (Section 4). See [complete options](https://manual.calibre-ebook.com/generated/en/calibredb.html).

### Command-line tools associated with this priority

| Executable | Purpose |
| --- | --- |
| `calibre` | Desktop application |
| `calibre-customize` | Local plugin administration |
| `calibre-debug` | Diagnostics, Python environment and migration checks |
| `calibre-server` | Self-hosted server process |
| `calibredb` | Local library automation |
| `ebook-convert` | Local format conversion |
| `ebook-edit` | Editor |
| `ebook-meta` | Read/write file metadata |
| `ebook-polish` | Local polishing |
| `ebook-viewer` | Reader |
| `lrf2lrs` | LRF to LRS conversion |
| `lrs2lrf` | LRS to LRF compilation |
| `lrfviewer` | Legacy LRF viewer |
| `markdown-calibre` | Undocumented Markdown utility |

Reference: [official CLI index](https://manual.calibre-ebook.com/generated/en/cli-index.html). A single executable can have both local and dependency-requiring modes.


<a id="priority-2"></a>
## 2. Native requiring specific devices

Built-in features whose useful operation requires a compatible physical device or hardware ecosystem. Device-specific functionality depends on driver, firmware, operating system and connection method.

### DEV — Compatible reading-device management

Not all operations are supported on every device. No universal reader database or annotation-sync API is implied.

| ID | Capability |
| --- | --- |
| DEV-01 | Detect compatible readers |
| DEV-02 | USB mass-storage connection |
| DEV-03 | MTP connection |
| DEV-04 | Browse device books |
| DEV-05 | Browse internal storage |
| DEV-06 | Browse supported memory cards |
| DEV-07 | Read device metadata |
| DEV-08 | Indicate library books present on device |
| DEV-09 | Match device records with library |
| DEV-10 | Manually match unmatched records |
| DEV-11 | Send one book |
| DEV-12 | Send multiple books |
| DEV-13 | Send selected format |
| DEV-14 | Select compatible format |
| DEV-15 | Automatically convert for delivery |
| DEV-16 | Choose main/card storage |
| DEV-17 | Set default send action |
| DEV-18 | Import from device |
| DEV-19 | Delete device books |
| DEV-20 | Send and remove library copy |
| DEV-21 | Update metadata on supported devices |
| DEV-22 | Manage supported device collections |
| DEV-23 | Update supported series information |
| DEV-24 | Update supported cover thumbnails |
| DEV-25 | Device-specific file templates |
| DEV-26 | Device-specific folder templates |
| DEV-27 | Device metadata plugboards |
| DEV-28 | Configure drivers |
| DEV-29 | Eject device |
| DEV-30 | Ignore device |
| DEV-31 | Diagnose device detection |
| DEV-32 | Retrieve annotations on supported devices where available |

References: [source 1](https://manual.calibre-ebook.com/gui.html) · [source 2](https://manual.calibre-ebook.com/faq.html)

### KBO — Kobo and supported Tolino firmware

KEPUB conversion, viewing, editing and metadata processing themselves are standalone, not device-dependent.

| ID | Capability |
| --- | --- |
| KBO-01 | Kobo driver connection |
| KBO-02 | Send KEPUB to Kobo |
| KBO-03 | Automatically convert EPUB to KEPUB for transfer |
| KBO-04 | Disable automatic KEPUB conversion |
| KBO-05 | Supported Kobo collection management |
| KBO-06 | Supported Kobo series handling |
| KBO-07 | Supported Kobo cover handling |
| KBO-08 | Support compatible Tolino firmware via driver |

References: [source 1](https://calibre-ebook.com/new-in/seventeen) · [source 2](https://calibre-ebook.com/whats-new)

### KND — Kindle-specific delivery

Amazon Send to Kindle is a separate external service (Section 3). Does not imply universal direct Kindle cloud sync.

| ID | Capability |
| --- | --- |
| KND-01 | Transfer compatible Kindle formats via supported connection |
| KND-02 | Support applicable mass-storage or MTP Kindle models |
| KND-03 | Supported Kindle cover handling |
| KND-04 | Supported Kindle metadata handling |
| KND-05 | Configure personal-document handling where supported |
| KND-06 | Generate compatible device delivery files where supported |

References: [source 1](https://manual.calibre-ebook.com/faq.html) · [source 2](https://calibre-ebook.com/whats-new)

### DUI — Other hardware-dependent interfaces

| ID | Capability |
| --- | --- |
| DUI-01 | Compatible PocketBook and legacy Sony reader drivers |
| DUI-02 | Compatible Android MTP devices including applicable BOOX models |
| DUI-03 | Generic USB mass-storage readers |
| DUI-04 | Touchscreen tap and swipe reader navigation |
| DUI-05 | Touch-enabled reader controls |
| DUI-06 | macOS AirDrop sharing to compatible Apple hardware (9.12) |

References: [source 1](https://manual.calibre-ebook.com/faq.html) · [source 2](https://manual.calibre-ebook.com/viewer.html) · [source 3](https://calibre-ebook.com/whats-new)

### DAU — Device-specific audio and periodical delivery

| ID | Capability |
| --- | --- |
| DAU-01 | Configure format-specific audiobook destinations on MTP devices |
| DAU-02 | Automatically send downloaded news to connected compatible devices |

References: [source 1](https://calibre-ebook.com/whats-new) · [source 2](https://manual.calibre-ebook.com/gui.html)

### Command-line tools associated with this priority

| Executable | Purpose |
| --- | --- |
| `ebook-device` | Undocumented device utility |

Reference: [official CLI index](https://manual.calibre-ebook.com/generated/en/cli-index.html). A single executable can have both local and dependency-requiring modes.


<a id="priority-3"></a>
## 3. Native requiring external services

Built-in features that use an external online provider, website, mail server, repository, or hosted AI endpoint. Availability, accounts, charges, permissions and provider coverage vary.

### MDB — Online metadata and covers

Amazon/Google Books are examples of built-in sources. Coverage and fields vary. Additional providers installed separately are plugins.

| ID | Capability |
| --- | --- |
| MDB-01 | Query online metadata providers |
| MDB-02 | Search by title/author |
| MDB-03 | Search by ISBN |
| MDB-04 | Use supported other identifiers |
| MDB-05 | Query multiple providers |
| MDB-06 | Show candidate matches |
| MDB-07 | Choose preferred candidate |
| MDB-08 | Download descriptions |
| MDB-09 | Download tags |
| MDB-10 | Download publication data |
| MDB-11 | Download series data where offered |
| MDB-12 | Download identifiers |
| MDB-13 | Download ratings where offered |
| MDB-14 | Download covers alone |
| MDB-15 | Download metadata alone |
| MDB-16 | Download both |
| MDB-17 | Batch metadata download |
| MDB-18 | Batch cover download |
| MDB-19 | Enable/disable providers |
| MDB-20 | Configure provider behavior |
| MDB-21 | Choose downloadable fields |
| MDB-22 | Review batch metadata before applying |
| MDB-23 | Fetch metadata via CLI |
| MDB-24 | Fetch metadata and covers through server metadata editor (9.19) |
| MDB-25 | Create records from ISBNs using online metadata |
| MDB-26 | Find alternative covers |
| MDB-27 | Select downloaded cover |
| MDB-28 | Browser-backed retrieval for providers where required |

References: [source 1](https://manual.calibre-ebook.com/metadata.html) · [source 2](https://calibre-ebook.com/whats-new)

### GET — Online stores and repositories

Calibre is not a retailer and does not automatically bypass payment or DRM.

| ID | Capability |
| --- | --- |
| GET-01 | Get Books interface |
| GET-02 | Search multiple online stores |
| GET-03 | Title search |
| GET-04 | Author search |
| GET-05 | Search free repositories |
| GET-06 | Display available prices |
| GET-07 | Display formats |
| GET-08 | Display DRM information where supplied |
| GET-09 | Compare and sort results |
| GET-10 | Choose participating stores |
| GET-11 | Open store page |
| GET-12 | Download accessible books |
| GET-13 | Import downloaded books |
| GET-14 | Amazon store search using browser (9.19) |
| GET-15 | Standard Ebooks store (9.18) |
| GET-16 | DOAB store (9.18) |
| GET-17 | DOAJ store (9.18) |

References: [source 1](https://manual.calibre-ebook.com/gui.html) · [source 2](https://calibre-ebook.com/whats-new)

### NEW — News retrieval and delivery

Actual delivery to a reader requires Section 2 or the email features below. A specific recipe may need a subscription, browser download, or compatible site behavior.

| ID | Capability |
| --- | --- |
| NEW-01 | Fetch news articles |
| NEW-02 | Fetch newspapers |
| NEW-03 | Fetch magazines |
| NEW-04 | Fetch blogs |
| NEW-05 | Fetch RSS feeds |
| NEW-06 | Fetch Atom feeds |
| NEW-07 | Choose from built-in recipes |
| NEW-08 | Browse sources by language |
| NEW-09 | Manually fetch editions |
| NEW-10 | Schedule automatic retrieval |
| NEW-11 | Configure weekdays |
| NEW-12 | Configure intervals |
| NEW-13 | Configure times |
| NEW-14 | Fetch all scheduled sources |
| NEW-15 | Supply supported subscription credentials |
| NEW-16 | Convert fetched news into e-books |
| NEW-17 | Organize sections and navigation |
| NEW-18 | Generate edition covers |
| NEW-19 | Add editions to library |
| NEW-20 | Tag editions |
| NEW-21 | Automatically remove old editions |
| NEW-22 | Configure retention |
| NEW-23 | Use browser-based fetching |
| NEW-24 | Use Camoufox for websites requiring browser-backed recipes (9.16) |

References: [source 1](https://manual.calibre-ebook.com/news.html) · [source 2](https://manual.calibre-ebook.com/gui.html) · [source 3](https://calibre-ebook.com/whats-new)

### RCP — Custom online news recipes

Writing or importing the recipe itself works locally. Fetching and testing live content requires the source website.

| ID | Capability |
| --- | --- |
| RCP-01 | Create custom RSS recipes |
| RCP-02 | Create Atom recipes |
| RCP-03 | Combine feeds |
| RCP-04 | Configure maximum article age |
| RCP-05 | Configure article count |
| RCP-06 | Configure recipe title |
| RCP-07 | Write advanced Python recipes |
| RCP-08 | Customize content extraction |
| RCP-09 | Use printable versions |
| RCP-10 | Remove unwanted elements |
| RCP-11 | Preserve selected elements |
| RCP-12 | Customize article CSS |
| RCP-13 | Process article images |
| RCP-14 | Implement supported authentication |
| RCP-15 | Customize metadata |
| RCP-16 | Import/export recipes |
| RCP-17 | Test live recipes via CLI |
| RCP-18 | Select browser-backed retrieval |

References: [source 1](https://manual.calibre-ebook.com/news.html)

### SHR — Email services and internet sharing

Requires an accessible mail server or mail-delivery path. Recipient services can impose their own file restrictions.

| ID | Capability |
| --- | --- |
| SHR-01 | Send books by email |
| SHR-02 | Configure recipient addresses |
| SHR-03 | Configure formats per recipient |
| SHR-04 | Subject templates |
| SHR-05 | SMTP host settings |
| SHR-06 | SMTP authentication |
| SHR-07 | SMTP encryption |
| SHR-08 | Test email settings |
| SHR-09 | Convert attachment for supported recipient |
| SHR-10 | Automatically email news |
| SHR-11 | Send to Kindle email where Amazon accepts the file and sender |

References: [source 1](https://manual.calibre-ebook.com/faq.html) · [source 2](https://manual.calibre-ebook.com/gui.html) · [source 3](https://manual.calibre-ebook.com/generated/en/calibre-smtp.html)

### DIC — Online dictionaries and reference lookups

Calibre does not bundle a universal offline reader dictionary. A locally hosted lookup service is covered in Section 4.

| ID | Capability |
| --- | --- |
| DIC-01 | Look up selected words using online sources |
| DIC-02 | Look up selected passages using configured sources |
| DIC-03 | Built-in lookup sites |
| DIC-04 | Custom lookup URL templates |
| DIC-05 | Language-specific lookup configuration |

References: [source 1](https://manual.calibre-ebook.com/viewer.html)

### AI — Optional hosted AI capabilities

Provider/model-dependent and opt-in. Prompt outcomes are not deterministic standalone translation or summarization engines. Local AI backend use belongs to Section 4. Cover generation requires an image-capable provider.

| ID | Capability |
| --- | --- |
| AI-01 | Discuss selected books with configured AI |
| AI-02 | Ask general questions about a book |
| AI-03 | Request related-reading suggestions |
| AI-04 | Ask about selected reader text |
| AI-05 | Explain words and concepts through prompting |
| AI-06 | Request passage summaries and translations through prompting |
| AI-07 | Ask free-form questions |
| AI-08 | Configure prompt placeholders where supported |
| AI-09 | Select AI provider and model |
| AI-10 | Configure hosted provider credentials |
| AI-11 | AI-generated covers (9.14) |
| AI-12 | Choose AI cover genre/style presets |
| AI-13 | Create Your Own Adventure interactive storytelling (9.15) |
| AI-14 | Create fictional world and participate in AI-driven story |
| AI-15 | Enable storytelling action on toolbar |

References: [source 1](https://calibre-ebook.com/new-in/eighteen) · [source 2](https://calibre-ebook.com/whats-new)

### NET — Online resources and application discovery

| ID | Capability |
| --- | --- |
| NET-01 | Check external hyperlinks |
| NET-02 | Download external images into a book |
| NET-03 | Download external stylesheets |
| NET-04 | Embed downloaded online resources |
| NET-05 | Download plugins from plugin index |
| NET-06 | Browse online plugin index in Calibre |
| NET-07 | Check available plugin updates |
| NET-08 | Download plugin updates |
| NET-09 | Download online icon themes |
| NET-10 | Application release/update checks |
| NET-11 | Download web pages using web2disk |

References: [source 1](https://manual.calibre-ebook.com/edit.html) · [source 2](https://manual.calibre-ebook.com/generated/en/ebook-polish.html) · [source 3](https://plugins.calibre-ebook.com/)

### Command-line tools associated with this priority

| Executable | Purpose |
| --- | --- |
| `calibre-smtp` | Mail delivery |
| `fetch-ebook-metadata` | Online metadata acquisition |
| `web2disk` | Retrieve website content |

Reference: [official CLI index](https://manual.calibre-ebook.com/generated/en/cli-index.html). A single executable can have both local and dependency-requiring modes.


<a id="priority-4"></a>
## 4. Native with other dependencies

Built-in functionality requiring a separately installed application, local model/language resources, local network/client, self-hosted service, certificates, fonts or other non-bundled prerequisites. No third-party Calibre plugin is required.

### TTS — Speech synthesis and media overlays

Dependency: installed OS speech service or downloaded neural resources. Neural inference runs locally after assets are available; it does not require a cloud AI provider. Native playback of embedded audio is listed separately.

| ID | Capability |
| --- | --- |
| TTS-01 | Read text aloud using installed operating-system speech engine |
| TTS-02 | Choose installed voice |
| TTS-03 | Adjust speech rate |
| TTS-04 | Pause/resume |
| TTS-05 | Stop |
| TTS-06 | Highlight speech position |
| TTS-07 | Keep current text visible |
| TTS-08 | Read selected text where supported |
| TTS-09 | Configure sentence pauses for supported engine |
| TTS-10 | Local Piper neural speech |
| TTS-11 | Local Kokoro neural speech (9.16) |
| TTS-12 | Download neural voice assets on first use |
| TTS-13 | Resume interrupted voice downloads (9.18) |
| TTS-14 | Select downloaded neural voices |
| TTS-15 | Generate synchronized EPUB narration/audio overlays using supported voices |
| TTS-16 | Browser read-aloud using available browser/OS speech synthesis |
| TTS-17 | Word-level tracking when browser and engine support it |

References: [source 1](https://manual.calibre-ebook.com/viewer.html) · [source 2](https://calibre-ebook.com/whats-new) · [source 3](https://manual.calibre-ebook.com/edit.html)

### GRM — Local grammar and sentence rewriting (9.19)

Dependency: downloaded language and neural resources. Processing is local. No hosted AI is required; specific GPU acceleration is not asserted here.

| ID | Capability |
| --- | --- |
| GRM-01 | Inline grammar checks |
| GRM-02 | Inline style checks |
| GRM-03 | Inline typography checks |
| GRM-04 | Whole-book grammar review |
| GRM-05 | Suggested corrections |
| GRM-06 | Rule explanations |
| GRM-07 | Ignore individual issue |
| GRM-08 | Ignore rule for session |
| GRM-09 | Disable/re-enable rules |
| GRM-10 | Navigate grammar findings |
| GRM-11 | Download language data with confirmation on first use |
| GRM-12 | English sentence grammar rewrites |
| GRM-13 | Improve fluency |
| GRM-14 | Improve clarity |
| GRM-15 | Simplify sentences |
| GRM-16 | Increase formality |
| GRM-17 | Paraphrase |
| GRM-18 | Review suggested rewrite before applying |

References: [source 1](https://manual.calibre-ebook.com/edit.html) · [source 2](https://calibre-ebook.com/whats-new)

### FNT — Locally available resources and external applications

Requires applicable local fonts, licenses, dictionaries, programs or configured storage. Existing embedded-font subsetting remains standalone.

| ID | Capability |
| --- | --- |
| FNT-01 | Embed referenced installed fonts during conversion |
| FNT-02 | Embed selected installed font family |
| FNT-03 | Embed referenced installed fonts in editor |
| FNT-04 | Embed referenced installed fonts during polish |
| FNT-05 | Install/import additional spelling dictionaries |
| FNT-06 | Open supported formats in external applications |
| FNT-07 | Edit a cover in an external image editor |
| FNT-08 | External dictionary lookup using a locally hosted URL service |
| FNT-09 | Use a folder as a virtual device |
| FNT-10 | Follow calibre:// links from compatible external applications |

References: [source 1](https://manual.calibre-ebook.com/edit.html) · [source 2](https://manual.calibre-ebook.com/generated/en/ebook-convert.html) · [source 3](https://manual.calibre-ebook.com/viewer.html) · [source 4](https://calibre-ebook.com/whats-new)

### WEB — Content Server browser interface

Dependency: running bundled Content Server and compatible browser. Remote operation additionally needs network/firewall configuration. Online metadata retrieval via server is Section 3.

| ID | Capability |
| --- | --- |
| WEB-01 | Access library using browser on same computer |
| WEB-02 | Browse libraries |
| WEB-03 | Cover list |
| WEB-04 | Detailed list |
| WEB-05 | Responsive layout |
| WEB-06 | Modern sidebar (9.10) |
| WEB-07 | Legacy simplified interface where available |
| WEB-08 | Light/dark appearance |
| WEB-09 | Book details |
| WEB-10 | Browse categories |
| WEB-11 | Sort books |
| WEB-12 | Metadata search |
| WEB-13 | Category-based searches |
| WEB-14 | Virtual-library browsing |
| WEB-15 | Full-text search |
| WEB-16 | Download books and select format |
| WEB-17 | Upload books with write permission |
| WEB-18 | Edit metadata |
| WEB-19 | Delete books with write permission |
| WEB-20 | Convert books |
| WEB-21 | Manage associated data files |
| WEB-22 | Upload/download/remove data files with permissions |
| WEB-23 | Access category notes |
| WEB-24 | Access on other LAN computers |
| WEB-25 | Access remotely with appropriate networking |
| WEB-26 | Install as browser web app where supported |

References: [source 1](https://manual.calibre-ebook.com/server.html) · [source 2](https://calibre-ebook.com/whats-new)

### BRD — Browser-based book reading

| ID | Capability |
| --- | --- |
| BRD-01 | Read in desktop browser |
| BRD-02 | Read in mobile browser |
| BRD-03 | Read on tablet |
| BRD-04 | Touch page/chapter navigation |
| BRD-05 | Configure appearance |
| BRD-06 | Remember reading position |
| BRD-07 | Synchronize position across browser clients |
| BRD-08 | Manually trigger synchronization where offered |
| BRD-09 | Show currently reading books |
| BRD-10 | Cache downloaded books |
| BRD-11 | Offline reading when browser support and secure context permit |
| BRD-12 | Manage downloaded books |
| BRD-13 | Create bookmarks |
| BRD-14 | Create highlights |
| BRD-15 | Add annotation notes |
| BRD-16 | Synchronize annotations |
| BRD-17 | Footnote popups |
| BRD-18 | Play supported embedded audio |
| BRD-19 | Rate book at end (9.18) |
| BRD-20 | Offer removal of downloaded copy at end (9.18) |
| BRD-21 | Keyboard-accessible controls |
| BRD-22 | Screen-reader improvements |

References: [source 1](https://manual.calibre-ebook.com/server.html) · [source 2](https://calibre-ebook.com/whats-new)

### OPD — OPDS catalog and comic streaming

Requires running Content Server and compatible OPDS application. OPDS 2.0 and streaming availability also depend on client support.

| ID | Capability |
| --- | --- |
| OPD-01 | Publish OPDS 1.x catalogs |
| OPD-02 | Publish OPDS 2.0 feeds (9.18) |
| OPD-03 | Browse catalogs from compatible clients |
| OPD-04 | Browse authors |
| OPD-05 | Browse tags |
| OPD-06 | Browse series |
| OPD-07 | Retrieve metadata |
| OPD-08 | Retrieve covers |
| OPD-09 | Search catalog metadata |
| OPD-10 | Search indexed book contents (9.18) |
| OPD-11 | Provide acquisition/download links |
| OPD-12 | Enforce server user restrictions |
| OPD-13 | Stream CBZ comic pages (9.18) |
| OPD-14 | Provide Readium Divina-compatible comic manifests |
| OPD-15 | Advertise available page-image representations |
| OPD-16 | Honor manga reading direction |
| OPD-17 | Download whole comic archive |

References: [source 1](https://manual.calibre-ebook.com/server.html) · [source 2](https://calibre-ebook.com/whats-new)

### SYN — Local network, remote clients and synchronization

No universal sync to arbitrary third-party readers, no managed Calibre cloud service. KOReader requires that client and configured server user.

| ID | Capability |
| --- | --- |
| SYN-01 | Synchronize desktop and server annotations using configured identity |
| SYN-02 | KOReader progress sync server (9.18) |
| SYN-03 | Maintain user-specific server reading data |
| SYN-04 | Remote calibredb via Content Server |
| SYN-05 | Wireless device connection server |
| SYN-06 | Connect compatible wireless-device apps |
| SYN-07 | Configure wireless connection authentication |
| SYN-08 | Configure HTTPS with certificate/key |
| SYN-09 | Integrate reverse proxy |
| SYN-10 | Configure URL prefix for proxy |
| SYN-11 | Run server as Linux system service |
| SYN-12 | Configure remote access through firewall/router or equivalent setup |

References: [source 1](https://manual.calibre-ebook.com/server.html) · [source 2](https://manual.calibre-ebook.com/generated/en/calibre-server.html) · [source 3](https://manual.calibre-ebook.com/generated/en/calibredb.html)

### LAI — Locally hosted optional AI

Requires separately running compatible model/backend and sufficient hardware. A custom third-party provider plugin would instead be Section 5; no guarantee that all models support all interactions.

| ID | Capability |
| --- | --- |
| LAI-01 | Configure compatible local AI backend |
| LAI-02 | Select supported local model |
| LAI-03 | Use local endpoint for book discussion |
| LAI-04 | Use local endpoint for selected-text discussion |
| LAI-05 | Use local endpoint for recommendations |
| LAI-06 | Use compatible local AI for interactive storytelling |
| LAI-07 | Configure local image-capable provider where supported |
| LAI-08 | Extend provider using supported plugin mechanism |

References: [source 1](https://calibre-ebook.com/new-in/eighteen) · [source 2](https://calibre-ebook.com/whats-new)

### AUD — Media playback and platform-dependent services

Embedded media needs a book with suitable media. Network-mounted library operation is not a blanket endorsement of unsafe shared-database usage.

| ID | Capability |
| --- | --- |
| AUD-01 | Play embedded ebook audio where supported |
| AUD-02 | Follow synchronized EPUB audio overlays |
| AUD-03 | Use installed screen reader or accessibility technology with Calibre |
| AUD-04 | Use compatible desktop integration such as system tray or file manager |
| AUD-05 | Use locally mounted removable/network storage where supported |

References: [source 1](https://manual.calibre-ebook.com/viewer.html) · [source 2](https://calibre-ebook.com/whats-new)


<a id="priority-5"></a>
## 5. Plugins

Separately installed third-party Calibre extensions. The native framework that discovers, loads and configures plugins belongs to Section 1; downloading them belongs to Section 3. The examples here are not claims of native support.

### P-LIB — Library operations and personal reading workflows

| ID | Capability |
| --- | --- |
| P-LIB-01 | Find Duplicates — identify potential duplicate records from metadata |
| P-LIB-02 | Quality Check — query library for poor covers and invalid metadata |
| P-LIB-03 | Count Pages — count words/pages in EPUB/MOBI and store results in custom columns |
| P-LIB-04 | Reading List — ordered lists and synchronization to devices/folders |
| P-LIB-05 | Reading Goal — annual reading goals |
| P-LIB-06 | Reading Nook — reading sessions, shelves, streaks, goals, statistics, wrap-ups, achievements and compatible KOReader sync |
| P-LIB-07 | Action Chains — automate built-in and custom actions, formulas and event-triggered sequences |
| P-LIB-08 | QuarantineAndScrub — advanced metadata cleanup and normalization, requiring its special database |

References: [source 1](https://plugins.calibre-ebook.com/)

### P-EDT — Editing, production and accessibility extensions

| ID | Capability |
| --- | --- |
| P-EDT-01 | EpubMerge — concatenate multiple EPUBs into a new EPUB |
| P-EDT-02 | EpubSplit — split portions of EPUB into separate books |
| P-EDT-03 | EpubCheck — wrapper around the EPUBCheck validator |
| P-EDT-04 | ACE — accessibility checking with ACE |
| P-EDT-05 | Access Aide — enhance EPUB accessibility |
| P-EDT-06 | Generate Cover — additional cover appearance controls |
| P-EDT-07 | Create Hardcover — apply spine/edge effects to covers |
| P-EDT-08 | Hyphenate This! — add soft hyphens for compatible readers |

References: [source 1](https://plugins.calibre-ebook.com/)

### P-MDB — Additional metadata sources and services

| ID | Capability |
| --- | --- |
| P-MDB-01 | Hardcover — retrieve metadata and covers from Hardcover.app |
| P-MDB-02 | Hardcover Sync — synchronize lists and scan book text for ISBNs (ratings/reviews/progress listed as future work in the index, not claimed) |
| P-MDB-03 | Goodreads Sync — synchronize Goodreads shelves |
| P-MDB-04 | Fantastic Fiction — fetch metadata and covers |
| P-MDB-05 | Kobo Metadata — fetch Kobo store metadata and covers |
| P-MDB-06 | Evrit — retrieve metadata and covers from Evrit |
| P-MDB-07 | ANOBII — retrieve Anobii metadata and covers |
| P-MDB-08 | IBS Metadata — retrieve IBS.it metadata |
| P-MDB-09 | AI Vision Metadata — extract publication metadata from cover art via cloud or local models |

References: [source 1](https://plugins.calibre-ebook.com/)

### P-ACQ — Acquisition, devices and audio

| ID | Capability |
| --- | --- |
| P-ACQ-01 | FanFicFare — download online fan fiction from supported sites |
| P-ACQ-02 | DeACSM — process Adobe ACSM fulfillment files subject to service and account requirements |
| P-ACQ-03 | Kobo Utilities — additional Kobo device utilities |
| P-ACQ-04 | APNX Generator — generate Amazon APNX page-number file |
| P-ACQ-05 | Audio M3U — audiobook support through playlists |
| P-ACQ-06 | Read MP3 AudioBook metadata — read supported MP3/M4B/AA/F4B/playlist metadata |
| P-ACQ-07 | TTS to MP3 — create MP3/M4A audiobook from supported book formats using compatible Calibre or OS voices |
| P-ACQ-08 | Highlights to Obsidian — export/send highlights to Obsidian |
| P-ACQ-09 | AI Config — named AI endpoint profiles and additional configuration/debug controls |

References: [source 1](https://plugins.calibre-ebook.com/)

### P-ADD — Additional indexed extensions

| ID | Capability |
| --- | --- |
| P-ADD-01 | Manage Series — GUI to organize selected books into a series |
| P-ADD-02 | Import List — import book lists from CSV, clipboard or the web |
| P-ADD-03 | Extract ISBN — identify ISBN in book text |
| P-ADD-04 | Modify ePub — perform additional EPUB cleanup without conversion |
| P-ADD-05 | Markdown — convert between Markdown files and EPUB |
| P-ADD-06 | Moon+ Reader Annotations Importer — ingest exported notes/highlights |
| P-ADD-07 | Integrity Analysis — analyze library integrity |
| P-ADD-08 | FTS+ — enhanced full-text search |
| P-ADD-09 | Extract People Other Metadata — extract data into custom columns |
| P-ADD-10 | Extract RIS Citations — derive bibliographic metadata from RIS |
| P-ADD-11 | Extended Book Details — alternate details panel |
| P-ADD-12 | Favourites Menu — configurable compact toolbar menu |
| P-ADD-13 | Fetch Audio Meta — update metadata from audio files |
| P-ADD-14 | ISFDB3 — obtain science fiction database metadata and covers |
| P-ADD-15 | LubimyCzytac — obtain metadata and covers |
| P-ADD-16 | Moly_hu — obtain metadata and covers |
| P-ADD-17 | Manage Sony x50 Reader Book List — manage compatible device lists |
| P-ADD-18 | Ex Libris — insert a bookplate into EPUB |

References: [source 1](https://plugins.calibre-ebook.com/)

<a id="boundaries"></a>
## Boundaries and non-native capabilities

| Capability | Status |
| --- | --- |
| Official Android/iOS native reader | Not supplied by Calibre; browser reading is native |
| Android Auto or Wear OS companion | Not supplied |
| Managed cloud library hosting or generic cloud synchronization | Not supplied; self-hosted Content Server is native |
| Universal external-reader progress synchronization | Not supplied; KOReader protocol is native |
| Hardcover metadata or list synchronization | Third-party plugins |
| Goodreads shelf synchronization | Third-party plugin |
| Advanced duplicate resolution | Third-party Find Duplicates; basic import-time matching is native |
| Batch word/page estimation | Count Pages plugin; native viewer progress and embedded paper-page mapping are distinct |
| Merge multiple independent EPUB books into anthology | EpubMerge plugin; native editor merges internal files |
| Split one EPUB into separate library books | EpubSplit plugin; native editor splits internal HTML |
| General-purpose OCR | Not supplied |
| DRM removal | Not native; separately distributed third-party extensions exist |
| MP3/M4A audiobook synthesis | Third-party TTS to MP3; synchronized EPUB narration is native |
| Dedicated reading-goal and achievement workflows | Third-party extensions; viewer statistics and custom columns are native |
| Social reading network | Not supplied |
| Search across all separate physical libraries simultaneously | Not supported by ordinary native search |
| WYSIWYG authoring like a word processor | Not supplied; source editing and live preview are native |
| Full collaborative authoring/version control | Not supplied; local checkpoints and comparison are native |
| Calibre-Web | Separate application, not a bundled feature or ordinary Calibre plugin |

<a id="sources"></a>
## Sources and audit notes

- [Release history](https://calibre-ebook.com/whats-new) — current release and recent feature changes.
- [Calibre 9.19 online manual](https://manual.calibre-ebook.com/) — official reference.
- [Calibre source repository](https://github.com/kovidgoyal/calibre) — for a future source-level audit.
- [Official third-party plugin index](https://plugins.calibre-ebook.com/) — live catalog of separately installed extensions, with version, platform and minimum Calibre version.
- [Plugin API](https://manual.calibre-ebook.com/plugins.html) — native extension framework.
- [Full template function reference](https://manual.calibre-ebook.com/generated/en/template_ref.html) — granular functions.
- [Conversion command options](https://manual.calibre-ebook.com/generated/en/ebook-convert.html) — granular conversion options.

### Important limitations and decisions

- No installation was executed and no source-code enumeration of every menu, preference, device driver or plugin was performed. Do not treat the inventory as a proof of exhaustive parity.
- Section 5 is a selected set of individually identified plugins, rather than the entire live index or an exhaustive inventory of each plugin’s internal features. Plugin descriptions were paraphrased from the official index; current compatibility and external service functionality were not tested.
- Device-dependent, online-service-dependent and local-component-dependent features are separated by practical dependency rather than internal architecture. Native self-hosted server administration is standalone, while actual browser/client workflows are grouped under other dependencies. Local grammar and neural speech require initial resource downloads but not an ongoing external service.
- The earlier chat inventory was refined: native reading progress and paper-page display are explicitly distinguished from Count Pages plugin functionality; unverified GPU-acceleration claims for local grammar rewriting are omitted.
- The list is not a prescribed implementation order within each priority tier. A Passalibre roadmap requires separate product and engineering decisions.
