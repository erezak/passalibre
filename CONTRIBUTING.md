# Contributing to Passalibre

Start with an [issue](https://github.com/erezak/passalibre/issues) for a bug, proposed capability, or change that affects the product or its extension contracts. A focused pull request is sufficient for small fixes. Follow the [Code of Conduct](CODE_OF_CONDUCT.md). Report vulnerabilities through the private route in [SECURITY.md](SECURITY.md).

## Develop and validate

1. Use Node.js 24 with Corepack and the pnpm version pinned in the repository. Run `corepack pnpm install --frozen-lockfile` and `corepack pnpm dev`.
2. Keep the change focused. For behavior changes, exercise the affected user flow and cover regressions that existing tests miss.
3. Run `corepack pnpm typecheck` and `corepack pnpm test`. For desktop changes, run `corepack pnpm test:desktop` in a graphical session or use Xvfb on headless Linux. See [Building from source](docs/BUILDING.md) for release builds and performance commands.
4. In the pull request, describe the user-visible change, verification performed, and any remaining limitations. Include screenshots for meaningful visual changes and update affected documentation.

Keep credentials and machine-specific settings in ignored local configuration. Keep personal data, private books, and employer-confidential or third-party proprietary material out of commits, fixtures, screenshots, and logs. Use synthetic or explicitly redistributable fixtures. Run the secret-scanning workflow when changing configuration, fixtures, or release tooling. See [SECURITY.md](SECURITY.md).

## License and authorship

You retain your applicable copyrights and submit original contributions under [Apache License 2.0](LICENSE). Submit only material you have the right to contribute. Identify third-party material and preserve its compatible terms, attribution, and required notices. See the [attribution and branding policy](docs/ATTRIBUTION.md).

### AI-assisted work

AI assistance is allowed for code, documentation, and assets. Review and understand the work you submit, and take responsibility for correctness, maintainability, security, and licensing. Apply the same testing, editorial review, and source checks you would use for human-written material. Keep credentials, personal data, private books, and employer-confidential or third-party proprietary material out of prompts to external tools. Check for improperly reproduced material and preserve attribution and notices where applicable. Document provenance where it matters for redistribution. Ordinary AI assistance needs no disclosure or prompt log.

### Optional DCO sign-off

Passalibre recommends the [Developer Certificate of Origin 1.1](DCO) as a lightweight, **optional** way to certify that you have the right to submit a commit. It leaves your copyright with you and uses the project's existing license. Maintainers review contributions on their merits. Mandatory sign-off would require maintainer approval.

If you choose to certify a commit, sign off using your own Git identity. Git uses the effective committer name and email for the trailer. Check them with `git var GIT_COMMITTER_IDENT`. Read the certificate first. It explains that your sign-off name and email become part of the public contribution record.

```sh
git commit -s -m "Describe the change"
```

Git adds a trailer such as `Signed-off-by: Jane Contributor <jane@example.com>`. A sign-off records your certification. Cryptographic signing with `git commit -S` lets reviewers verify the commit against a signing key. Each is a separate action. Leave existing commits and other contributors' trailers as recorded.

Automated dependency updates and bot PRs use the normal review process. A reviewer checks the package source, licensing, and verification. For AI-assisted changes, the submitting contributor may sign off when they can personally make the certification. Bots and AI tools cannot certify on a person's behalf.

Review and project direction are described in [GOVERNANCE.md](GOVERNANCE.md).
