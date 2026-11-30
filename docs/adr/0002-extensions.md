# ADR 0002 · Versioned extensions

Status: accepted for the first MVP slice.

Bundled EPUB support, bundled themes, and community contributions use versioned manifests. The host checks compatibility, validates each manifest, and registers its contributions at startup. A bad manifest produces an error entry while the rest of the registry keeps working. Removing the manifest deactivates it at the next startup. A missing saved theme selection falls back to Parchment.

EPUB is the first bundled format handler. Third-party theme and command manifests describe data and actions from a fixed vocabulary. The command example proves independent discovery and activation without a source change. Arbitrary third-party executable extensions require a separate runtime and trust design and are deferred beyond this slice.
