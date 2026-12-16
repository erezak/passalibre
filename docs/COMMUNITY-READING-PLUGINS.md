# Community reading plugins

Source builds support independently distributed reading adapters. Open **Plugins**, turn on community plugins, and install an adapter from its JSON file. Review the publisher key, destination, events, and fields before enabling it. Turning the global switch off pauses all community adapters and discards their in-memory delivery queues.

## Package format

The file is a JSON object with three base64 fields. Use canonical padded base64.

| Field | Decoded contents |
| --- | --- |
| `publicKey` | Ed25519 public key in DER SPKI format |
| `payload` | UTF-8 JSON payload described below |
| `signature` | Ed25519 signature of the exact payload bytes |

The publisher fingerprint is SHA-256 of the DER SPKI key. The publisher key and payload ID identify the installation. Sign updates with the same key and use the same ID. Installing an update with expanded permissions disables the adapter until the user approves them. Share the public-key fingerprint through the same channel where users establish your identity. Keep the private key out of distributed files and repositories.

```json
{
  "version": 1,
  "id": "reading-example",
  "name": "Reading Example",
  "release": "1.0.0",
  "endpoint": "https://example.com/events",
  "events": ["status-changed"],
  "fields": ["identifiers", "status"],
  "wasm": "<base64 WebAssembly bytes>"
}
```

Supported events are `book-opened` for successful opens in the built-in EPUB reader and `status-changed` for changes to a book's reading status. Statuses are `want-to-read`, `reading`, `finished`, or `null`. Supported fields are `title`, `authors`, `identifiers`, `status`, and `lastReadAt`. Identifiers are an array of `{type, value}` objects. The last opened time, when present, is an ISO timestamp. With the status grant, the event also carries `previousStatus`. Each event contains `version`, `kind`, and a `book` object containing only the approved fields. Plugins start receiving live events after enablement.

## WebAssembly interface

The module imports a two-page memory as `passalibre.memory` with a maximum of two pages. Export `reading_event(i32) -> i32`. The input is UTF-8 JSON written at offset 0. The argument gives its byte length. Return 0 to skip the event, or write UTF-8 JSON at offset 65536 and return its byte length. Both the input and the output must fit within 32768 bytes. Each invocation starts with a fresh instance and has a one-second deadline. The runner accepts only the memory import and rejects private memories and tables.

This WebAssembly text module forwards the approved event unchanged. Compile it to WebAssembly with a tool such as `wat2wasm`.

```wat
(module
  (import "passalibre" "memory" (memory 2 2))
  (func (export "reading_event") (param $length i32) (result i32)
    (memory.copy (i32.const 65536) (i32.const 0) (local.get $length))
    (local.get $length)))
```

To package it, put the compiled module's base64 bytes in `payload.json`. Use Node's crypto API to sign the file. Use the same private key for future releases.

```js
const { readFileSync, writeFileSync } = require('node:fs')
const { createPublicKey, sign } = require('node:crypto')
const privateKey = readFileSync('publisher-private.pem')
const payload = readFileSync('payload.json')
writeFileSync('reading-example.passalibre-plugin.json', JSON.stringify({
  publicKey: createPublicKey(privateKey).export({ type: 'spki', format: 'der' }).toString('base64'),
  payload: payload.toString('base64'),
  signature: sign(null, payload, privateKey).toString('base64'),
}))
```

## Delivery

Passalibre sends the resulting JSON as a POST to the approved URL. It uses public IPv4 addresses and requires the configured proxy policy to allow a direct connection. The endpoint uses HTTPS on the default port, and requests do not follow redirects. Service responses stay outside the adapter. Delivery is best effort, with a bounded queue in memory. The interface currently covers outbound events and does not expose authenticated accounts, history backfill, or writes to the local library.
