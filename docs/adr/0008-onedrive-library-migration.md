# OneDrive library migration

The desktop reads a user-selected personal OneDrive folder through Microsoft Graph and detects Calibre by a top-level catalog. The local SQLite database remains local. Use delegated reads for import and delegated app-folder writes for the destination. Cloud file bytes are content-addressed and verified by SHA-256 readback. Publish a versioned JSON catalog after all referenced bytes have been verified. Preserve different file versions and alternate metadata from exact matches.

A later sync design can build on the cloud catalog and immutable objects. The migration publishes a snapshot and does not establish synchronization between catalogs.
