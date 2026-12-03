# Build Passalibre from source

## Install and run

Use Node.js 24 and [Corepack](https://github.com/nodejs/corepack) with the pnpm version pinned in [package.json](../package.json). From the repository root, run the following commands.

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

If the first Corepack download needs a proxy, set `HTTPS_PROXY` to your proxy address and run `NODE_USE_ENV_PROXY=1 corepack pnpm install --frozen-lockfile` on Node.js 24. Check that `NO_PROXY` does not bypass your package registry. These shell settings apply before Passalibre starts. See the [user guide](USER-GUIDE.md#configure-a-network-proxy) for the app's network settings.

On macOS, the development command builds and launches a local `Passalibre.app` under `release/dev-mac/` so the system menu bar uses the Passalibre name. By default it opens the existing development profile at `~/Library/Application Support/passalibre`. The launch script accepts an explicit Electron `--user-data-dir` to use a different profile.

## Build, test, and benchmark

```sh
corepack pnpm build
corepack pnpm typecheck
corepack pnpm test
corepack pnpm test:desktop
corepack pnpm benchmark
```

Run the desktop smoke test after building. It needs a graphical session. On headless Linux, run `xvfb-run -a corepack pnpm test:desktop` after building. See [Testing](TESTING.md) and the [benchmark method and baseline](BENCHMARKS.md).

## Package the app locally

Run the packaging command on its target operating system. An unpacked app from `corepack pnpm package:dir` lands under `release/`.

| Target | Command | Output |
| --- | --- | --- |
| macOS | `corepack pnpm package:mac` | ZIP containing the app |
| Windows | `corepack pnpm package:win` | NSIS installer |
| Linux | `corepack pnpm package` | AppImage |

The packaging scripts never publish automatically. A local build's signature depends on the signing setup on the host.

See [implementation progress](PROGRESS.md), [architecture decisions](adr), and [extension manifests](EXTENSIONS.md).

## Hardcover browser sign-in

Register a public **Mobile, desktop, or CLI** application in [Hardcover's OAuth settings](https://hardcover.app/account/developer-apps/new). Allow catalog read access (`read:catalog`) and register both callback addresses:

- `dev.booklane.passalibre:/oauth/hardcover` for packaged macOS and Windows when the OS recognizes the protocol handler.
- `http://127.0.0.1/oauth/hardcover` for source builds, Linux, and desktop builds without a registered handler. Passalibre binds an available port during sign-in.

Passalibre includes a public client ID for the project’s Hardcover registration. When testing with a separate registration, set `PASSALIBRE_HARDCOVER_CLIENT_ID` in the environment that launches Passalibre. A client secret is unnecessary.
