# ADR 0003 · Persist tabs in the desktop profile

Status: accepted for Slice 2.

Workspace tabs are presentation state. Keep them in versioned storage scoped to the desktop renderer origin. The catalog and its on-disk format remain the source of truth for books. Workspace storage failure leaves the app usable for the current session.

All Books is tab zero. Its position and identity are maintained when loading saved state and changing tabs. Secondary tabs keep their search and selection. Scroll coordinates are captured separately from render state, restored after matching search results render, and saved with the session.

A renderer profile or origin change resets the workspace unless the settings are migrated. Keeping this state in SQLite would make it portable with the catalog and require a new IPC and storage contract. Portability of workspace layouts can be reconsidered separately from portability of books.
