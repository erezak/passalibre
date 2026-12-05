# Extensions

## First-party plugins

The **Plugins** item in the library toolbar opens a dialog with three opt-in integrations from Booklane Labs. Each integration has a verified `.passalibre-plugin.json` download. Passalibre checks the file against the catalog built into that app version before enabling the integration. If upgrading to Preview 4, reinstall the plugins you use from the **Plugins** dialog. The [public plugin catalog](https://erezak.github.io/passalibre/#plugins) links to the current release files.

| Plugin | Capabilities |
| --- | --- |
| [Hardcover](USER-GUIDE.md#connect-hardcover) | Read-only catalog metadata lookup on request, with optional browser sign-in |
| [Android Folder Sync](USER-GUIDE.md#sync-an-android-folder) | Preview and transfer EPUB/PDF files between the library and a chosen Android folder, or send selected books directly |
| [Booklane](USER-GUIDE.md#sync-your-library-with-booklane) | Preview and exchange EPUB files and reading progress over USB with a compatible Booklane Android build, and exchange versioned EPUB reading progress files |

First-party plugin files contain executable modules built and tested with Passalibre. The app checks their size and SHA-256 against pins generated at build time, including for files installed offline. Community extensions can contribute themes and commands using the manifest contract below.

## Community extension manifests

Copy a JSON file to the library's `extensions/` folder and restart Passalibre. It reads manifests at the top level of that folder. The sidebar lists errors for malformed JSON, duplicate IDs, unsupported contributions, versions other than 1, and manifests larger than 16 KiB. A failed manifest registers none of its contributions.

| Manifest field | Accepted value |
| --- | --- |
| `id` | Unique lowercase identifier such as `example.paper`. Dots and hyphens can separate segments |
| `name` | Visible label up to 60 characters |
| `apiVersion` | `1` |
| `kind` | `theme` or `command` for the original single-contribution form |
| `contributions` | Array of 1 to 20 contribution objects for a multi-contribution manifest. Use this field in place of a top-level `kind` |

Each array entry has an `id`, `name`, `kind`, and the fields for its contribution. Its registry ID is the manifest ID followed by a dot and the entry ID, such as `examples.lamp-lit.theme`. Single-contribution manifests retain their original IDs. Qualified IDs are at most 80 characters.

## Themes

Set `appearance` to `light` or `dark` to pick a base palette, and set `accent` to a six-digit RGB hex color. Add an optional `colors` object to override these named roles. Omitted roles use the chosen base palette.

| Role | Used by |
| --- | --- |
| `bg` | Workspace background |
| `panel`, `surface` | Sidebars, cards and control surfaces |
| `border` | Panel and control outlines |
| `ink`, `muted` | Main and secondary text |
| `button`, `button-text` | Primary controls |
| `selection` | Selected rows and tiles |
| `error` | Error text |

Each override is a six-digit RGB hex color. The renderer maps these roles to the corresponding public CSS custom properties, such as `--bg` and `--button-text`. Check readability, focus visibility and error contrast in both the library and the inspector. The extension contract accepts colors as data. For component rules and bundled images, see Local stylesheets and images below.

## Commands

The `action` field accepts `focus-search` or `clear-search`. These commands act on the active library tab.

Try [Lamp-lit Library](../examples/plugins/lamp-lit-library.json) for a palette and command in one manifest, or [Copper & Paper](../examples/plugins/copper-theme.json) and [Clear library search](../examples/plugins/clear-search.json) for the original format. To remove a plugin, take its manifest out of the folder and restart.

### Local stylesheets and images

A theme can set `stylesheet` to a local CSS basename and `assets` to a list of local image basenames. Place those files in the direct subdirectory named after the root manifest ID, as in the Lamp-lit Library example.

```text
extensions/
  lamp-lit-library.json
  examples.lamp-lit/
    lamp-lit.css
    paper.png
```

Each rule uses a single component hook from this list.

| Hook | Represents |
| --- | --- |
| `.workspace` | Main library surface |
| `.sidebar` | Left navigation panel |
| `.inspector` | Book details panel |
| `.book-tile`, `.book-tile:hover` | A book card and its hover state |
| `.cover-placeholder` | The fallback cover |

Style files accept decorative declarations for colors, small borders and radii, and image backgrounds. Themes apply to both built-in workspace layouts. Panel placement and control structure are managed by Passalibre. [Declarative community layout themes](ROADMAP.md#later--broader-platform-capabilities) are a roadmap proposal. Backgrounds accept a single quoted local filename such as `background-image: url("paper.png");`. Add that name to the manifest's `assets` list. Position accepts `center`, `top`, `right`, `bottom`, or `left`. Repeat accepts `repeat`, `repeat-x`, `repeat-y`, or `no-repeat`. Size accepts `auto`, `contain`, or `cover`.

Use lowercase basenames up to 48 characters before their suffix, with letters, numbers, underscores or hyphens. Stylesheets are UTF-8 up to 32 KiB. A theme may declare up to eight PNG, JPEG or WebP images, each up to 512 KiB and 2048 pixels per side. Symlinks, external URLs, nested rules, imports, and custom properties are rejected. Passalibre compiles the sheet for the selected theme and serves declared files through its offline theme protocol.
