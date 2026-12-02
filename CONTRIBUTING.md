# Contributing to Passalibre

Start with an [issue](https://github.com/erezak/passalibre/issues) for a bug, proposed capability, or change that affects the product or its extension contracts. A focused pull request is sufficient for small fixes. Follow the [Code of Conduct](CODE_OF_CONDUCT.md). Report vulnerabilities through the private route in [SECURITY.md](SECURITY.md).

## Develop and validate

1. Use Node.js 24 with Corepack and the pnpm version pinned in the repository. Run `corepack pnpm install --frozen-lockfile` and `corepack pnpm dev`.
2. Keep the change focused. For behavior changes, exercise the affected user flow and cover regressions that existing tests miss.
3. Run `corepack pnpm typecheck` and `corepack pnpm test`. For desktop changes, run `corepack pnpm test:desktop` in a graphical session or use Xvfb on headless Linux. See [README.md](README.md) for release builds and performance commands.
4. In the pull request, describe the user-visible change, verification performed, and any remaining limitations. Include screenshots for meaningful visual changes and update affected documentation.

Keep credentials and machine-specific settings in ignored local configuration, never in source, examples, screenshots, or diagnostics. Use synthetic or explicitly redistributable books and images; review screenshots and logs for personal information before sharing them. Do not send employer-confidential or third-party proprietary material to external AI services. Review AI-assisted code and artwork for close reproduction of third-party material, and document provenance, compatible licensing, and required notices. Run the repository's secret-scanning workflow when changing configuration, fixtures, or release tooling.

## License and authorship

Submit only work you have the right to contribute under [Apache License 2.0](LICENSE). Identify third-party material and retain its upstream attribution and license according to the [attribution policy](docs/ATTRIBUTION.md). Use synthetic or explicitly redistributable books and images for public examples and tests.

Review and project direction are described in [GOVERNANCE.md](GOVERNANCE.md).
