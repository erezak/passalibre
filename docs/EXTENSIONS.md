# Extensions

## First-party plugins

The **Plugins** item in the library toolbar opens a dialog with optional themes and integrations from Booklane Labs. Each plugin has a verified `.passalibre-plugin.json` download. Passalibre checks the file against the catalog built into that app version before enabling the plugin. Preview 6 updates Lamp-lit Library and reuses the other four Preview 5 packages. Passalibre reads community manifests from an existing `library/extensions/` folder. Create that folder manually to add community manifests. The [public plugin catalog](https://erezak.github.io/passalibre/plugins/) links to those files.

| Plugin | Capabilities |
| --- | --- |
| [Hardcover](USER-GUIDE.md#connect-hardcover) | Catalog metadata lookup and separately authorized reading status review in current source builds |
| [Android Folder Sync](USER-GUIDE.md#sync-an-android-folder) | Preview and transfer EPUB/PDF files between the library and a chosen Android folder, or send selected books directly |
| [Booklane](USER-GUIDE.md#sync-your-library-with-booklane) | Preview and exchange EPUB files and reading progress over Wi-Fi or USB with a compatible Booklane Android build, and exchange versioned EPUB reading progress files |
| [Copper & Paper](USER-GUIDE.md#install-a-theme) | Light theme with a copper accent |
| [Lamp-lit Library](USER-GUIDE.md#install-a-theme) | Textured dark theme and **Focus library search** sidebar command |

First-party integrations contain executable modules built and tested with Passalibre. First-party themes contain declarative manifests and any stylesheets or images they use. The app checks their size and SHA-256 against pins generated at build time, including for files installed offline. Community extensions can contribute themes and commands using the manifest contract below.

Manually installed copies of Copper & Paper and Lamp-lit Library use the regular community extension loader. If the matching official plugin is enabled, the shared ID produces the standard duplicate-extension error. To switch to the official theme, [remove the manually installed copy](USER-GUIDE.md#remove-manually-installed-theme-copies).

## Community reading plugins

Current source builds also support executable [community reading adapters](COMMUNITY-READING-PLUGINS.md). The global switch and per-adapter permissions apply to these packages.

## Community extension manifests

Copy a JSON file to the library's `extensions/` folder and restart Passalibre. It reads manifests at the top level of that folder. The sidebar lists errors for malformed JSON, duplicate IDs, unsupported contributions, versions other than 1, and manifests larger than 16 KiB. A failed manifest registers none of its contributions.

| Manifest field | Accepted value |
| --- | --- |
| `id` | Unique lowercase identifier such as `example.paper`. Dots and hyphens can separate segments |
| `name` | Visible label up to 60 characters |
| `apiVersion` | `1` |
| `kind` | `theme` or `command` for the original single-contribution form |
| `contributions` | Array of 1 to 20 contribution objects for a multi-contribution manifest. Use this field in place of a top-level `kind` |

Each array entry has an `id`, `name`, `kind`, and the fields for its contribution. Its registry ID is the manifest ID followed by a dot and the entry ID, such as `example.paper.theme`. Single-contribution manifests retain their original IDs. Qualified IDs are at most 80 characters.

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

The [Clear library search](../examples/plugins/clear-search.json) example uses the single-contribution format. To remove a community extension, take its manifest out of the folder and restart.

### Local stylesheets and images

A theme can set `stylesheet` to a local CSS basename and `assets` to a list of local image basenames. Place those files in the direct subdirectory named after the root manifest ID. A manifest with ID `example.paper` might use this layout.

```text
extensions/
  paper-theme.json
  example.paper/
    theme.css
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

### Library grouping contributions

An official or signed community package can declare `groupBy` with a display `label` and either an `identifier` type or a custom `field` name. Enabled packages appear in **Group by**. Identifier groups show presence or absence. Custom-field groups show stored values, with blank values under **Unassigned**. The catalog scopes a custom field to the package identity, so two plugins can independently declare the same field name. Hardcover declares `match-status` and uses local values such as **Matched**, **Needs review**, and **Not found**.

A community adapter with a custom grouping field can return an object with `customFields` containing that declared field and optionally `payload` containing its normal delivery body. Values are strings or null to clear. The host writes the field on the book that triggered the event. An omitted payload skips delivery. A package update that changes its grouping declaration requires permission review.


### Status bar contributions

Verified workspace views receive a `StatusItem` component. Render `<StatusItem label="Ready" />` for plain text. Supply `onActivate` for an action. For example, `<StatusItem label="View sync progress" onActivate={show} />` opens the plugin’s existing dialog. Passalibre renders these items in its single-line status bar and removes each item when its view unmounts.

Enabled views stay mounted while their dialogs are closed. Keep operation progress and results in the plugin view and render its status item independently of `open`. Booklane, Hardcover, and OneDrive use this same status bar component. Booklane receives an additional scoped capability for phone pairing and transfers, the current book selection, and guarded reading-position updates.

Official packages are verified against the desktop build’s catalog. Passalibre 0.1.4 registers the Booklane workspace view and its scoped capabilities and ships with the matching package pin.

### Cover providers

Official cover providers use the desktop `CoverProviderFactory` contract. Providers receive an ISBN or a title and authors, and return candidate image URLs. The host downloads and validates images from each provider’s approved HTTPS hosts, and shows the results in **Download cover**. The app applies the selected image through the existing book revision check.
