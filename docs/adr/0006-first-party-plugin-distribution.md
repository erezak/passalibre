# ADR 0006 · First-party plugin distribution

Status: accepted for Preview 2.

Preview 2 installs Hardcover, Android Folder Sync and Booklane as optional first-party plugins. The desktop build generates the modules and the exact size and SHA-256 pins for each package. The release workflow checks that all three desktop builds produce the same package bytes and that GitHub uploads those bytes to the matching release tag.

The build-pinned catalog defines the supported plugin IDs, modules and release. Installing a downloaded file or using the in-app catalog requires a match to the embedded pins. Passalibre rechecks the package before loading it from the desktop profile. Plugin modules are trusted first-party code with access to approved host modules and Node.js dependencies. Building each package alongside the app avoids introducing a separate distribution trust root or compatibility negotiation.

Each enabled integration is available through its existing desktop controls. Community manifests continue to provide declarative themes and commands under [ADR 0002](0002-extensions.md).

## Preview 5 themes

Copper & Paper and Lamp-lit Library use the same versioned plugin catalog, size and SHA-256 pins, and cross-platform release verification as the integration modules. Their packages carry validated declarative manifests and local theme assets. The loader reserves the old example IDs so the official packages preserve saved theme selections and provide a single installation path. Existing user extension files stay in place. When the selected official theme is unavailable, the renderer uses Parchment until the selected theme becomes available or the user chooses another theme.

## Preview 6 community manifest handling

The community extension loader applies its usual duplicate-ID behavior to manually installed theme copies that share an ID with an enabled official plugin. Users can remove an older copy themselves. Passalibre reads existing community extension folders. Users create that folder manually when adding community manifests. Preview 6 updates the Lamp-lit Library package and keeps the Preview 5 pins for the other four plugins.
