# 0004 · Device folder sync and reader integrations

## Decision

Ship Android Folder Sync as an included first-party plugin. Users run it explicitly from Settings. The managed library pairs with one folder in Android shared storage for each preview. Android subfolders are scanned. Missing catalog files are sent to the chosen folder and new device files are imported through the library worker. Content and format identify identical files across names. A different file at the intended destination is a conflict. The earlier exchange-folder pairing was replaced so imports and sends act directly on the library.

Keep the comparison independent of the Android transport. Use the official Android SDK Platform-Tools executable selected in a native picker for the first transport. ADB makes direct USB transfer possible without an Android companion app or native desktop dependencies, but USB debugging is a significant setup cost. MTP or a narrower Android companion connection is a candidate for a future everyday workflow. See [Android Debug Bridge](https://developer.android.com/tools/adb#Enabling) and [SDK Platform-Tools](https://developer.android.com/tools/releases/platform-tools).

Booklane integration is a separate included plugin. The desktop starts with a manually exchanged, versioned reading progress file that matches by ISBN, title/author/edition, then exact EPUB bytes. A unique chapter fingerprint verifies placement between different files. See the [wire contract](../BOOKLANE-PROGRESS.md). Verify the Android round trip before choosing a pairing transport for library transfer. Ordinary Android folder transfers remain usable with any reader.

## Workflow reference

Calibre's [desktop manual](https://manual.calibre-ebook.com/gui.html#device) describes separate sends from the catalog, transfers back to the library from the device view, and treating a mounted folder as a device. It supports [USB Media Transfer (MTP) on Android](https://manual.calibre-ebook.com/faq.html#how-do-i-use-calibre-with-my-android-phone-tablet-or-kindle-fire). Its [Content server reader](https://manual.calibre-ebook.com/server.html#the-book-viewer) handles reading-position sync across devices. These workflows inform the product and plugin boundaries.

## Recovery

The desktop stages and verifies downloads before passing them to the catalog importer. The import journal tracks the managed format so an interrupted PDF or EPUB import can be reconciled. Android verifies a staged upload and creates the destination with the system shell's exclusive regular-file creation. A device failure during the final local write can leave an incomplete destination. A subsequent preview reports that path as a conflict. Interrupted cleanup can also leave a hidden `.passalibre-sync-*` staging folder. The user can inspect and remove leftovers explicitly. Sync never propagates deletes. A missing file may be copied back from the other side.
