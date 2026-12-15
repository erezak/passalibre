# OneDrive plugin persistence

OneDrive is a version-pinned official plugin. The host verifies the package and gates its IPC entry points on installation and enablement. Use Electron's secure storage for the refresh grant and a separate per-profile journal for copy plans and outcomes.

A copy is bound to the authenticated drive and resumes at file boundaries. The catalog's byte deduplication handles interruption between library commit and a successful journal write. The status surface shows file failures by stage and uses sanitized reasons.

Keep local import read-only in OneDrive. A separate backup action requests app-folder write consent and publishes a verified snapshot of the active collection. Backup storage and local import use separate flows.
