# Security policy

Security fixes target the current version on the default branch while Passalibre is in MVP development. Consult the [threat model](docs/THREAT-MODEL.md) for the scope of the security controls.

## Report a vulnerability

Use the repository's private vulnerability reporting form when **Report a vulnerability** is available. If private reporting is unavailable, ask a maintainer for a secure contact method. You can use an issue for that request with no vulnerability details. [Security advisories](https://github.com/erezak/passalibre/security/advisories)

Include the affected version or commit, operating system, impact, and the steps needed to reproduce the issue. Use synthetic EPUBs or other minimal test data. Share private logs or sample files only through the agreed channel after removing personal information and credentials.

Maintainers triage reports, coordinate a fix, and agree on disclosure timing with the reporter. A public advisory can describe the affected versions and the fix once it is available.

## Local credentials and disclosure checks

Keep tokens, passwords, private keys, signing material, and machine-specific settings in local ignored files or a credential manager. Do not put real credentials, personal books, or unreviewed screenshots and diagnostic logs in commits, fixtures, or issues. The secret-scanning workflow checks the current files and Git history with redacted output; it is a safeguard, not proof that all sensitive material has been found. If a credential was committed, revoke or rotate it and coordinate history cleanup rather than relying on deletion alone.

## Dependency checks

Dependabot checks pnpm and GitHub Actions weekly. The dependency workflow audits the full locked graph at every candidate revision and on a weekly schedule. Run the same check locally with `corepack pnpm audit --json`. Review each finding's affected version, execution context, and available fix before release. Record any proposed exception with an owner, rationale, and expiry in the release-readiness report. Review the [dependency policy](docs/DEPENDENCY-POLICY.md) and [audit workflow](.github/workflows/dependencies.yml).
