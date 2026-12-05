# ADR 0006 · First-party plugin distribution

Status: accepted for Preview 2.

Preview 2 installs Hardcover, Android Folder Sync and Booklane as optional first-party plugins. The desktop build generates the modules and the exact size and SHA-256 pins for each package. The release workflow checks that all three desktop builds produce the same package bytes and that GitHub uploads those bytes to the matching release tag.

The build-pinned catalog defines the supported plugin IDs, modules and release. Installing a downloaded file or using the in-app catalog requires a match to the embedded pins. Passalibre rechecks the package before loading it from the desktop profile. Plugin modules are trusted first-party code with access to approved host modules and Node.js dependencies. Building each package alongside the app avoids introducing a separate distribution trust root or compatibility negotiation.

Each enabled integration is available through its existing desktop controls. Community manifests continue to provide declarative themes and commands under [ADR 0002](0002-extensions.md).
