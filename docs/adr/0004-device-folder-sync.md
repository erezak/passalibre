# 0004 · Device folder sync and reader integrations

## Decision

Ship Android Folder Sync as an included first-party plugin. Users run it explicitly from Settings. One desktop exchange folder is paired with one folder in Android shared storage for each preview. Relative paths and EPUB/PDF contents determine which files to copy. Subfolders are always included. The first version copies missing files in either direction, skips differing files at the same path, and leaves catalog changes and deletions to the user.

Keep the comparison independent of the Android transport. Use the official Android SDK Platform-Tools executable selected in a native picker for the first transport. ADB makes direct USB transfer possible without an Android companion app or native desktop dependencies, but USB debugging is a significant setup cost. MTP or a narrower Android companion connection is a candidate for a future everyday workflow. See [Android Debug Bridge](https://developer.android.com/tools/adb#Enabling) and [SDK Platform-Tools](https://developer.android.com/tools/releases/platform-tools).

Model Booklane integration as a separate included plugin when its device-side interface is available. That integration can pair with Booklane and address library records, stable publication identity and reading progress. Establish the protocol and position conflict rules jointly with Booklane. Ordinary folder transfers remain usable on devices with any reader.

## Workflow reference

Calibre's [desktop manual](https://manual.calibre-ebook.com/gui.html#device) describes separate sends from the catalog, transfers back to the library from the device view, and treating a mounted folder as a device. It supports [USB Media Transfer (MTP) on Android](https://manual.calibre-ebook.com/faq.html#how-do-i-use-calibre-with-my-android-phone-tablet-or-kindle-fire). Its [Content server reader](https://manual.calibre-ebook.com/server.html#the-book-viewer) handles reading-position sync across devices. These workflows inform the product and plugin boundaries.

## Recovery

The desktop writes a completed staged copy by linking it to a free name. Android verifies a staged upload and creates the destination with the system shell's exclusive regular-file creation. A device failure during the final local write can leave an incomplete destination. A subsequent preview reports that path as a conflict. Interrupted cleanup can also leave a hidden `.passalibre-sync-*` staging folder. The user can inspect and remove leftovers explicitly. Sync never propagates deletes. A missing file may be copied back from the other side.
