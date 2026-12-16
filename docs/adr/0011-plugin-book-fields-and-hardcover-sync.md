# Plugin book fields and Hardcover sync

Passalibre stores plugin book fields in the local catalog under the installing plugin's identity. Grouping requests name an enabled contribution. The host resolves that contribution to a parameterized catalog query. Themes and other declarative packages can participate without loading code.

Hardcover stores match outcomes and account-scoped sync checkpoints through the catalog. A checkpoint records the linked work and the last observed statuses. On initial reconciliation or concurrent edits Hardcover takes precedence. Remote removal leaves a checkpoint so periodic retries preserve the removal. Trashed local entries still reserve their associated Hardcover IDs.

The plugin runs a serialized reconciliation loop and publishes status through its own workspace view. It verifies remote membership immediately before writes. A network failure leaves work for a later snapshot. Remote writes and local checkpoints span two systems, so retries must establish the current remote status before applying a new mutation.
