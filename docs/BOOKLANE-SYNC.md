# Booklane library sync

Passalibre drives the preview and apply workflow. Booklane for Android exposes a temporary local session after the user chooses **Allow desktop sync**. The Android app supplies its own EPUB catalog, serves EPUB bytes and reads or writes progress through its native library. It does not ask the user to choose a folder. The existing [progress file exchange](BOOKLANE-PROGRESS.md) remains available.

## Desktop workflow

Install **Booklane** from [Plugins in the library toolbar](USER-GUIDE.md#install-optional-plugins), then choose **Sync with Booklane…** in the library toolbar. Choose the focused book, the books checked using **Select books**, or **Entire library**. A scoped run can send a missing EPUB to Booklane or attach a matching EPUB to a scoped desktop record with no EPUB. **Entire library** also finds Booklane-only books. Uncheck any proposed file copies to sync fewer books. Choose the direction explicitly for each reading position to apply.

All matches are EPUB editions. Use valid ISBN first, then normalized title and authors with edition label or publisher and year, then SHA-256. Lower tiers may narrow ambiguity in a higher tier. Passalibre considers unselected desktop entries during matching. It skips ambiguous matches and EPUBs retained in desktop Trash. A matched book with a different EPUB on each side keeps both files. It can still exchange progress by a unique section fingerprint. New EPUBs enter the local app through its ordinary importer. Sync neither deletes books nor replaces active EPUB files.

Passalibre limits a desktop catalog scan to 50,000 active records, Booklane’s advertised library to 5,000 EPUBs, and a preview to 5,000 file copies. The current multi-select limit is 500. A single EPUB may be up to 512 MiB. Apply rechecks both sides, skips failed items and reports partial results. Create a fresh preview before retrying.

## Wi-Fi session

In Booklane choose **Settings → Passalibre sync → Wi-Fi → Allow desktop
sync**. Passalibre searches the local network for Booklane automatically.
Select the phone, or enter the displayed IPv4 address and port if discovery
fails. Choose **Pair with phone**, then enter the six digits displayed on the
desktop into the confirmation dialog on the phone. Only approve a connection
you initiated. Back on the desktop, choose **I confirmed on my phone**, then
preview and apply as usual. This requires neither ADB nor
developer options.

Discovery advertises the service and port, not credentials. The six digits
authenticate the HTTPS connection via a two-nonce commitment and explicit
phone confirmation; they are not the bearer token. The token stays in memory,
and each later connection checks the pinned certificate before sending it.
Sessions expire after 15 minutes. Use **Stop** on the phone to end the session.
For Wi-Fi, use Passalibre Preview 4 or later with its matching Booklane plugin
and a Booklane Android build that offers Wi-Fi sync. Open **Plugins** in
Passalibre and choose **Install** for Booklane. If building Passalibre from
source, you can use **Install from file…** with the matching package generated
at `release/plugins/booklane.passalibre-plugin.json`.

## USB session

Passalibre uses Android SDK Platform-Tools and a single authorized USB device. The desktop binds a temporary ADB forward using that device’s transport ID and an OS-assigned port. Requests go to desktop `127.0.0.1:<assigned port>`; the ADB forward connects to Android `127.0.0.1:39483`. Passalibre removes its forward when preview or apply finishes. A changed USB transport requires a new preview.

Booklane creates a cryptographically random, 16-byte pairing code and displays its 32 lowercase hexadecimal characters. Accept it as `Authorization: Bearer <code>` on every request. Keep it in memory and reset it when the user stops or the foreground session expires. Accept requests only while the user has enabled that session. Bind only to Android loopback, validate the entire token, and never log the token. Passalibre keeps the code in memory for the pending preview, for up to ten minutes. The Desktop sends HTTP requests directly through ADB.

## Protocol version 1

| Request | Success | Purpose |
| --- | --- | --- |
| `GET /v1/library` | `200` with UTF-8 JSON | Return the authorized app’s actual current EPUB inventory and progress. |
| `GET /v1/books/{id}/epub` | `200` with the EPUB body | Send an EPUB only when `If-Match: "<sha256>"` matches the currently stored file. Set exact `Content-Length` and use `application/epub+zip`. |
| `PUT /v1/books/{sha256}/epub` | `200`, `201`, or `204` | Receive raw `application/epub+zip` with exact `Content-Length`. Stage, verify the hash and file type, then import through Booklane’s normal library path. Treat an existing identical EPUB as a successful no-op. Preserve existing files. Publish atomically and clean up incomplete data. |
| `PUT /v1/books/{id}/progress` | `200`, `201`, or `204` | Compare the target file and saved progress to the request expectations, then apply the resolved section through Booklane’s progress repository. |

Use short or empty responses for writes. Reject unauthorized requests with `401` or `403`, stale hashes or progress with `409` or `412`, missing books with `404`, and oversized input with `413`. Error bodies are optional. The desktop does not follow redirects. Bound both HTTP requests and EPUB archive work.

The library response is at most 8 MiB. A record includes a stable opaque Android library ID, complete original EPUB hash, file length in bytes, identity metadata and its saved section or `null`.

```json
{
  "version": 1,
  "books": [
    {
      "id": "local-book-42",
      "sha256": "aa068175c3fbf9f4160513a46f04afe9f451bf631c4af6a243576ea0fc55c2c0",
      "byteLength": 2194,
      "book": {
        "title": "The Evergreen Door",
        "authors": ["Ada Grove"]
      },
      "progress": {
        "section": 0,
        "sectionSha256": "e785e065a7227e6df0d86f7327045b2ee6c75dde7ff0446995cf2fb64a1cb167"
      }
    }
  ]
}
```

IDs contain only ASCII letters, digits, underscores and hyphens, with a maximum of 128 characters. Each ID occurs at most once per response. Digests are lowercase hexadecimal SHA-256. The `book` object follows the [identity fields and limits](BOOKLANE-PROGRESS.md#version-2-file), with a non-empty title required. List only readable local EPUBs within the transfer limit. Report file sizes and hashes for the exact bytes available to the endpoint.

A progress write contains `expectedSha256`, `expectedProgress` (the previously advertised object or `null`), `sourceSha256`, and `progress` (the incoming section and fingerprint). Compare the target’s current file fingerprint and saved progress at commit. Preserve the target’s precise locator when the resolved section matches it. If the source and target EPUB hashes are identical, verify the ordinal and fingerprint. Otherwise find a unique readable section with those raw XHTML or HTML bytes. Use the existing [filtered-spine rules](BOOKLANE-PROGRESS.md#map-the-reading-section) and refuse scans over 500 sections, 1 MiB per section, or 32 MiB of section data. If a position cannot be mapped or changed since preview, return a conflict and keep its current value.

The Android implementation and physical-device verification are required to exercise the real USB round trip. Passalibre’s automated suite tests the protocol against a simulated Booklane peer and its real desktop catalog.
