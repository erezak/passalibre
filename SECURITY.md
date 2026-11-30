# Security policy

Security fixes target the current version on the default branch while Passalibre is in MVP development. Consult the [threat model](docs/THREAT-MODEL.md) for the scope of the security controls.

## Report a vulnerability

Use the repository's private vulnerability reporting form when **Report a vulnerability** is available. If private reporting is unavailable, ask a maintainer for a secure contact method. You can use an issue for that request with no vulnerability details. [Security advisories](https://github.com/erezak/passalibre/security/advisories)

Include the affected version or commit, operating system, impact, and the steps needed to reproduce the issue. Use synthetic EPUBs or other minimal test data. Share private logs or sample files only through the agreed channel after removing personal information and credentials.

Maintainers triage reports, coordinate a fix, and agree on disclosure timing with the reporter. A public advisory can describe the affected versions and the fix once it is available.

## Dependency checks

Dependabot checks for pnpm and GitHub Actions updates weekly. The dependency audit checks both runtime and development dependencies for high and critical advisories on relevant changes and on a weekly schedule. Run it locally with `corepack pnpm audit --audit-level high`. Review flagged advisories for affected versions, where the dependency runs, and available fixes before release. Record the reason and follow-up for any time-limited exception in the project tracker. [Audit workflow](.github/workflows/dependencies.yml)
