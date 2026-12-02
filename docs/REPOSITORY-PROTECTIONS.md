# Repository protections

This inventory records the GitHub settings and workflow safeguards reviewed for publication readiness. Repository visibility has not been changed. Settings marked **after publication** are not active and must be applied and verified after the repository becomes public.

## Current inventory

Verified through authenticated GitHub access on 2026-12-02:

| Area | Observed state | Publication status |
| --- | --- | --- |
| Visibility and default branch | Private; default branch is `main`; the authenticated owner has Admin access. | Already configured and verified |
| Collaborators | The only Admin entry returned by the collaborators API was the repository owner; no additional collaborator was present. | Already configured and verified |
| Branch rules | The rulesets and `main` branch-protection endpoints return HTTP 403 explaining that GitHub Pro or public visibility is required. Existing protection state cannot be inspected; no protection is claimed active. | Available only after the repository becomes public |
| Merge methods | Merge commits, squash merges, and rebase merges are enabled. Automatic branch deletion after merge is disabled. | Already configured and verified; preserve |
| Issues, discussions, wiki | Issues and Discussions are enabled; the Wiki is disabled. Blank issues remain permitted by the issue chooser. | Already configured and verified; preserve |
| Forks | Forking is allowed; the repository currently has no forks. | Already configured and verified |
| Labels | Existing labels include `bug`, `enhancement`, `documentation`, and `good first issue`. There is no `extension` label; templates do not depend on labels. | Existing labels verified; extension label intentionally deferred |
| Actions | Actions are enabled and all actions are allowed. SHA pinning was enabled after maintainer approval; all workflow actions were already pinned to full commit SHAs. | Already configured and verified |
| Workflow token defaults | Effective default `GITHUB_TOKEN` permission is `read`; workflows cannot approve pull-request reviews. Workflows also declare `contents: read`. | Already configured and verified |
| Dependabot | Weekly npm and GitHub Actions updates are configured. Dependabot alerts and automated security fixes were enabled after maintainer approval. | Already configured and verified |
| GitHub secret scanning | Native secret scanning alerts are disabled in the private repository. The existing Gitleaks workflow scans current files and full Git history. Push-protection availability cannot be established while private. | Enable and verify after publication; do not purchase a subscription |
| Code scanning | CodeQL is not enabled. The API does not expose a usable code-scanning configuration while the repository is private. | Enable and verify after publication; keep non-required |
| Private vulnerability reporting | The repository endpoint returns 404; reporting is not confirmed enabled. `SECURITY.md` and the issue chooser provide the private-reporting route and a fallback if GitHub does not offer it. | Verify after publication |
| Fork-workflow approval | The repository API rejected the setting while private. | Available only after the repository becomes public |
| Integrations and deployments | Repository webhooks, environments, and deployments returned empty lists. Installed GitHub Apps or organization-level integrations are not enumerated by the repository endpoints used here. | None configured in the inspected repository endpoints; app/organization coverage gap |
| GitHub plan | Plan information was not available. The branch-protection API response names the private-repository restriction; do not infer a subscription or assume public-repository features will remain unavailable. | Not ascertainable |

No repository visibility, merge method, fork, issue, discussion, wiki, or collaborator setting was changed. The only collaborator permission record is the owner account; no collaborator identity is reproduced in this document.

## Pull-request workflows and checks

`Desktop CI`, `Dependency audit`, and `Secret scanning` run on every `pull_request` without path filters. Each requests only `contents: read`; checkout disables persisted credentials, dependencies are installed frozen, and no workflow references repository secrets or uses `pull_request_target`. All third-party Actions are pinned to full commit SHAs. `Desktop CI` executes pull-request-controlled code on GitHub-hosted runners, but that code receives no repository secrets and a read-only token. Treat artifacts produced by a pull request as untrusted.

The following exact job check names were observed on completed GitHub runs, including the final Step 7 revision:

| Required check | Job |
| --- | --- |
| `desktop (ubuntu-24.04, package)` | Linux typecheck, tests, Electron smoke test, packaging |
| `desktop (macos-latest, package:mac)` | macOS typecheck, tests, Electron smoke test, packaging |
| `desktop (windows-latest, package:win)` | Windows typecheck, tests, Electron smoke test, packaging |
| `audit` | Dependency audit, frozen install, SBOM and license evidence |
| `scan` | Redacted Gitleaks scan of current files and full Git history |

Do not require `Application screenshots` or `Desktop Performance`: neither is a pull-request workflow, and both use path-filtered `main` pushes or manual dispatch. Requiring either could leave a pull request waiting for a check that never runs. Keep benchmarks optional.

### Workflow abuse controls

- Actions are enabled; allowed actions remain `all`. The platform now requires full-SHA action references.
- Effective workflow token defaults are read-only, and no workflow can approve pull-request reviews.
- Fork-controlled source is built and tested only in unprivileged hosted jobs; no secrets or write token are supplied.
- Dependency installation is frozen. The audit install uses `--ignore-scripts`; checkout credentials are not persisted.
- Build and dependency artifacts are evidence outputs, not release or deployment inputs. No reviewed workflow signs, publishes, deploys, or consumes pull-request artifacts in a privileged job.
- The Gitleaks job now has a 15-minute timeout. This bounds runner use if the download or full-history scan stalls.
- GitHub's fork-workflow approval setting could not be configured while the repository was private (the API rejected it). After publication, require approval for first-time outside contributors' workflow runs to reduce resource abuse.

## Approved protection target

The maintainer approved this target configuration:

1. Apply one active repository ruleset to `refs/heads/main`.
2. Require pull requests, block deletion and force pushes, and require the five exact status checks above. Require checks against the latest base branch; this costs reruns when `main` advances but avoids merging against a stale test result.
3. Require one approving review for external pull requests. Do not require an independent second human approval. Use an owner-only, pull-request-only bypass so the sole owner can merge their own work. A ruleset bypass applies to the rules in that ruleset, including reviews and checks; it is a break-glass exception, not evidence that checks passed. The owner should verify all required checks before using it.
4. Preserve all currently enabled merge methods. Do not require signed commits, CODEOWNERS approval, DCO sign-off, an existing issue, or AI-assistance disclosure. Keep blank issues, forks, and Discussions enabled; keep the Wiki disabled.
5. Keep workflow permissions read-only. Require approval for first-time outside contributors' Actions runs after publication.
6. Enable GitHub's public-repository Dependabot alerts/security updates, secret scanning and push protection, private vulnerability reporting, and CodeQL default setup for JavaScript/TypeScript after publication when the settings are available without a paid subscription. CodeQL is an additional signal, not a required check until its coverage and alert triage are established. Retain the Gitleaks workflow.

### Ready-to-apply `main` ruleset

Apply only after the repository is public and the owner has confirmed that the authenticated `gh` account is the repository owner. The request creates the single ruleset described above; it does not change repository visibility or merge-method settings.

```sh
set -eu
visibility="$(gh repo view erezak/passalibre --json visibility --jq '.visibility')"
owner_login="$(gh api repos/erezak/passalibre --jq '.owner.login')"
user_login="$(gh api user --jq '.login')"
if [ "$visibility" != "PUBLIC" ] || [ "$user_login" != "$owner_login" ]; then
  echo "Stop: require a public repository and the authenticated owner account." >&2
  exit 1
fi

owner_id="$(gh api user --jq '.id')"
jq -n --argjson owner_id "$owner_id" '{
  name: "Passalibre main protection",
  target: "branch",
  enforcement: "active",
  conditions: {
    ref_name: { include: ["refs/heads/main"], exclude: [] }
  },
  bypass_actors: [{
    actor_id: $owner_id,
    actor_type: "User",
    bypass_mode: "pull_request"
  }],
  rules: [
    { type: "deletion" },
    { type: "non_fast_forward" },
    {
      type: "pull_request",
      parameters: {
        allowed_merge_methods: ["merge", "squash", "rebase"],
        dismiss_stale_reviews_on_push: true,
        require_code_owner_review: false,
        require_last_push_approval: false,
        required_approving_review_count: 1,
        required_review_thread_resolution: false
      }
    },
    {
      type: "required_status_checks",
      parameters: {
        strict_required_status_checks_policy: true,
        do_not_enforce_on_create: false,
        required_status_checks: [
          { context: "desktop (ubuntu-24.04, package)" },
          { context: "desktop (macos-latest, package:mac)" },
          { context: "desktop (windows-latest, package:win)" },
          { context: "audit" },
          { context: "scan" }
        ]
      }
    }
  ]
}' | gh api --method POST repos/erezak/passalibre/rulesets --input -
```

The bypass actor is the authenticated user. Confirm that account is the repository owner before running the command. Do not add a team, second approver, or broader bypass actor.

## Post-publication activation and verification

Run these steps after the maintainer changes visibility; this document does not make the repository public.

1. **Confirm access and visibility.** Run `gh repo view erezak/passalibre --json visibility,defaultBranchRef,viewerPermission`. Expect `PUBLIC`, `main`, and owner/Admin access. If the owner is not authenticated, stop rather than applying the ruleset with another user's bypass.
2. **Create the ruleset.** Run the command above. If the API is still unavailable, use **Settings → Rules → Rulesets → New branch ruleset** and enter the same target, rules, checks, and owner-only pull-request bypass. Do not create overlapping branch-protection rules.
3. **Verify ruleset and bypass.** Run `gh api repos/erezak/passalibre/rulesets` and confirm the named ruleset is active, targets only `refs/heads/main`, lists all five required check contexts, and reports the owner as able to bypass only through pull requests. In GitHub's ruleset UI, confirm the same rules and bypass actor.
4. **Verify Actions approval.** In **Settings → Actions → General → Fork pull request workflows**, require approval for first-time outside contributors. Confirm this setting is active; a repository-level API setting was unavailable while private.
5. **Verify security settings.** In **Settings → Code security and analysis**, enable and confirm Dependabot alerts and security updates; secret scanning and push protection; private vulnerability reporting; and CodeQL default setup for JavaScript/TypeScript. Verify these public-repository features are offered without a paid subscription. Keep CodeQL informational/non-required and retain Gitleaks.
6. **Verify checks on a pull request.** On the next ordinary PR, including a fork PR after workflow approval, use `gh pr checks <number> --repo erezak/passalibre` and confirm the five exact required contexts complete successfully. Confirm screenshot/performance workflows are not required.
7. **Verify contributor paths.** Confirm blank issues, the security-report route/fallback, fork-based PRs, and Discussions remain available. No ongoing response-time or support SLA is implied.

Useful read-only checks:

```sh
gh api repos/erezak/passalibre/rulesets
gh api repos/erezak/passalibre/actions/permissions
gh api repos/erezak/passalibre/actions/permissions/workflow
gh api repos/erezak/passalibre/vulnerability-alerts
gh api repos/erezak/passalibre/automated-security-fixes
gh pr checks <number> --repo erezak/passalibre
```

Expected Actions settings include `enabled: true`, `allowed_actions: all`, `sha_pinning_required: true`, `default_workflow_permissions: read`, and `can_approve_pull_request_reviews: false`. A successful vulnerability-alerts request may return HTTP 204 with no body.

### Recovery

If the ruleset is misconfigured, edit or disable **Passalibre main protection** in **Settings → Rules → Rulesets** while retaining Admin access. For API recovery, first identify the ruleset by its exact name, inspect its ID, then delete only that ID:

```sh
gh api repos/erezak/passalibre/rulesets \
  --jq '.[] | select(.name == "Passalibre main protection") | {id, name, enforcement}'
```

After confirming the ID is the named ruleset, remove it with:

```sh
gh api --method DELETE repos/erezak/passalibre/rulesets/<RULESET_ID>
```

Do not disable unrelated protections or change visibility as a recovery measure. If the owner-only bypass is needed, use it only through a pull request and manually confirm all five checks succeeded first.

## Review and coverage limits

The independent Actions security review found no confirmed workflow vulnerability. It verified unprivileged PR triggers, read-only permissions, no secret references or privileged PR triggers, disabled checkout credentials, pinned Actions, and no publishing/signing/deployment path. It noted the Gitleaks job lacked a timeout; the workflow now caps that job at 15 minutes. The required-check reviewer confirmed the exact job contexts and that the three required workflows run on every PR. The protection-policy reviewer found the proposed PR/review/bypass model compatible with the sole-maintainer workflow and existing contribution policy.

The final Step 7 revision `9d7021ee6bff6a06d2dfe95dcf184c4144ae3be0` passed Secret scanning (`46907029545`), Dependency audit (`46907029514`), and all three Desktop CI jobs (`46907029616`). Application screenshots and Desktop Performance did not run because their push path filters did not match; neither is a PR check.

The three Step 7 workflow logs were checked for common credential patterns; none matched. The observed absolute home-directory paths were GitHub-hosted runner paths, not a developer home directory. The latest dependency-evidence artifact contains audit, SBOM, and license-inventory JSON; common credential patterns were absent, and all absolute paths in its license inventories were GitHub-hosted runner paths. The latest screenshot artifact contains the seven documented WebP images and a capture manifest; each image is byte-identical to its tracked counterpart and contains no EXIF, XMP, or ICCP metadata chunk.

The repository currently retains 71 artifacts across the documented package, dependency-evidence, and screenshot workflows. The latest Linux package artifact and older per-platform artifacts were not individually inspected in this Step 8 pass; distribution-package verification is recorded under Step 4. Every historical Actions log was not individually downloaded. Treat pull-request artifacts as untrusted, and recheck retained artifacts and logs before publication if new runs occur.

Private-repository API restrictions prevent verifying current branch protections, first-time fork workflow approvals, native secret scanning/push protection, CodeQL, and private vulnerability reporting. GitHub App installations or organization-level integrations are also outside the repository endpoints inspected. Do not interpret these coverage gaps as a claim that protections are active.
