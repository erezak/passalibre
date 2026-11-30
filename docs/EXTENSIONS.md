# Extension manifests

Copy a JSON file to the library's `extensions/` folder and restart Passalibre. The app loads manifests from the top level of that folder. It rejects invalid JSON, duplicate IDs, unsupported contributions, versions other than 1, and manifests larger than 16 KiB. The sidebar lists rejected manifests.

| Field | Accepted value |
| --- | --- |
| `id` | Unique lowercase identifier such as `example.paper` |
| `name` | Visible label up to 60 characters |
| `apiVersion` | `1` |
| `kind` | `theme` or `command` |
| `appearance` | `light` or `dark` for themes |
| `accent` | Six-digit RGB hex color for themes |
| `action` | `focus-search` or `clear-search` for commands |

Use [Copper & Paper](../examples/plugins/copper-theme.json) and [Clear library search](../examples/plugins/clear-search.json) as examples. Change the ID when adapting either manifest for distribution.
