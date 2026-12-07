# Install the Passalibre desktop preview

Download the package for your computer from the [v0.1.0-preview.6 GitHub release](https://github.com/erezak/passalibre/releases/tag/v0.1.0-preview.6). The packages include the desktop runtime and can run without a separate Node.js installation.

| Platform | Download | Requirements and verification |
| --- | --- | --- |
| macOS | [Passalibre-macos-arm64.zip](https://github.com/erezak/passalibre/releases/download/v0.1.0-preview.6/Passalibre-macos-arm64.zip) | Apple silicon (ARM64). The runtime requires [macOS 13 Ventura or later](https://www.electronjs.org/blog/electron-44-0#removed-macos-12-support). CI runs the unpacked app on ARM64. |
| Windows | [Passalibre-windows-x64.exe](https://github.com/erezak/passalibre/releases/download/v0.1.0-preview.6/Passalibre-windows-x64.exe) | [Windows 10 or later](https://www.electronjs.org/blog/windows-7-to-8-1-deprecation-notice) on an x64 Intel or AMD processor. CI tests installation and launch on a Windows x64 runner. |
| Linux | [Passalibre-linux-x64.AppImage](https://github.com/erezak/passalibre/releases/download/v0.1.0-preview.6/Passalibre-linux-x64.AppImage) | x86-64 Linux with a graphical desktop and FUSE 2 compatibility for direct launch. CI runs the unpacked AppImage on Ubuntu 24.04 x64. |

## Check the download

Save [SHA256SUMS.txt](https://github.com/erezak/passalibre/releases/download/v0.1.0-preview.6/SHA256SUMS.txt) next to the package. Open a terminal or PowerShell in that folder and run the command for your platform.

| Platform | Command |
| --- | --- |
| macOS | `shasum -a 256 Passalibre-macos-arm64.zip` |
| Windows (PowerShell) | `(Get-FileHash -Algorithm SHA256 .\Passalibre-windows-x64.exe).Hash` |
| Linux | `sha256sum Passalibre-linux-x64.AppImage` |

Compare the entire hash with the entry for your filename in `SHA256SUMS.txt`. Letter case does not matter. If the values differ, stop and download a fresh copy from the release page. A matching checksum confirms that the file matches the published checksum. Publisher identity is verified separately by code signing.

## macOS

Extract the ZIP in Finder, move `Passalibre.app` to Applications, and open it from Finder if your settings allow it. This preview has no Apple Developer ID signature or notarization. Gatekeeper may prevent it from opening. If macOS or your organization blocks the app, leave the protection in place. [Apple's guide to opening apps safely](https://support.apple.com/en-us/102445)

## Windows

Open the downloaded EXE and follow the installer prompts if Windows allows it. Open Passalibre from the Start menu after installation. The installer is unsigned. Microsoft Defender SmartScreen, Smart App Control, or organizational policy may warn or block it. If Windows or your organization blocks the download or installer, leave the protection in place. [Microsoft's guide to app and browser control](https://support.microsoft.com/en-us/windows/security/windows-security/app-browser-control-in-the-windows-security-app)

## Linux

From the folder where you saved the verified AppImage, make it executable and run it as your normal user.

```sh
chmod +x Passalibre-linux-x64.AppImage
./Passalibre-linux-x64.AppImage
```

If the AppImage reports a FUSE error, consult your distribution's documentation for a FUSE 2 compatibility library. Ubuntu 24.04 calls its package `libfuse2t64`. [AppImage FUSE troubleshooting](https://docs.appimage.org/user-guide/troubleshooting/fuse.html)

## Install optional plugins

In Preview 6, choose **Plugins** beside **Settings** in the library toolbar. If upgrading from Preview 5, reinstall **Lamp-lit Library** to get the corrected sidebar. The other four plugins carry over. Newer builds that show **Update** can replace the older theme in one click without changing whether it was enabled. If upgrading from an earlier preview, install the plugins you use from the dialog. See [Install optional plugins](USER-GUIDE.md#install-optional-plugins) for setup and [Remove manually installed theme copies](USER-GUIDE.md#remove-manually-installed-theme-copies) if you previously copied either theme into the extensions folder.

## Updates and help

Passalibre has no automatic updater. For a newer preview, close Passalibre, download and verify the new package from [GitHub Releases](https://github.com/erezak/passalibre/releases), and follow the platform instructions in its release notes.

For installation problems, open a [GitHub issue](https://github.com/erezak/passalibre/issues/new/choose) with your OS version, architecture, preview tag, and the text of any error. You can also [build from source](BUILDING.md).
