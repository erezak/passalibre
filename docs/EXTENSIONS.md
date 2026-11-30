# Extension manifests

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

Each override is a six-digit RGB hex color. The renderer maps these roles to the corresponding public CSS custom properties, such as `--bg` and `--button-text`. Check readability, focus visibility and error contrast in both the library and the inspector. The extension contract accepts colors as data. Stylesheets and theme assets are tracked separately in the [roadmap](ROADMAP.md).

## Commands

The `action` field accepts `focus-search` or `clear-search`. These commands act on the active library tab.

Try [Lamp-lit Library](../examples/plugins/lamp-lit-library.json) for a palette and command in one manifest, or [Copper & Paper](../examples/plugins/copper-theme.json) and [Clear library search](../examples/plugins/clear-search.json) for the original format. To remove a plugin, take its manifest out of the folder and restart.
