# Working on Passalibre

Passalibre is a local-first desktop EPUB library from Booklane Labs. Deliver small, working MVP slices that preserve existing libraries and user files. Follow the approved roadmap and record decisions and progress as work lands.

## Repository map

- `src/renderer` contains the React interface and workspace state.
- `src/desktop` contains Electron lifecycle, custom protocols, native dialogs, and the preload bridge.
- `src/library` owns the SQLite catalog, managed files, EPUB parsing, and extension registration. Keep it independent of Electron and React.
- `src/shared` defines contracts shared across the desktop, service, and renderer.
- `tests` contains synthetic fixtures, service and renderer checks, and the Electron smoke test.
- `docs` holds the roadmap and implementation evidence. `examples` contains sample books and declarative plugins.

## Commands

Use Node.js 24 and the pnpm version named in `package.json`.

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm dev
corepack pnpm typecheck
corepack pnpm test
corepack pnpm test:desktop
corepack pnpm package:dir
```

The Electron smoke test needs a graphical session. On headless Linux use `xvfb-run -a corepack pnpm test:desktop` after building. See [Building from source](docs/BUILDING.md) for release builds and benchmarking.

## Engineering conventions

Prefer strict TypeScript, explicit boundary validation, and small changes through the app's normal entry points. Check old catalogs and workspace state when changing persistence. Keep book imports non-destructive and cover filesystem and database interruption cases. Use prepared SQL and explicit schema migrations.

Keep renderer sandboxing, context isolation, the restrictive content policy, and the narrow IPC bridge in place. Treat EPUBs, extension manifests, and IPC payloads as untrusted input. Preserve the policy for declarative community extensions documented in [Extension manifests](docs/EXTENSIONS.md). Review new dependencies for compatibility, maintenance, security, and licensing. Keep the lockfile and [attribution records](docs/ATTRIBUTION.md) current.

Follow the [contribution policy](CONTRIBUTING.md) for privacy, AI-assisted work, and licensing, and record required sources and notices in [attribution records](docs/ATTRIBUTION.md). Preserve existing sign-offs. Only a contributor may certify a contribution in their own name.

Delegate when a bounded task materially improves delivery. The lead provides the plan, gives implementation agents distinct file ownership, uses a lower-cost model for implementation when available, and integrates and verifies the full slice. Have one subagent critique the proposed design or resulting change. Use isolated worktrees where compatible with the repository workflow.

## Before handing off a slice

Update both the relevant documentation and the GitHub Pages site under `docs/` when shipping a user-facing change. Label features by their availability in source builds and published downloads. Use real application screenshots for new product visuals.

Run the affected type, test, and build checks, inspect the resulting behavior, and report any platform or GUI verification that remains open. Resolve material findings or record them in [implementation progress](docs/PROGRESS.md). Preserve user changes and create a coherent Git checkpoint. Follow [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md) for review and issue handling. Record lasting trade-offs in [architecture decisions](docs/adr).
