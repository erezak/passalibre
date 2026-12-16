# Passalibre screenshot gallery

These screenshots show Passalibre 0.1.3 running on Linux with an isolated library of twelve synthetic EPUBs. The books, covers, and reader text were created for this demonstration.

## Parchment (Light)

[![Passalibre in Parchment Light with twelve illustrated ebook covers and The Orchard Key selected](library-parchment.webp)](library-parchment.webp)

## Evergreen (Dark)

[![The same library in Evergreen Dark with green-black panels and light text](library-evergreen.webp)](library-evergreen.webp)

## Book details

[![The Orchard Key in Book details, with its cover, catalog fields, and actions to read, edit, download metadata, and manage files](book-details.webp)](book-details.webp)

## Metadata editor

[![The Edit details form for The Orchard Key with its title, author, and publication fields](edit-metadata.webp)](edit-metadata.webp)

## Workspace tabs and List view

[![Passalibre with All Books, Cover shelf, and Reading desk tabs. Reading desk shows titles and authors in List view.](workspace-tabs.webp)](workspace-tabs.webp)

## Built-in EPUB reader

[![The EPUB reader displaying The brass key, the opening section of The Orchard Key, with section navigation](epub-reader.webp)](epub-reader.webp)

## Bookbinder demo theme

[![The Bookbinder theme uses a warm paper palette, copper controls, and a textured sidebar](community-bookbinder.webp)](community-bookbinder.webp)

The capture script installs Bookbinder through the same declarative extension system available to users. Its sidebar reuses the texture from the Lamp-lit Library plugin.

## Plugin directory

[![Official plugins grouped by purpose in the Plugins dialog](plugins-dialog.webp)](plugins-dialog.webp)

## Reproduce these captures

The [Application screenshots workflow](../../.github/workflows/screenshots.yml) runs Passalibre on a Linux virtual desktop. It builds the app with the locked dependencies and returns the captures as a workflow artifact. The same capture works on Linux with Xvfb, Xauth, Python 3 with Pillow, and DejaVu fonts installed.

From the repository root, run:

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm build
xvfb-run -a -s '-screen 0 1600x1000x24' node docs/screenshots/capture.cjs /tmp/passalibre-captures
```

The command creates a temporary browser profile and library and removes them when it exits. It captures the content of real Electron windows at 1500 × 820 pixels. The workflow converts the captures to WebP losslessly. The gallery uses original demo book content and artwork, the existing Passalibre branding, and the Lamp-lit Library texture.
