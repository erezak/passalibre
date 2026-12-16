# Plugin-owned workspace views

An official workspace plugin can include presentation metadata, a renderer entry, and a desktop entry in its version-pinned package. The desktop verifies the exact package before it exposes the workspace contribution or evaluates the desktop entry. The renderer asset is served on the app origin only for an enabled matching package. It runs inside the sandboxed renderer under the existing content security policy.

The workspace supplies generic dialog and status slots, its React and dialog components, and a plugin-specific call function. The IPC dispatcher checks the installed plugin and forwards actions to its desktop entry. The plugin validates action names, arity and operation inputs. Plugin views are restricted to verified official packages because their code runs in the workspace renderer.

OneDrive owns its controls, progress labels, polling, account, copy and backup actions, job storage, and Microsoft Graph behavior. The app provides shared network policy, OS-backed credential encryption, and managed library operations.

```mermaid
flowchart TD
    P[Verified OneDrive package] --> U[OneDrive view]
    P --> D[OneDrive desktop module]
    U --> S[Workspace dialog and status slots]
    U --> I[Generic plugin IPC]
    I --> D
    D --> G[Microsoft Graph]
    D --> J[Copy journal and credentials]
    D --> L[Managed local library]
```
