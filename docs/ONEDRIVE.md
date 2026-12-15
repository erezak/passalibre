# OneDrive plugin

OneDrive is an optional official plugin. Source builds that include support can install it under **Plugins → OneDrive → Install**. A matching package can also be installed from a file. Version 2 supplies its own workspace view, status-bar progress, and desktop actions. An existing v1 install shows **Update** in a compatible source build, with its saved sign-in and copy history available after the update.

## Copy to the local library

1. If Calibre manages the source, close Calibre and let OneDrive finish uploading its changes.
2. Open the OneDrive plugin and sign in to your personal Microsoft account. Passalibre saves the encrypted refresh grant using your system credential store. **Disconnect OneDrive** clears the saved sign-in.
3. Select a OneDrive folder. The dialog closes and scans in the background.
4. Open the OneDrive summary on the status bar, review the results, and choose **Copy**. EPUB and PDF files of up to 512 MiB are added to the configured local library under their managed author and title folders. A Calibre catalog supplies metadata when present. Exact matches reuse the existing file.
5. The status bar opens live progress, the current file, and the last result. The plugin keeps recent copy history for the signed-in drive. If Passalibre closes mid-copy, reopen the plugin and choose **Resume copy**. Completed files are checkpointed, and a file interrupted during import can safely be retried. The failure list shows each affected file, its stage, and the reason. Resume a partial copy after updating the plugin to get more specific diagnoses for previously failed files.

Passalibre can import EPUBs with a padded or UTF-8 BOM-prefixed internal type marker if the container and package pass validation. Resume a partial copy to retry previously rejected files.

## Back up to OneDrive

Choose **Back up local library to OneDrive**. On first use, Microsoft asks for separate permission to write to Passalibre's own OneDrive app folder. The plugin stores active EPUB and PDF files, their cover images, and the supported catalog metadata in **Apps → Passalibre → Library**. It verifies files by SHA-256 readback before writing a versioned catalog manifest. The backup is a snapshot and excludes Trash, workspace settings, credentials, and exact reading positions. Restoring the cloud manifest directly in Passalibre is outside this version.

## Microsoft application registration

Passalibre uses its public project client ID by default. To test with your own personal-account desktop registration, allow the redirect `http://localhost/oauth/onedrive` under **Mobile and desktop applications**, add delegated `Files.Read` and `Files.ReadWrite.AppFolder`, and set `PASSALIBRE_ONEDRIVE_CLIENT_ID` to the public application ID. No client secret is required. The app requests file read access for import and adds app-folder write access only for backup.
