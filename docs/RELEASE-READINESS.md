# Passalibre v0.1 release readiness

## Step 3 · Repository history, privacy and intellectual property

**Verdict: FAIL — publication blocked pending human decisions.** This local review found an unclassified, non-placeholder email-like value in an old C2PA manifest retained by Git history. It also found unresolved third-party asset and text-transcription rights. No secrets were detected by Gitleaks, but that does not clear these findings or prove the repository safe.

### Audit record

- **Audited revision:** `578405bada7c93f59f314864249209884ea0220d` (`main`), the clean tree before this audit's documentation changes.
- **Refs and history:** 22 local refs: 2 local branches, 15 `origin/*` refs (6 remote branch heads, 8 pull-request head/merge refs, and `origin/HEAD`), and 5 local checkpoint refs. There are no tags or Git notes. The remote advertised the same 6 branches and no tags. 56 commits are reachable from refs; 5 additional commit objects are unreachable, for 61 commit objects in total. The object database contains 481 blobs and 275 trees.
- **Object coverage:** The unreachable commits were temporarily referenced for scanning and those temporary refs were removed. All 481 blob objects, including the 8 unreachable blobs, were separately extracted and scanned. `git fsck` also reported a local `.DS_Store` entry with an invalid ref name; it is not a Git ref or tracked repository file and did not prevent enumerating the 22 valid refs.
- **LFS:** No `.gitattributes`, LFS pointer, or LFS filter configuration was found. `git-lfs` is unavailable, so no independent remote LFS object listing was obtained.
- **GitHub resources:** The maintainer reported manually checking repository settings/integrations, issues, pull requests, comments, discussions, wiki, Actions logs, artifacts, and caches, with no findings or limitations. The authenticated API remained unavailable to this audit.
- **Tools and commands:** Gitleaks 8.30.1 and TruffleHog 3.100.0 were downloaded from upstream releases and their published checksums verified. At the audited revision, Gitleaks ran redacted current-tree and `git --log-opts='--all --full-history'` scans with archive depth 5, plus a separate archive-aware scan of all 481 blobs. After the audit documentation changes at `ce2960407a92cec09561093a89d2358e90878d99`, Gitleaks was rerun on the current tree, full history (53 commits reported), and all 485 blobs, with zero findings. TruffleHog ran `git file://... --no-verification --no-update --archive-max-depth=5` (1,260 chunks) and filesystem scans of the original and updated blob sets (861 and 868 chunks); it reported the same synthetic URI fixture matches. No candidate values were sent to verification services. Manual checks covered metadata, historical paths, file types, asset metadata, attribution, and license records.

### Findings

| Category | Severity / status | Evidence and disposition |
| --- | --- | --- |
| Historical personal-data-like metadata | **Medium; publication blocker** | The old `resources/branding/icon.png` contains a C2PA/JUMBF `caBX` manifest with one unique non-placeholder email-like value. It does not match the repository's author/committer identities; its owner and authorization are unknown, so the value is omitted here. The manifest also identifies trained-algorithmic media and contains a provider marker, indicating the icon may be AI-generated; model, prompt, and account provenance are not recorded. The chunk occurs in 31 reachable commit trees, starting with `fc2f269` and persisting through the parent of `e819100`. The current icon no longer contains it, but the old blob remains publicly reachable if repository visibility changes. Do not rewrite history without explicit maintainer approval. |
| Commit identity metadata | **Accepted; intentional** | Of 51 commits reachable from `origin/*`, 43 author and 46 committer identities use a non-GitHub-noreply address. The maintainer previously confirmed the long-standing address is intentional and acceptable; values are not repeated. No unexpected address was identified in commit messages or current text. |
| Credentials and authentication secrets | **No confirmed secret; scanner caveat** | Gitleaks reported zero findings in the current public tree, history scan, and all 481 blobs at the audited revision; its post-change scan also found zero in 485 blobs. TruffleHog reported one unique unverified URI candidate in `tests/service.test.cjs:493` (three occurrences among blobs); it is the documented synthetic proxy-authentication fixture using example data. Other email-shaped matches came from lockfile author metadata and the node-gyp patch filename. Verification was deliberately disabled. The historical C2PA email-like value was found by manual inspection, illustrating that scanner silence is not proof of no disclosure. |
| Employer or proprietary source | **No evidence found; cannot certify ownership** | No proprietary Booklane/employer implementation or internal infrastructure was identified in the inspected source, docs, or history. Passalibre identifies Booklane Labs intentionally. Repository evidence alone cannot establish contributor employment rights or compare every line against private source unavailable to this review. |
| “The Yellow Wallpaper” EPUB | **Unresolved rights; publication blocker** | The example contains the complete story and credits an anonymous volunteer transcription. The story is identified as public domain in the United States, but the transcription's separate redistribution terms and rights in all intended jurisdictions are not documented. Obtain evidence of rights or replace the example with synthetic material before public release. |
| Design references and branding artwork | **Unresolved provenance; human review required** | The screenshots display custom mock interfaces and geometric placeholder covers with well-known book titles/authors, not scans of published covers. The logo is attributed to a concept supplied by Erez. The original source/export, authorship evidence, and any AI-generation tool terms for these binary assets are not recorded; confirm rights before release. The stripped C2PA manifest's historical presence is documented above. |
| Example theme texture | **Low; provenance not recorded** | `examples/plugins/examples.lamp-lit/paper.png` is a tiny bundled texture with no metadata or documented source. Confirm it was created for the project or replace it with an original generated pattern. |
| Calibre capability inventory | **Low; legal review required** | `docs/calibre-9.19-feature-inventory.md` is an 87 KB Passalibre-authored inventory with source links to the public manual, release history, and plugin index. It says plugin descriptions are paraphrased and no Calibre source-code audit was performed. No copied implementation code was identified, but a qualified reviewer should confirm the selection/summaries and attribution are appropriate for distribution under the project license. |
| Dependency patch and notices | **No incompatibility found; attribution clarified** | `patches/node-gyp@12.4.0.patch` adapts a small portion of node-gyp 12.4.0, whose package declares MIT. The dependency policy already records its build-only role; attribution documentation now names the patch and license. Production license CI reports MIT packages, and packaging includes `LICENSE`, `NOTICE`, and `docs/ATTRIBUTION.md`. |
| Other repository hygiene | **No inappropriate tracked artifacts found** | No tracked build output, caches, databases, logs, local environment files, private keys, or credentials were found. `.gitignore` excludes local build/release output, environment and credential files, signing material, databases, and `.DS_Store`. Current ignored `dist/`, `release/`, and `node_modules/` files are not tracked or published by a visibility change. |

### Remediation and remaining decisions

- The current icon's `caBX` chunk was removed at the maintainer's request in `e819100`; its pixel data was preserved. This did not remove the chunk from earlier commits. Determine whether the embedded identity is approved for public disclosure. If not, authorize a coordinated history rewrite to remove it from all affected reachable trees, including branches and GitHub-managed pull-request refs, then verify every advertised ref and rescan all objects before any force-push. No history was rewritten, no branch/tag/artifact was deleted, no credential was revoked, and repository visibility was not changed.
- Confirm the transcription and intended-jurisdiction rights for the story EPUB, and establish provenance/redistribution rights (including applicable AI terms) for the design images and branding. If permission cannot be established, replace those assets with synthetic material.
- Have a qualified reviewer confirm the Calibre inventory's summary/selection and the resulting attribution are suitable for publication.
- Commit metadata includes the maintainer's long-standing contact address; the maintainer explicitly accepted it in Step 2. It is intentionally not repeated here.
- Added privacy, third-party provenance, and AI-assisted contribution guidance to `AGENTS.md` and `CONTRIBUTING.md`. Added source/license records and explicit human-review items to `docs/ATTRIBUTION.md`. The existing pinned Gitleaks CI control, Step 1 dependency safeguards, and product behavior are unchanged.
- Verification: `corepack pnpm test` could not bootstrap pinned pnpm 11.29.0 because the npm registry connection timed out. The equivalent local sequence passed: desktop TypeScript compilation, Vite production build, renderer and desktop type checks, and all 77 unit tests with `node --test --test-concurrency=1`. The first parallel test invocation had an Electron binary directory-creation race; the serialized rerun passed. `test:desktop` and package creation were not run because this audit changes documentation only.

### Independent review and limitations

An independent local IP/licensing review found no evidence of proprietary Booklane source, and independently identified the transcription, logo, and design-asset provenance gaps. It could not verify external license terms or authorship. The Step 2 manual GitHub review found no issues as reported by the maintainer; remote API and LFS-object inspection were unavailable. No external proprietary source repository was available for code-similarity comparison, and no private prompt/agent transcripts or asset-generation records are committed. This is an evidence-based repository audit, not a legal opinion or a guarantee that every sensitive item has been found.

**Publication decision: FAIL for now.** Resolve the historical email-like value and the listed rights/provenance questions with the maintainer or qualified reviewer. Keep repository visibility unchanged until the blocker decisions are recorded and the relevant history/assets are rescanned.

## Step 2 · Repository disclosure audit

**Status: complete for Step 2.** The maintainer manually reviewed the GitHub-hosted resources and reported no findings or limitations. The maintainer also confirmed the long-standing contact address in commit metadata is intentional and not a concern; no history rewrite is proposed for it. No repository-visibility change was made.

The Step 3 review below found that the old icon manifest remains in prior commits, including an unclassified email-like value. Step 2's current-file cleanup does not clear this separate historical exposure or authorize a history rewrite.

### Audit record

- **Audited revision:** `3877daa7caaafbe4b712fc5f4df2130998f466e4` (`main`); the worktree was clean before these audit changes.
- **Remediation checkpoint:** `e819100` removed the unexplained icon metadata chunk after the maintainer's request.
- **Local Git scope:** 48 commits reachable from 19 local refs, plus 5 unreachable commit objects; 53 commit objects and 471 blob objects were scanned. The local refs included 2 local branches, 15 `origin/*` refs (6 remote branch heads and 8 pull-request head/merge refs, plus `origin/HEAD`), and 2 local checkpoint refs. There are no tags or Git notes. The remote advertises the same 6 branch heads, 8 pull-request refs, and no tags.
- **Branch review:** `codex/slice-2-workspace` is behind `main` and adds no tree changes. The other four non-main branches are Dependabot update branches; their PR head and merge refs were included in the local Git scan.
- **LFS:** no `.gitattributes` files, LFS pointer files, or LFS configuration were found. `git-lfs` is not installed, so a remote LFS object inventory could not be independently queried.
- **Tools:** Gitleaks 8.30.1 and TruffleHog 3.100.0 were downloaded from their upstream GitHub releases and their published checksums verified. Both scanners ran locally without sending candidate secrets to verification services. Gitleaks scanned the current tree and Git history (`--all --full-history`; 42 commits reported, or 47 with the five unreachable commits temporarily referenced), then separately scanned all 471 unique repository blobs with archive traversal. TruffleHog scanned Git history and the extracted blobs with `--no-verification`. Manual checks reviewed commit identities, messages, file paths, text/configuration matches, workflow definitions, fixtures, and image metadata.

### Findings

| Category | Severity / status | Evidence and disposition |
| --- | --- | --- |
| Personal information in Git metadata | **Accepted; intentional** | 38 of the 46 commits reachable from `origin/*` use the same non-noreply author and committer email. The address is intentionally omitted from this public-safe report. The maintainer confirmed this is a long-standing address and not a concern, so no history rewrite is proposed. The address will remain visible in Git metadata if the repository becomes public. |
| Credential-like scanner matches | **False positives** | Gitleaks found no secret candidates in the current tree, refs' history, or 471 Git blobs. TruffleHog found three unverified URI detections in historical versions of the synthetic proxy-authentication test in `tests/service.test.cjs`; the test uses placeholder/example data, not a live service or credential. A whole-workspace TruffleHog pass also found unverified URI and sample-token matches in ignored `.git`, `node_modules`, and local release output, and reported a parser error on an ignored packaged Electron binary. Those ignored files are not tracked or published by changing repository visibility. Verification was disabled. This evidence does not prove that no secret exists. |
| Organization or internal configuration | **No confirmed disclosure in inspected source** | Manual searches found no confirmed employer infrastructure, internal AI gateway, or corporate proxy configuration. Generic `.example` endpoints and credential-shaped strings are synthetic test data. Public project and Booklane Labs attribution is intentional. |
| Example books and fixtures | **Provenance documented; rights review still needed** | `the-evergreen-door.epub` is documented as synthetic and generated from test fixture code. `the-yellow-wallpaper.epub` contains the complete story; the repository documents U.S. public-domain status and its volunteer transcription source. Rights outside the U.S. and the transcription's redistribution terms were not independently established; include this in the Step 3 intellectual-property review. |
| Branding image metadata | **Remediated** | Per maintainer request, removed the 21,881-byte private `caBX` PNG chunk from `resources/branding/icon.png`. The PNG now contains only `IHDR`, `IDAT`, and `IEND`; chunk CRCs and image decoding validate, dimensions remain 1254×1254, and the concatenated `IDAT` payload hash is unchanged. The documented artwork attribution remains. This metadata cleanup does not independently verify the artwork's provenance or redistribution rights. |
| Other current binary assets | **No unintended disclosure identified in the bounded review** | The two design-reference screenshots and small plugin texture had no common embedded metadata. Their design/example provenance is documented. The binary review did not independently verify every upstream copyright or redistribution claim. |
| GitHub-hosted resources | **Maintainer-reviewed; no findings reported** | `gh` and the GitHub MCP file API returned HTTP 404 for the private repository under the available authenticated context. On December 2, 2026, the maintainer manually inspected repository settings and integrations, issues and pull requests with comments/attachments, discussions, wiki, Actions logs, artifacts, and caches, and reported no findings or coverage limitations. |

### Remediation and safeguards

- **History was not rewritten.** The maintainer confirmed the long-standing commit address is intentional and not a concern, so this audit records it as accepted. No history, branch, or artifact was deleted, and no credential was revoked.
- **GitHub resources:** The maintainer's manual review reported no findings or limitations across repository settings/integrations, issues and pull requests with comments/attachments, discussions, wiki, Actions logs, artifacts, and caches. This records the maintainer's review because those resources were unavailable through the session's authenticated API.
- Have the Step 3 reviewer confirm the story transcription and distribution rights for intended jurisdictions; the icon attribution remains documented, but its source/export history was not independently verified.
- Added a pinned, checksum-verified Gitleaks 8.30.1 workflow for pushes, pull requests, weekly scans, and manual runs. It scans full available history and current files/archives with redacted output and read-only permissions. Expanded ignore rules for local credential and signing files, and documented safe local configuration, synthetic fixtures, and screenshot/log handling in `CONTRIBUTING.md` and `SECURITY.md`.
- The existing dependency, workflow pinning, and package-integrity controls from Step 1 are unchanged. GitHub secret scanning and push protection should also be enabled by an authorized maintainer where repository plan/settings permit; their current state could not be inspected.

### Independent review and publication decision

The independent confidentiality pass found no clear accidental organizational disclosure in the text it reviewed, but was not a complete history or binary audit. The binary pass independently identified the branding chunk and the story-rights caveat; the chunk was subsequently removed at the maintainer's request. The security-review pass reported no vulnerability in its reviewed changes; it was not a substitute for this disclosure audit. An independent code review of the proposed report and safeguards found no significant issues. The local findings above were independently checked against Git refs, commit metadata, and scanner locations.

**Recommendation for Step 2: complete as a current-tree audit; superseded for publication by Step 3.** The current icon metadata was removed and the maintainer reports no findings or limitations in the GitHub-resource review. The Step 3 review subsequently found the old manifest and its email-like value still in reachable history, plus unresolved asset rights. This does not authorize changing repository visibility or proceeding to Step 3.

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
