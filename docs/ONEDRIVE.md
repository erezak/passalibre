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

Choose **Back up local library to OneDrive**. On first use, Microsoft asks for permission to write to Passalibre’s OneDrive app folder. The backup runs in the background. Click **OneDrive backup** in the status bar to see the current file, files verified, and counts of uploaded and reused files.

Select **Pause** to stop after the current file. Use **Resume backup** after pausing, a failure, or restarting Passalibre. The plugin checks the existing files and reuses verified uploads. If an individual upload was interrupted, that file may have to upload again.

Each library has a persistent folder under **Apps → Passalibre → Library**, named `Library-<id>`. Backups preserve `books/<author>/<book>/` with the original filenames and covers. A catalog manifest records the current backup once verification finishes. Backups update changed files in the same folder and leave older, unreferenced files in place. During an interrupted backup, files in that folder can be newer than its catalog. Resume the backup to finish updating it. Trash, workspace settings, credentials, and exact reading positions are excluded. Passalibre currently provides no direct restore for the cloud manifest.

## Microsoft application registration

Passalibre uses its public project client ID by default. To test with your own personal-account desktop registration, allow the redirect `http://localhost/oauth/onedrive` under **Mobile and desktop applications**, add delegated `Files.Read` and `Files.ReadWrite.AppFolder`, and set `PASSALIBRE_ONEDRIVE_CLIENT_ID` to the public application ID. No client secret is required. The app requests file read access for import and adds app-folder write access only for backup.
