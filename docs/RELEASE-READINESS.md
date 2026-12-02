# Passalibre v0.1 release readiness

## Step 2 · Repository disclosure audit

**Status: incomplete — do not make the repository public yet.** The local repository scan found personal contact information in reachable Git commit metadata. Historical GitHub resources could not be inspected with the authenticated GitHub API, and one image contains an unexplained nonstandard metadata chunk. These issues and coverage gaps require maintainer review before a publication decision.

### Audit record

- **Audited revision:** `3877daa7caaafbe4b712fc5f4df2130998f466e4` (`main`); the worktree was clean before these audit changes.
- **Local Git scope:** 48 commits reachable from 19 local refs, plus 5 unreachable commit objects; 53 commit objects and 471 blob objects were scanned. The local refs included 2 local branches, 15 `origin/*` refs (6 remote branch heads and 8 pull-request head/merge refs, plus `origin/HEAD`), and 2 local checkpoint refs. There are no tags or Git notes. The remote advertises the same 6 branch heads, 8 pull-request refs, and no tags.
- **Branch review:** `codex/slice-2-workspace` is behind `main` and adds no tree changes. The other four non-main branches are Dependabot update branches; their PR head and merge refs were included in the local Git scan.
- **LFS:** no `.gitattributes` files, LFS pointer files, or LFS configuration were found. `git-lfs` is not installed, so a remote LFS object inventory could not be independently queried.
- **Tools:** Gitleaks 8.30.1 and TruffleHog 3.100.0 were downloaded from their upstream GitHub releases and their published checksums verified. Both scanners ran locally without sending candidate secrets to verification services. Gitleaks scanned the current tree and Git history (`--all --full-history`; 42 commits reported, or 47 with the five unreachable commits temporarily referenced), then separately scanned all 471 unique repository blobs with archive traversal. TruffleHog scanned Git history and the extracted blobs with `--no-verification`. Manual checks reviewed commit identities, messages, file paths, text/configuration matches, workflow definitions, fixtures, and image metadata.

### Findings

| Category | Severity / status | Evidence and disposition |
| --- | --- | --- |
| Personal information in Git metadata | **Medium; confirmed publication blocker** | 38 of the 46 commits reachable from `origin/*` use the same non-noreply author and committer email. The address is intentionally omitted from this public-safe report. The commit names themselves match the project's deliberate Erez Korn attribution; the email is a separate personal contact detail. Removing a file or changing current Git configuration will not remove it. |
| Credential-like scanner matches | **False positives** | Gitleaks found no secret candidates in the current tree, refs' history, or 471 Git blobs. TruffleHog found three unverified URI detections in historical versions of the synthetic proxy-authentication test in `tests/service.test.cjs`; the test uses placeholder/example data, not a live service or credential. A whole-workspace TruffleHog pass also found unverified URI and sample-token matches in ignored `.git`, `node_modules`, and local release output, and reported a parser error on an ignored packaged Electron binary. Those ignored files are not tracked or published by changing repository visibility. Verification was disabled. This evidence does not prove that no secret exists. |
| Organization or internal configuration | **No confirmed disclosure in inspected source** | Manual searches found no confirmed employer infrastructure, internal AI gateway, or corporate proxy configuration. Generic `.example` endpoints and credential-shaped strings are synthetic test data. Public project and Booklane Labs attribution is intentional. |
| Example books and fixtures | **Provenance documented; rights review still needed** | `the-evergreen-door.epub` is documented as synthetic and generated from test fixture code. `the-yellow-wallpaper.epub` contains the complete story; the repository documents U.S. public-domain status and its volunteer transcription source. Rights outside the U.S. and the transcription's redistribution terms were not independently established; include this in the Step 3 intellectual-property review. |
| Branding image metadata | **Unresolved; review before publication** | `resources/branding/icon.png` contains a valid 21,881-byte private `caBX` PNG chunk. The image has no common EXIF/XMP/text metadata, but the chunk's meaning and provenance were not established. The documented artwork attribution is intentional; the unexplained chunk should be compared with the approved source/export and removed only if the maintainer confirms it is unnecessary. |
| Other current binary assets | **No unintended disclosure identified in the bounded review** | The two design-reference screenshots and small plugin texture had no common embedded metadata. Their design/example provenance is documented. The binary review did not independently verify every upstream copyright or redistribution claim. |
| GitHub-hosted resources | **Coverage gap; publication blocker** | `gh` and the GitHub MCP file API returned HTTP 404 for the private repository under the available authenticated context. SSH could enumerate refs, but repository settings and issue/PR contents, comments, discussions, wiki, Actions workflow logs, artifacts, caches, and integration settings were not accessible. Existing workflow files were reviewed locally; historical logs and artifacts were not. A 404 is not evidence that these resources are absent or safe. |

### Remediation and safeguards

- **History remediation requires maintainer authorization.** Before public visibility, choose whether to replace the exposed author/committer address with the owner's verified GitHub no-reply address. If authorized, prepare a backup of all affected refs, coordinate collaborators and open/closed pull requests, rewrite every affected published branch, account for GitHub-managed pull-request refs, and verify the rewritten refs and full-history scans before any force-push. No history was rewritten, no branch or artifact was deleted, and no credential was revoked during this audit.
- Grant an authenticated context that can read the repository API, then inspect repository visibility/settings, all issues and pull requests with their comments/attachments, discussions, wiki, workflow runs/logs, retained artifacts/caches, and integrations. Review artifact contents locally with redacted output.
- Compare the icon chunk with its intended source/export and record a provenance decision. Have the Step 3 reviewer confirm the story transcription and distribution rights for intended jurisdictions.
- Added a pinned, checksum-verified Gitleaks 8.30.1 workflow for pushes, pull requests, weekly scans, and manual runs. It scans full available history and current files/archives with redacted output and read-only permissions. Expanded ignore rules for local credential and signing files, and documented safe local configuration, synthetic fixtures, and screenshot/log handling in `CONTRIBUTING.md` and `SECURITY.md`.
- The existing dependency, workflow pinning, and package-integrity controls from Step 1 are unchanged. GitHub secret scanning and push protection should also be enabled by an authorized maintainer where repository plan/settings permit; their current state could not be inspected.

### Independent review and publication decision

The independent confidentiality pass found no clear accidental organizational disclosure in the text it reviewed, but was not a complete history or binary audit. The binary pass independently identified the opaque branding chunk and the story-rights caveat. The security-review pass reported no vulnerability in its reviewed changes; it was not a substitute for this disclosure audit. An independent code review of the proposed report and safeguards found no significant issues. The local findings above were independently checked against Git refs, commit metadata, and scanner locations.

**Recommendation for Step 2: incomplete / not ready for publication.** The personal address in reachable history is an unresolved confirmed disclosure, and GitHub-hosted resources remain uninspected. Complete the authorized history remediation and GitHub resource review, then repeat the relevant scans and update this report. Keep repository visibility unchanged until those blockers and the icon metadata uncertainty are resolved.

## Step 1 · Dependency security

The fresh full pnpm audit of the original lockfile on December 2, 2026 reproduced the [historical audit](https://github.com/erezak/passalibre/actions/runs/46821531084). The registry reports 19 unique advisories across 21 version findings. Two minimatch advisories each affect two installed versions.

| Full pnpm audit | Critical | High | Moderate | Low | Total findings |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original, pnpm 10.12.4 | 0 | 16 | 5 | 0 | 21 |
| Candidate, pnpm 11.29.0 | 0 | 0 | 0 | 0 | 0 |

### Findings and exposure

All flagged packages are build tooling. The runtime EPUB archive parser uses yauzl. The original lockfile resolves `tar@7.5.24` from `electron-builder → app-builder-lib` and from `electron-builder → app-builder-lib → @electron/rebuild → node-gyp`. The audit printed the direct app-builder-lib path. The lockfile confirms both consumers share the affected tar version. Builder archives and downloaded build tools or native headers enter these paths. A malicious or substituted archive could disrupt a build, escape the intended extraction directory in vulnerable cases, or interfere with the content eventually shipped. The end-user EPUB path is separate.

The two affected minimatch paths are `electron-builder → app-builder-lib → minimatch@10.2.6` and `electron-builder → app-builder-lib → @electron/universal → minimatch@9.0.9`. Patterns and paths used for packaging can affect file selection and build availability. Packaging patterns are repository-controlled, which limits ordinary exposure. The older 3.x and 5.x branches reported by `pnpm why minimatch` fall outside both affected ranges.

The three distinct moderate advisories were remediated. GHSA-g3hv-75wg-m249 could consume build resources processing crafted glob patterns. GHSA-c859-jr93-m5j4 could change the meaning of an escaped pattern and thus select the wrong files in a caller that relies on that API. GHSA-p96f-8xj2-g85p concerned tar metadata framing when processing an untrusted archive. None of these tools handle EPUB content in the shipped application.

| Advisory | Severity | Package | First patched release |
| --- | --- | --- | --- |
| [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) | moderate | minimatch | >=11.0.1 |
| [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4) | moderate | minimatch | >=11.0.8 |
| [GHSA-25mm-r35j-6hgm](https://github.com/advisories/GHSA-25mm-r35j-6hgm) | high | tar | >=8.0.0 |
| [GHSA-mhqm-9wj8-w7r4](https://github.com/advisories/GHSA-mhqm-9wj8-w7r4) | high | tar | >=8.0.0 |
| [GHSA-jmj2-9c5q-vw73](https://github.com/advisories/GHSA-jmj2-9c5q-vw73) | high | tar | >=8.0.0 |
| [GHSA-hqgx-p3r3-2cfg](https://github.com/advisories/GHSA-hqgx-p3r3-2cfg) | high | tar | >=8.0.0 |
| [GHSA-gvrf-jx37-rjv5](https://github.com/advisories/GHSA-gvrf-jx37-rjv5) | high | tar | >=8.0.0 |
| [GHSA-6wwr-g865-f46r](https://github.com/advisories/GHSA-6wwr-g865-f46r) | high | tar | >=8.0.0 |
| [GHSA-4pf9-5fpx-xmr6](https://github.com/advisories/GHSA-4pf9-5fpx-xmr6) | high | tar | >=8.0.0 |
| [GHSA-3wwj-8j6r-q339](https://github.com/advisories/GHSA-3wwj-8j6r-q339) | high | tar | >=8.0.0 |
| [GHSA-98v3-7xjr-fg83](https://github.com/advisories/GHSA-98v3-7xjr-fg83) | high | tar | >=8.0.0 |
| [GHSA-wpwg-r92p-fjjh](https://github.com/advisories/GHSA-wpwg-r92p-fjjh) | high | tar | >=8.0.0 |
| [GHSA-rgjp-p5j7-w36x](https://github.com/advisories/GHSA-rgjp-p5j7-w36x) | high | tar | >=8.0.0 |
| [GHSA-qv2w-fc3h-pm27](https://github.com/advisories/GHSA-qv2w-fc3h-pm27) | high | tar | >=8.0.0 |
| [GHSA-p96f-8xj2-g85p](https://github.com/advisories/GHSA-p96f-8xj2-g85p) | moderate | tar | >=8.0.0 |
| [GHSA-mpg7-vg3p-wc3m](https://github.com/advisories/GHSA-mpg7-vg3p-wc3m) | high | tar | >=8.0.0 |
| [GHSA-ffhw-4r4q-5cwv](https://github.com/advisories/GHSA-ffhw-4r4q-5cwv) | high | tar | >=8.0.0 |
| [GHSA-7c32-79xj-j3jp](https://github.com/advisories/GHSA-7c32-79xj-j3jp) | high | tar | >=8.0.2 |
| [GHSA-72fp-85cc-g945](https://github.com/advisories/GHSA-72fp-85cc-g945) | high | tar | >=8.0.0 |

### Remediation

- Kept Electron and electron-builder at their current locked releases. Electron-builder 26.18.1 and the available 27 prerelease still depended on tar 7 via app-builder-lib at review time. A direct upgrade would leave the high findings open. [Upstream app-builder-lib manifest](https://github.com/electron-userland/electron-builder/blob/f979f0e/packages/app-builder-lib/package.json)
- Scoped tar 8.0.4 to app-builder-lib 26.18.0 and node-gyp 12.4.0. It clears all archived findings, including the advisory fixed in 8.0.2, and meets the 24-hour quarantine. The newer 8.0.5 was still in quarantine on the verification date. Tar uses BlueOak-1.0.0 and remains build-only. Tested builder's file-based archive calls and added the narrow node-gyp streaming adaptation while preserving its checksum stage. [tar v8.0.4 release and migration documentation](https://github.com/isaacs/node-tar/tree/v8.0.4)
- Scoped minimatch 11.0.10 to app-builder-lib 26.18.0 and @electron/universal 2.0.3. It retains the CommonJS exports those consumers use on Node 24. This version declares BlueOak-1.0.0 and remains build-only. [Upstream security advisories](https://github.com/isaacs/minimatch/security/advisories)
- Moved from pnpm 10.12.4 to digest-pinned pnpm 11.29.0 for native CycloneDX SBOM generation and explicit dependency-script decisions. Refer to the [policy](DEPENDENCY-POLICY.md) for the controls and their coverage.

### Verification and independent review

Local verification passed a frozen install into an empty checkout and store, the full and production pnpm audits, TypeScript, the production build, all 77 automated tests, archive creation and extraction, the checksummed node-gyp header download fixture, and Linux AppImage creation. The independent reviewer verified API compatibility and independently tested the streaming extraction and checksum. The review also identified that the prior matrix smoked unpacked builds. The candidate matrix instead installs the NSIS exe, unpacks the macOS ZIP and extracts the Linux AppImage before smoke testing, then retains the tested bytes and runtime inventory.

The [dependency audit](https://github.com/erezak/passalibre/actions/runs/46862148024) and [Desktop CI](https://github.com/erezak/passalibre/actions/runs/46862148040) both passed on [candidate `c801265`](https://github.com/erezak/passalibre/commit/c801265d82b9e7c00c27a28bd7becdce8f552981). Each desktop job passed a frozen install, type checking, production build, 77 automated tests, and source or development-bundle Electron smoke. Linux also passed the packaging archive regression. The [dependency evidence artifact](https://github.com/erezak/passalibre/actions/runs/46862148024/artifacts/15594376978) includes the full audit JSON, both SBOMs, and the license inventories.

| Platform | Distribution smoke test | Retained artifact |
| --- | --- | --- |
| Linux x64 | Extracted AppImage and tested AppRun | [AppImage and evidence](https://github.com/erezak/passalibre/actions/runs/46862148040/artifacts/15595450316) |
| macOS ARM64 | Extracted ZIP and tested the app bundle | [ZIP and evidence](https://github.com/erezak/passalibre/actions/runs/46862148040/artifacts/15595375228) |
| Windows x64 | Installed the NSIS package and tested the installed executable | [Installer and evidence](https://github.com/erezak/passalibre/actions/runs/46862148040/artifacts/15595137318) |

No unresolved registry advisories or audit suppressions were found in the candidate scan. No exception is proposed. The two CycloneDX 1.7 inventories contain 381 full-graph components and 14 production npm components. The installed production license inventory reports MIT. Electron 45.5.0 already includes the fixes for the recent upstream Electron advisories reviewed on December 2. The packaged runtime version inventory supports continued upstream tracking of Electron, Chromium, Node, and V8. Build evidence and archive checksums identify the tested package bytes. [Electron security advisories](https://github.com/electron/electron/security/advisories)

## Verified checkpoint

The [Desktop CI run for `7c6e597`](https://github.com/erezak/passalibre/actions/runs/46523236497) passed source and packaged-executable smoke tests on Windows x64, macOS ARM64, and Linux x64. The [dependency audit](https://github.com/erezak/passalibre/actions/runs/46523236426) passed. The [packaged Linux benchmark](https://github.com/erezak/passalibre/actions/runs/46523236387) completed at all four catalog sizes. See the [baseline and methodology](BENCHMARKS.md#first-packaged-linux-baseline).

## Previous checkpoint

The verified source is [GitHub main at `2afa1df`](https://github.com/erezak/passalibre/commit/2afa1df658bdd382920ea8c2f4b1cf011d22665f), tree `e9b769a714a27d94d73cceee254e3a4c28ba5846`. The working checkout's commit `ebffcb8` has the same tree. The [Desktop CI run](https://github.com/erezak/passalibre/actions/runs/46517084167) passed the production build, TypeScript checks, 14 automated tests, two native Electron smoke tests, and packaging on each runner.

| Runner | Architecture | Packaging command | Result |
| --- | --- | --- | --- |
| Windows | x64 | `package:win` | NSIS build passed |
| macOS | ARM64 | `package:mac` | macOS ZIP build passed |
| Ubuntu 24.04 | x64 | `package:dir` | Unpacked Linux build passed |

Native smoke tests run the app from the checked-out source on each OS and use isolated app profiles. They verify that the shell opens, EPUBs import and display covers, author search works, invalid extension manifests remain isolated, a community palette and a built-in theme apply, and a tab and its search return after restart. The tests intercept the file picker and external-reader handoff at the Electron boundary and compare the managed book with the original byte for byte. A 1,000-record test checks that a keyboard jump across catalog pages reaches the last book, keeps the mounted card count bounded, and preserves the inspector selection.

The run lists zero retained artifacts. Package creation ran as a separate CI step. Installation from the generated packages, launch of those exact packages, system file-picker interaction, and opening a book in a configured reader still require verification. The [latest path-triggered dependency audit at this checkpoint](https://github.com/erezak/passalibre/actions/runs/46515720141) passed the high-severity threshold on `cd3b54a`. See [the threat model](THREAT-MODEL.md) for limits and follow-up.

## Remaining release checks

- **Packaged-app acceptance.** Install or unpack the candidate distribution on Windows, macOS, and Linux. Launch it under a fresh profile, import a complete EPUB using the source file picker, restart, and open the managed copy with a configured reader. Exercise the Linux AppImage target if that is the distribution being offered. Record the build architecture, revision, and results, including any separately offered builds.
- **Visual and accessibility review.** Capture running-app screenshots and evaluate light and dark themes, empty and populated libraries, a minimum-size window, long tab names, and extension failures. Check keyboard and screen-reader navigation in the virtual grid. Review the native focus-retention regression and run a screen-reader pass with a populated library.
- **Extension and theme contract.** The [extension guide](EXTENSIONS.md) describes the stable hooks and constrained resources. Verify install, switching, and removal of the example theme in an installed release package.
- **Performance evidence.** Repeat the [packaged desktop benchmarks](BENCHMARKS.md) on reference hardware and measure startup with cold operating-system caches, total idle memory and representative large imports. Record the host, fixture and results against the budgets.
- **Architecture and security review.** Record the review of the catalog's work, edition and file evolution path, the extension API and execution boundary, EPUB handling, and the release dependency graph. Resolve material issues or list them in the release decision. Keep executable community plugins out of the MVP.
- **Release handoff.** Recheck native CI for the candidate commit. Review the retained binaries, upstream notices, current advisories, and installation guidance before a maintainer publishes a release.

## Scope after v0.1

The MVP is the single local library, EPUB import and retrieval, cover grid and inspector, search, optional tabs, bundled themes, and declarative extensions. The release checks above confirm those flows. The [roadmap](ROADMAP.md) and [Calibre parity tracker](CALIBRE-PARITY.md) define the subsequent native feature scope.
