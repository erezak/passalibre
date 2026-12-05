# 0005. Desktop-initiated Booklane library sync

Passalibre operates the sync preview and applies changes after user confirmation. Booklane owns its Android library and exposes a short-lived, authenticated service through a USB ADB forward. The desktop uses a random session code displayed by Booklane. Each app publishes incoming EPUBs through its existing managed-library workflow and resolves reading sections using the existing edition and fingerprint rules.

The Booklane interface provides library records and progress directly. A shared-folder scan would not have access to Booklane’s private catalog or reading positions. A USB loopback connection avoids publishing a LAN endpoint and reuses the device trust and tool selection already used by [Android Folder Sync](0004-device-folder-sync.md).

Match in both directions and keep existing EPUBs when both copies are present. Selection scopes restrict changes, while the inventory lookup can still detect unselected duplicates. Entire-library discovery can find books available only in Booklane, and the preview lets readers choose the files and reading positions to apply.

The [protocol](../BOOKLANE-SYNC.md) defines authentication, caps, file validation, the progress precondition and test evidence.
