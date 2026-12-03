# ADR 0002 · Versioned extensions

Status: accepted for the first MVP slice.

Bundled EPUB support, bundled themes, and community contributions use versioned manifests. The host checks compatibility, validates each manifest, and registers its contributions at startup. A bad manifest produces an error entry while the rest of the registry keeps working. Removing the manifest deactivates it at the next startup. A missing saved theme selection falls back to Parchment.

EPUB is the first bundled format handler. Third-party theme and command manifests describe data and actions from a fixed vocabulary. The command example proves independent discovery and activation without a source change. Arbitrary third-party executable extensions require a separate runtime and trust design and are deferred beyond this slice.

## Included metadata providers

Passalibre ships Hardcover in a fixed desktop-process registry. The provider contract accepts a validated ISBN or title/author query and returns catalog suggestions. The shared network layer owns proxy routing, request serialization, and the connection lifecycle. The renderer receives suggestion data and a boolean connection status. Community manifests retain their existing version and cannot register an executable provider.

Personal API tokens are session-only in this slice. Persistent credentials would require an explicit cross-platform secure storage decision. The initial contract exposes read-only metadata lookup, with local changes applied through the existing review dialog.

## Distribution policy

First-party plugins that benefit from sharing Passalibre’s release cycle can ship in the app and be tested with it. Each plugin owns its provider code and integration settings. Network integrations such as Hardcover require explicit opt-in and run on user action.

Separate distribution may suit community or specialist plugins and integrations that need independent releases. Before Passalibre supports separately distributed executable plugins, it needs enforceable source verification, permission limits, and version compatibility checks. The existing declarative manifest format remains the supported community distribution path.
