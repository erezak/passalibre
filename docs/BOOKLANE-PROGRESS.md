# Booklane reading progress interchange

This document describes the desktop implementation of the first Booklane integration. The Passalibre plugin exchanges reading sections with any Booklane Android build that implements this contract.

## Version 2 file

Use UTF-8 JSON with the extension `.booklane-progress`. Limit the file to 1,048,576 bytes and the array to 500 positions. A position for the bundled [Evergreen Door example](../examples/books/the-evergreen-door.epub) looks like this.

```json
{
  "format": "booklane-reading-progress",
  "version": 2,
  "positions": [
    {
      "sha256": "aa068175c3fbf9f4160513a46f04afe9f451bf631c4af6a243576ea0fc55c2c0",
      "section": 0,
      "sectionSha256": "e785e065a7227e6df0d86f7327045b2ee6c75dde7ff0446995cf2fb64a1cb167",
      "book": {
        "title": "The Evergreen Door",
        "authors": [
          "Ada Grove"
        ]
      }
    }
  ]
}
```

- `sha256` is required. Use lowercase hexadecimal SHA-256 of the complete original EPUB byte stream.
- `section` is required. It is an integer from 0 through 9,999 and uses the filtered spine defined below.
- `sectionSha256` is the lowercase hexadecimal SHA-256 of the selected XHTML or HTML ZIP entry's uncompressed bytes. Hash the entry as stored, including any byte-order mark and line endings. Text parsing or normalization is unnecessary. Omitting this field limits section placement to exact EPUB files.
- `book` is optional. Fields are `title`, `authors` (array), `isbn` (array), `edition` (label), `publisher`, and `publicationYear` (four digits). Cap strings at 500 characters and arrays at 50 elements. Omit unavailable fields instead of guessing.
- Include at most one position per EPUB hash. Invalid required fields, duplicate hashes, and unsupported versions are rejected. Readers can ignore unknown fields. Version 1 files are still accepted and use only `sha256` and `section`.
- An export contains available book identifiers, titles, authors, edition details, edition hashes and section locations. Share it with the intended recipient.

## Match a book and its section

1. Match any checksum-valid ISBN. Compare ISBN-10 and its ISBN-13 equivalent as the same identifier.
2. Match normalized title and all normalized authors together with the same edition label, or the same publisher and publication year. Names and labels use Unicode NFKC, lowercase, collapsed whitespace and exact comparison. Author order and duplicate names do not matter. Two explicitly different edition labels prevent a match at this tier. Passalibre takes explicit edition labels from an `edition` identifier.
3. Match the complete EPUB's SHA-256.

Use the strongest tier with candidates. Lower tiers can narrow ties within that set. Skip matches that remain ambiguous. If multiple incoming bookmarks refer to the same local book, skip those competing positions.

If EPUB hashes match, check the section at the incoming ordinal. If the incoming bookmark supplies `sectionSha256`, verify it as well. For different EPUB bytes, search the filtered spine for a unique readable section with that `sectionSha256`. Never reuse the source ordinal for a different file. Passalibre skips sections with missing or repeated fingerprints and bounds remapping to 500 sections and 32 MiB of section data. A rewritten chapter may have a different fingerprint even when the prose is unchanged.

## Map the reading section

1. Read the EPUB package selected by `META-INF/container.xml`. Walk the OPF `spine/itemref` elements in document order.
2. Skip entries with `linear="no"` and entries whose manifest item is missing or whose media type is neither `application/xhtml+xml` nor `text/html`.
3. Resolve the manifest item's `href` against the directory of the OPF. Strip the query and fragment, percent-decode it once and normalize POSIX dot segments. Skip invalid references, absolute paths, references escaping the archive and paths without a matching ZIP entry.
4. Number the remaining entries from zero. Keep repeated entries in their spine order. If Booklane's saved locator cannot distinguish repeated occurrences or otherwise cannot map to one section, omit that position on export.

Passalibre rechecks the local EPUB's actual bytes and readable section before applying. When Booklane imports a position, open at the start of the resolved section. A matching local section retains its more precise position.

## Android implementation

- Add explicit open and export actions using the Android document picker. Use the extension above and `application/json` when creating the file. Some document providers classify unfamiliar extensions as generic files. Support opening those files and validate their contents before use.
- On export, resolve each saved reading locator to the filtered spine, then write the EPUB hash, current section ordinal, raw section hash and available identity fields. Leave an unmappable locator out of the file.
- On import, apply the matching priority above to available local EPUBs. Preview incoming and existing sections before writing. Preselect positions for unread books if desired. Leave different local positions unselected by default. Applying a chosen section should preserve local progress for every unselected book.
- Verify the round trip by loading the same example EPUB bytes in both apps, importing the example position above, exporting a different section from a multi-section EPUB and checking that the other reader opens it. Include a same-title modified EPUB and a same-section position with a precise local offset as regression cases.

The desktop plugin uses local files. A future library sync can transfer EPUB bytes and use the same edition identity without changing the progress format. Pairing, a transport for transferring books and richer locators warrant separate design decisions.
