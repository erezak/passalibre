# Changelog

## Unreleased

- Added scoped theme stylesheets and local raster assets.
- Preserved cover-grid keyboard focus during pointer scrolling and added packaged desktop verification and performance measurements.
- Added declarative palette overrides and support for themes and commands in the same plugin manifest.
- Virtualized the cover grid and limited catalog responses to 100 books. Added a bounded in-memory cover cache.
- Routed nested build commands through the pinned package manager on clean GitHub runners.
- Added optional workspace tabs with a permanently pinned All Books view, separate search and selection, keyboard navigation, and session restoration.
- Clarified the built-in light and dark theme labels.
- Added an Apache 2.0 license, contributor and governance documentation, and a security policy with a threat model.
- Added native platform build commands, desktop CI, dependency audits and update configuration, and a catalog benchmark suite.

## 0.1.2

- Added Google Books and Hardcover cover providers to the existing cover picker alongside Open Library.

## First MVP slice

- Added local EPUB import, cover display, search, an inspector, and external opening of preserved originals.
- Added built-in themes and declarative extension manifests, with independently installable examples.
- Fixed the sandboxed preload and production renderer startup.
