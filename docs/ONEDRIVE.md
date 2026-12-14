# Migrate a library to OneDrive

Passalibre copies ebook files from a personal OneDrive folder into your active local library.

1. If Calibre manages the source, close Calibre and let OneDrive finish uploading its changes.
2. Open **Settings → OneDrive library… → Sign in to OneDrive**.
3. Open the source folder and choose **Select this folder**. The dialog closes and the scan continues in the background.
4. Click the OneDrive summary in the status bar, review the results, and choose **Copy**. The dialog closes again, and the status bar shows copy progress. Click it for details or results. Passalibre imports EPUB and PDF files of up to 512 MiB into its managed author and title subfolders. It reuses exact matches, and displays counts for unsupported or failed files.

When it finds a top-level Calibre catalog, Passalibre uses the catalog's book metadata and groups supported formats under the same book when possible. The source stays on OneDrive. This workflow copies files into the active local catalog and does not upload books.

## Microsoft application registration

Register a desktop public client named **Passalibre** that supports personal Microsoft accounts. Add `http://localhost/oauth/onedrive` as a **Mobile and desktop applications** redirect URI. Passalibre uses the system browser, PKCE, and a random loopback port. Configure delegated Microsoft Graph permission `Files.Read`. The app also requests `offline_access` so long-running transfers can renew access during the session.

Passalibre uses the project’s Microsoft application registration by default. To test with a separate registration, set `PASSALIBRE_ONEDRIVE_CLIENT_ID` to its **Application (client) ID** before launching Passalibre. The ID is public. This desktop flow uses no client secret. Tokens stay in memory and are cleared on disconnect or successful migration. `Files.Read` permits reading the account's files. Passalibre scans the user-selected folder,. To revoke the service grant later, use your Microsoft account permissions page.
