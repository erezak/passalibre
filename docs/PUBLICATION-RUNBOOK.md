# Source publication runbook

This procedure covers changing the **source repository** from private to public. It does not publish an official application release, announce the project, or authorize new feature work. Making the repository public exposes reachable Git history, refs, repository metadata, issues, pull requests, comments, discussions, Actions history/logs, and retained artifacts. GitHub documents that Actions history/logs become visible to everyone and that downloading artifacts requires repository read access; public repositories grant read access to everyone. The 54 retained application-package artifacts present at the final audit were deleted with explicit maintainer approval, and Desktop CI now retains only package build/runtime JSON evidence. Making the repository private again cannot undo copies, notifications, or caches already created.

**Execution status (2026-12-02):** The repository is public at `f98a01a010affa412ec6239eba7c51bd7688a65c`; anonymous cloning and public README/screenshots were verified. The main ruleset, Dependabot, native secret scanning, push protection, and CodeQL are active. First-time outside-contributor workflow approval is unverified and must be checked in the owner UI (enable if absent); the private-reporting API is enabled but the report route still returns Page not found. See [publication execution evidence](RELEASE-READINESS.md#publication-execution--2026-12-02). Do not publish binaries or announce the project.

## Phase A — Before changing visibility

1. **Verify the candidate.** On `main`, run `git status --short --branch`, `git rev-parse HEAD`, and `git rev-parse origin/main`. Require a clean worktree and exact agreement with `origin/main`. Record the full SHA in the [release readiness report](RELEASE-READINESS.md) and the maintainer's release notes.
2. **Verify evidence for that SHA.** In GitHub Actions, confirm successful `Secret scanning`, `Dependency audit`, and all three Desktop CI jobs: `desktop (ubuntu-24.04, package)`, `desktop (macos-latest, package:mac)`, and `desktop (windows-latest, package:win)`. Confirm package build/runtime JSON evidence, SBOM, and license evidence are retained and match the candidate. Packages must be built and smoke-tested in CI, but must not be uploaded as artifacts. Do not accept skipped required checks.
3. **Review the release decision.** Read all nine rows of the [release readiness report](RELEASE-READINESS.md). Require `READY FOR PUBLICATION`, no unresolved pre-publication blocker, and a complete account of accepted risks and manual binary-release work. Step 8's public-only protections must have the verified activation procedure in [Repository protections](REPOSITORY-PROTECTIONS.md).
4. **Review repository identity and content.** Confirm the name, description, topics, README, screenshots, build/user guides, roadmap, limitations, contribution/governance/security policies, license, attribution, issue forms, and pull request template are current. Confirm there is no competitor-positioning or unsupported plugin claim in the repository metadata.
5. **Review retained artifacts.** Inventory `gh api repos/erezak/passalibre/actions/artifacts --paginate`. Confirm zero artifacts named `passalibre-verified-*` remain; the 54 present at the final audit were deleted with explicit maintainer approval. Confirm the current Desktop CI workflow uploads only `build-evidence.json` and `runtime.json`, and verify no new application-package binaries have been retained. Preserve package checksums, runtime/test evidence, and license results in the readiness report.
6. **Review integrations.** Repository webhooks, environments, and deployments were empty. The maintainer reviewed the account-level GitHub App and OAuth configuration and confirmed the grants are intentional, accepting the residual risk. Integration names and app-specific permission details are intentionally omitted from the public documentation. No integration settings were changed. Reassess if the account-level configuration changes before publication.
7. **Confirm access and change control.** The authenticated `gh` account must be the repository owner with Admin permission. Keep the approved merge methods and owner permissions. Confirm no official GitHub Release or external announcement is being made by this operation.
8. **Obtain explicit authorization.** Ask the maintainer to authorize the visibility change only after reviewing the candidate SHA, integration review, retained-artifact state, and permanent-disclosure warning above. Do not infer this authorization from approval of documentation or repository protections.

If any check fails or the candidate changes, stop, update the evidence, and repeat the candidate-specific checks. Do not delete branches, tags, issues, pull requests, comments, artifacts, or history as a substitute for review.

## Phase B — Immediately after separately authorized visibility change

1. **Change visibility once.** The maintainer may use **Settings → General → Danger Zone → Change repository visibility** and confirm the warning. Alternatively, with the owner account and explicit authorization:

   ```sh
   gh repo edit erezak/passalibre --visibility public --accept-visibility-change-consequences
   ```

   This command is intentionally documented, not run as part of this readiness review.

2. **Confirm anonymous source access.** In a signed-out browser, open `https://github.com/erezak/passalibre`; verify the page is public. From a clean directory, verify `git ls-remote https://github.com/erezak/passalibre.git` succeeds. Do not use a browser profile or credential store that could mask anonymous access.
3. **Activate the `main` ruleset.** Follow the duplicate-safe owner-identity check and exact ruleset payload in [Repository protections](REPOSITORY-PROTECTIONS.md). Apply only one ruleset to `refs/heads/main`, with the exact five observed job checks and the approved owner-only, pull-request-only bypass. If a matching ruleset already exists, inspect and update that existing ruleset ID; never create a duplicate. Verify its stored conditions, rules, bypass identity/mode, and enforcement state.
4. **Set workflow approval.** In **Settings → Actions → General → Fork pull request workflows**, require approval for first-time outside contributors. Confirm the saved setting without elevating workflow token permissions.
5. **Enable available GitHub security controls.** In **Settings → Code security and analysis**, verify the already-enabled Dependabot alerts and automated security fixes remain active. Enable and verify native secret scanning and push protection, private vulnerability reporting, and CodeQL default setup for JavaScript/TypeScript if offered without a paid plan. Keep CodeQL non-required until its alerts and operational noise have been evaluated. Retain the Gitleaks workflow and read-only workflow tokens. If a feature is unavailable on the free public plan, record that fact; do not buy a subscription to satisfy this runbook.
6. **Verify contribution paths and rendering.** Signed out, check README images and CI badge, all linked documentation, roadmap, limitations, license and attribution. Open **Issues → New issue** and verify the chooser and each issue form; verify the PR template from a test/draft PR only if practical and do not leave a speculative issue or PR behind. Confirm blank issues, forks, Discussions, and the private security-reporting path are available. If private reporting is unavailable, ensure the documented `SECURITY.md` fallback remains understandable and does not request public vulnerability details.
7. **Verify checks on a real ordinary PR.** When a suitable contribution exists, confirm the five required check contexts complete and branch protection blocks merge until they pass and an external PR has a maintainer approval. Confirm the screenshot and performance workflows are not required. Do not open a speculative PR solely for this check.
8. **Record completion.** Add the visibility decision date, active settings evidence, public rendering result, artifact disposition, and any unavailable control plus its reason and maintainer owner to the [release readiness report](RELEASE-READINESS.md). Do not claim completion for a control that was only prepared or attempted.

## Separate application-binary decision

Source publication does **not** publish or endorse application installers. No official binary release, signing identity, update service, or release automation is authorized by this runbook. Before any official binary release, obtain a separate maintainer decision and complete the manual packaged-app acceptance, accessibility/platform review, signing and provenance decisions, and per-platform release checklist recorded in the [release readiness report](RELEASE-READINESS.md). Local packages may be unsigned; state that clearly if distributing them.


### First installable preview

The maintainer separately authorized the `v0.1.0-preview.1` prerelease and website download links. The release workflow runs on the approved release-notes change to `main`. It builds and smoke-tests the three exact platform packages, audits the locked dependencies, and scans for secrets before staging release assets. Only this workflow stages binaries as short-lived Actions artifacts. It checks the uploaded asset digests and resolves the version tag to the build commit before making the prerelease public.

The preview uses unsigned Windows and non-notarized macOS builds. The [installation guide](PREVIEW-INSTALL.md) documents platform coverage and the distinction between checksum verification and publisher authentication. Installer smoke tests provide automated evidence. Manual acceptance on physical devices, screen-reader coverage, and signed distributions remain open for a stable release.


### Preview 2 plugin downloads

The Preview 2 release uses the same package, audit, and secret-scanning checks. Each platform build stages its three first-party plugin files, and the publisher requires byte-for-byte agreement across Linux, macOS, and Windows before adding them to the release checksums. The public site and catalog reference the versioned release URLs.

### Preview 5 theme downloads

Preview 5 adds Copper & Paper and Lamp-lit Library to the versioned plugin catalog. The publisher requires exactly five plugin packages for each platform, verifies their IDs and release version, and checks that the corresponding packages are byte-for-byte identical across the three platform builds. It adds all five plugin files to the published release checksums.

### Preview 6 plugin compatibility

Preview 6 publishes the corrected Lamp-lit Library package with the desktop installers and includes its SHA-256 checksum. The publisher checks all three platform builds for identical plugin packages and compares the other four packages against their Preview 5 release digests.
