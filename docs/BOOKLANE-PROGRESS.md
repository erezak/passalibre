# Booklane reading progress interchange

This document describes the desktop implementation of the first Booklane integration. The Passalibre plugin exchanges reading sections with any Booklane Android build that implements this contract.

## Version 1 file

Use UTF-8 JSON with the extension `.booklane-progress`. Limit the file to 131,072 bytes and the array to 500 positions. A desktop export of a single location for the [Evergreen Door example](../examples/books/the-evergreen-door.epub) looks like this.

```json
{
  "format": "booklane-reading-progress",
  "version": 1,
  "positions": [
    {
      "sha256": "aa068175c3fbf9f4160513a46f04afe9f451bf631c4af6a243576ea0fc55c2c0",
      "section": 0
    }
  ]
}
```

- `sha256` is the 64-character lowercase hexadecimal SHA-256 of the complete original EPUB byte stream. Hash the stored file before unpacking or changing it. The same bytes can have different filenames in the two apps.
- `section` is an integer from 0 through 9,999. It is the zero-based ordinal among the readable positions in the EPUB package spine as defined below.
- Include at most one position per hash. Input with duplicate hashes, invalid required fields, or an unsupported format or version is rejected. Unknown fields may be ignored. Writers should emit the fields shown above.
- The file contains no EPUB bytes, titles, local paths, catalog IDs, device identifiers, timestamps, or within-section offsets. Hashes can identify ebooks to someone with the same file, so share the export with its intended recipient.

## Map the reading section

1. Read the EPUB package selected by `META-INF/container.xml`. Walk the OPF `spine/itemref` elements in document order.
2. Skip entries with `linear="no"` and entries whose manifest item is missing or whose media type is neither `application/xhtml+xml` nor `text/html`.
3. Resolve the manifest item's `href` against the directory of the OPF. Strip the query and fragment, percent-decode it once and normalize POSIX dot segments. Skip invalid references, absolute paths, references escaping the archive and paths without a matching ZIP entry.
4. Number the remaining entries from zero. Keep repeated entries in their spine order. If Booklane's saved locator cannot distinguish repeated occurrences or otherwise cannot map to one section, omit that position on export.

Passalibre reads the target section and verifies the EPUB hash before considering a match. A missing, changed, unreadable, trashed or ambiguous edition is reported as unavailable. When Booklane imports a position, resolve it to the start of the corresponding section in its reader. A matching local section retains its more precise local location.

## Android implementation

- Add explicit open and export actions using the Android document picker. Use the extension above and `application/json` when creating the file. Some document providers classify unfamiliar extensions as generic files. Support opening those files and validate their contents before use.
- On export, resolve each saved reading locator to the filtered spine, then write the position indexed by the SHA-256 of that exact EPUB. Leave an unmappable locator out of the file.
- On import, match the hash only to an available local EPUB. Preview incoming and existing sections before writing. Preselect positions for unread books if desired. Leave different local positions unselected by default. Applying a chosen section should preserve local progress for every unselected book.
- Verify the round trip by loading the same example EPUB bytes in both apps, importing the example position above, exporting a different section from a multi-section EPUB and checking that the other reader opens it. Include a same-title modified EPUB and a same-section position with a precise local offset as regression cases.

The desktop plugin uses local files. A future library sync can transfer EPUB bytes and use the same edition identity without changing v1 progress files. Pairing, a transport for transferring books and richer locators warrant separate design decisions.
