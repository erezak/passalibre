# Migrate a library to OneDrive

Available in source builds containing the OneDrive migration feature. This is a one-time migration that combines a folder from personal OneDrive and the active local Passalibre catalog. It produces a verified cloud collection in the Passalibre application folder. Opening that cloud collection as an active library, restoring it on another computer, and ongoing sync are separate work.

1. If the source is managed by Calibre, close Calibre and confirm all changes have reached OneDrive.
2. In Passalibre, open **Settings → OneDrive library… → Sign in to OneDrive**.
3. Under **Select OneDrive folder**, open the folder you want and choose **Select this folder**. The dialog closes and the scan continues in the background. Click the OneDrive summary in the status bar to view progress or review the completed scan. Passalibre scans subfolders and detects a Calibre catalog at the selected folder's top level.
4. **Review the merge** shows the file counts, exclusions, and titles shared by the two collections. Choose **Copy and verify** to start transferring.
5. The destination is **Apps → Passalibre → Library** in OneDrive when the registration's display name is Passalibre. The migration writes a verified JSON catalog and stores the original book and cover bytes under **Files**. Exact book byte matches share a stored file, and matching catalog entries retain alternate metadata. Different editions are preserved.

The selected source folder and the local library are read-only during migration. Transfers are verified by downloading and hashing the new content before publishing the catalog. A failed or interrupted transfer can leave staged files in OneDrive. A subsequent attempt reuses matching verified files. The app keeps only one temporary downloaded file per transfer and supports book files up to 4 GiB. Large libraries can take time and use OneDrive quota for the separate copy. For a Calibre source, the migration preserves catalog fields supported by Passalibre, covers, and existing format associations. For ordinary folders, entries use their filenames as titles.

## Microsoft application registration

Register a desktop public client named **Passalibre** that supports personal Microsoft accounts. Add `http://localhost/oauth/onedrive` as a **Mobile and desktop applications** redirect URI. Passalibre uses the system browser, PKCE, and a random loopback port. Configure delegated Microsoft Graph permissions `Files.Read` and `Files.ReadWrite.AppFolder`. The app also requests `offline_access` so long-running transfers can renew access during the session.

Passalibre uses the project’s Microsoft application registration by default. To test with a separate registration, set `PASSALIBRE_ONEDRIVE_CLIENT_ID` to its **Application (client) ID** before launching Passalibre. The ID is public. This desktop flow uses no client secret. Tokens stay in memory and are cleared on disconnect or successful migration. `Files.Read` permits reading the account's files. Passalibre scans the user-selected folder, and writes only to the app folder. To revoke the service grant later, use your Microsoft account permissions page.
