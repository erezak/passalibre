# <img src="resources/branding/icon.png" width="42" alt=""> Passalibre

**A bookshelf worth browsing, with the tools to make it yours.**

Passalibre is a local-first desktop ebook library from Booklane Labs. It’s free and open source, and it’s for readers who keep their own EPUB collections and want to browse by cover, tidy up a catalog, and get back to reading from the same workspace.

[![Desktop CI](https://github.com/erezak/passalibre/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/erezak/passalibre/actions/workflows/ci.yml)

[![Passalibre in Parchment Light, with two rows of illustrated ebook covers and The Orchard Key selected in the details pane](docs/screenshots/library-parchment.webp)](docs/screenshots/library-parchment.webp)

[Explore the screenshot gallery](docs/screenshots/README.md) for the dark library, reading view, and other layouts.

## What you can do

- **Build your library.** Import DRM-free EPUBs individually or from folders, including subfolders. Passalibre keeps managed copies and reuses an active entry when the EPUB bytes match.
- **Make the workspace yours.** Search, filter, and sort your books. Switch between covers and a compact list, or reopen a saved view in a new workspace tab. Choose Parchment (Light) or Evergreen (Dark).
- **Curate your catalog.** Edit details and covers, apply selected metadata changes in bulk, or look up metadata and covers online for a book and choose what to keep.
- **Read and manage your files.** Read EPUB text offline with section navigation and resume, or open EPUB and PDF files in your system’s default apps. Attach a PDF to a book or create a text-only PDF from its EPUB. Export an EPUB with your catalog edits, save original files and metadata, and restore books or individual formats from Trash.

## Get started

Download the [latest release](https://github.com/erezak/passalibre/releases/latest) for macOS, Windows, or Linux. See the [installation guide](docs/INSTALL.md) for supported architectures, checksums, and signing limitations. You can also run it from source or [build a local package](docs/BUILDING.md#package-the-app-locally).

With Node.js 24 and [Corepack](https://github.com/nodejs/corepack) installed, run these commands in a terminal.

```sh
git clone https://github.com/erezak/passalibre.git
cd passalibre
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

1. Choose **+ Import EPUBs** and pick a DRM-free EPUB, or try the bundled [sample book](examples/books/the-evergreen-door.epub).
2. Select a book to see its details. Choose **Book details…**, double-click the book, or press `e` to edit its catalog entry or manage its files.
3. Choose **Read EPUB** in **Book details**, or press `v` with a book containing an active EPUB selected.

See the [user guide](docs/USER-GUIDE.md) for everyday workflows, backup, and proxy settings, and [building from source](docs/BUILDING.md) for setup and testing.

See the [roadmap](docs/ROADMAP.md) for product direction and the [current limitations](docs/LIMITATIONS.md) for supported formats, reading, storage, and distribution boundaries.

Source builds after 0.1.6 include [Library Health](docs/USER-GUIDE.md#library-health). Choose **Health** to check files, compare possible duplicates and review missing covers, metadata and series numbering.

## Local by default

Your catalog and managed book files live on your computer. Browsing, editing, and built-in reading work without an account or internet connection. Optional online lookups send an ISBN or a title and author to the relevant providers. Passalibre keeps original import files in place and stores catalog edits separately from managed book files.

## Make it your own

Open **Plugins** to install the Copper & Paper and Lamp-lit Library themes or add integrations for OneDrive, Hardcover, Google Books, Booklane, and Android Folder Sync.

- **OneDrive** backs up your library in the background and shows file progress in the status bar. Backups can resume after restarting Passalibre. This requires Passalibre 0.1.3 and OneDrive plugin v5. [OneDrive guide](docs/ONEDRIVE.md)
- **Booklane** syncs EPUBs and reading positions with Booklane for Android. Wi-Fi works with Android developer options off when both apps support Wi-Fi sync. [Booklane sync guide](docs/BOOKLANE-SYNC.md)

[Browse the plugin catalog](https://erezak.github.io/passalibre/#plugins) or [read the installation steps](docs/USER-GUIDE.md#install-optional-plugins).

Community extensions can add themes and a small set of library commands, such as focusing or clearing search. Themes can use custom palettes, scoped styles, and local image assets. Extensions use [declarative manifests](docs/EXTENSIONS.md). Passalibre does not run executable community plugins.

## Project

[Roadmap](docs/ROADMAP.md) · [Limitations](docs/LIMITATIONS.md) · [Contributing](CONTRIBUTING.md) · [Governance](GOVERNANCE.md) · [Security policy](SECURITY.md) · [Apache 2.0 license](LICENSE) · [Attribution](docs/ATTRIBUTION.md)
