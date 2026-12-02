# Passalibre v0.1 release readiness

## Publication checklist

| Step | Status | Evidence or remaining work |
| --- | --- | --- |
| 1. Dependency security | PASS | Zero findings in the full candidate audit, frozen installation, and verified distribution packages on three platforms. See [Step 1](#step-1--dependency-security). |
| 2. Git history, secrets and private information audit | PASS | History and blob scans and the maintainer's GitHub resource review are recorded in [Step 2](#step-2--repository-disclosure-audit). The accepted Git author email and C2PA decisions are closed. |
| 3. Independent application security and IP reviews | PASS | Independent reviews and exact final revision CI are recorded in [Step 3](#step-3--independent-application-security-and-intellectual-property-review). |
| 4. Copyright and contribution policy | PASS | Policy, independent review, and distribution checks are recorded in [Step 4](#step-4--copyright-and-contribution-policy). |
| 5. README and actual screenshots | PASS | The README, user guide, seven running-app captures, and independent review are recorded in [Step 5](#step-5--readme-and-actual-screenshots). |
| 6. Issue and PR templates | PASS | Issue Forms, security and user-guide links, privacy guidance, and the concise PR template are verified locally. Independent user, contributor, and maintainer reviews are recorded in [Step 6](#step-6--issue-and-pull-request-templates). The authenticated GitHub UI rendered the chooser and all three forms plus blank issue; no issue was submitted. |
| 7. Public roadmap and limitations | PASS | The independent product direction, implementation-checked roadmap, limitations, documentation links, and final Step 7 CI pass review. See [Step 7](#step-7--public-roadmap-and-limitations). |
| 8. Repository protections | CONDITIONAL PASS | Approved protections that are available privately are active and verified. The public-only ruleset and GitHub security controls are documented for immediate activation after publication. See [Step 8](#step-8--repository-protections) and the [settings inventory and activation procedure](REPOSITORY-PROTECTIONS.md). |
| 9. Final publication-candidate verification | READY FOR PUBLICATION | The latest verified source/workflow candidate, `dc1b68b05a2a729632984a00ecfd3c45ede6f901`, passed exact-candidate Secret scanning, Dependency audit, and three-platform Desktop CI. The maintainer confirmed the reviewed account-level integrations are intentional and accepted the residual risk; no integration names or app-specific permission details are recorded here. Signed-out rendering and public-only controls remain publication-dependent. See [Step 9](#step-9--final-publication-candidate-verification) and the [source publication runbook](PUBLICATION-RUNBOOK.md). |

## Step 5 · README and actual screenshots

**Verdict — PASS.** The README and gallery were verified against the current MVP and the independent reviews found no remaining material issue.

The [README](../README.md) presents Passalibre as a local-first personal ebook library and describes the source-first v0.1 MVP. The existing operational material is now in the [user guide](USER-GUIDE.md) and [build guide](BUILDING.md). The GitHub Releases inventory was empty. The README describes unsigned local builds as a possibility and links to checked source and packaging commands.

The [screenshot capture run](https://github.com/erezak/passalibre/actions/runs/46895183562) built the locked dependencies from revision `2cd22fd760542896e77a6f8ad4177e9e1ae5d44a`. On Ubuntu 24.04, Electron 45.5.0 ran the application in a virtual desktop and captured its window contents at 1500 × 820. The [gallery](screenshots/README.md) contains lossless WebP captures of the two bundled themes, book details, the metadata editor, the workspace with tabs and List view, the built-in EPUB reader, and the declarative Bookbinder demo theme. A temporary application profile held twelve synthetic EPUBs with original cover art and reader text. The Bookbinder theme reuses the repository's original Lamp-lit texture. The [attribution record](ATTRIBUTION.md) documents the materials.

Verification covered a frozen pnpm installation, type checks, the production build, and all 77 automated tests. The Linux capture workflow performed a fresh frozen installation and exercised the running app. The Step 4 matrix separately verified installed or unpacked packages on all three platforms. The link check covered 84 relative Markdown and HTML targets, including all seven image references and the icon. Each capture was decoded and checked for its lossless encoding, dimensions, and absence of embedded EXIF or XMP. The demo screens were inspected for personal information and content provenance. The GitHub CI badge targets the verified Desktop CI workflow on `main`. Checking its anonymous rendering in the published README remains part of Step 9 while the repository is private.

The independent product reviewer checked claims and guide coverage against source, tests, and CI. A separate reviewer approached the page as a first-time visitor and checked the captures, navigation, and readability. Their findings led to a product description above the hero, explicit clone and reader instructions, full-size image links, and a more legible demo theme. The reviewer confirmed the final captures addressed the contrast issue.

## Step 6 · Issue and pull request templates

**Verdict — PASS.** Added GitHub Issue Forms for bug reports, feature requests, and declarative extension/theme issues, plus chooser configuration and a concise pull request template.

The bug form collects the observed and actual behavior, approximate reproduction information, OS, installation route, and optional version, architecture, diagnostics, and context. Required fields permit an unknown platform or installation route; reproduction steps are optional for intermittent or unreproducible issues. The diagnostic instructions describe the implemented route to `application.log` through **Open extensions folder** and explicitly discourage uploading whole logs, credentials, personal books, library databases, or non-redistributable material.

The feature form emphasizes the user problem, requires only that problem, and makes desired outcome, scenarios, workarounds, suggested approaches, and visual context optional. It points to the roadmap without promising acceptance. The extension form captures the extension and source, environment, manifest excerpt, behavior, and optional separate checks for disabling the extension and trying a bundled theme. It routes independent extension defects to their maintainers and accurately states that community extensions are declarative; executable community plugins are not supported.

The chooser keeps blank issues enabled. It links directly to the private vulnerability reporting route and to `SECURITY.md`, preserving the existing fallback: if private reporting is unavailable, request a secure contact method in a blank issue without publishing vulnerability details. It also links to the user guide. The PR template asks for summary, motivation, applicable issue, changes/trade-offs, verification, meaningful screenshots, and relevant compatibility, limitation, and documentation notes. Its short checklist does not require issue-first workflow, AI disclosure, prompt logs, or DCO sign-off.

Three independent reviewers assessed the templates from a first-time reporter, prospective contributor, and maintainer perspective. Their material suggestions were incorporated: reproduction is optional when unavailable; feature outcome is optional; extension comparisons are optional and separated; the extension form collects OS; log guidance limits uploads to relevant excerpts; installation options distinguish a locally built package from running from source; and the PR checklist is explicitly conditional.

**Verification and limitations:** YAML syntax, Issue Form field structure, required-value configuration, option lists, and local paths are validated in the repository. The available repository labels were inspected: `bug`, `enhancement`, `documentation`, and `good first issue` already exist, among other labels; there is no extension-specific label. Templates do not declare or depend on labels. The authenticated GitHub UI rendered the chooser, bug report, extension/theme issue, feature request, and blank issue forms; no issue was submitted. The private vulnerability-report link is present, but `/security/advisories/new` returned Page not found while the repository is private. Verify public-only reporting availability after publication; retain the `SECURITY.md` fallback and do not create speculative issues or PRs for verification.

The four named workflows all completed successfully on `a475a21a698d15470b036e87414d45c550f33a42`: [Secret scanning](https://github.com/erezak/passalibre/actions/runs/46896170774), [Dependency audit](https://github.com/erezak/passalibre/actions/runs/46896170767), [Application screenshots](https://github.com/erezak/passalibre/actions/runs/46896170893), and [Desktop CI](https://github.com/erezak/passalibre/actions/runs/46896170797). On the Step 6 commit `dd025241f132fcfa63c86cb03753b22132faeb22`, [Secret scanning](https://github.com/erezak/passalibre/actions/runs/46901652489), [Dependency audit](https://github.com/erezak/passalibre/actions/runs/46901652398), and [Desktop CI](https://github.com/erezak/passalibre/actions/runs/46901652386) also completed successfully. The Application screenshots workflow did not run on the Step 6 commit because its path filter only triggers for changes to its workflow and screenshot capture sources; none were changed. No repository settings or labels were modified.

## Step 7 · Public roadmap and limitations

**Verdict — PASS.** The README and roadmap present Passalibre as an independent local-first library with its own user-centered direction. `docs/ROADMAP.md` separates verified v0.1 workflows, proposed near-term priorities toward a minimum marketable product, and later exploratory capabilities; it makes no schedule or delivery promises and does not link to comparative engineering references. `docs/LIMITATIONS.md` documents the current product boundaries and practical workarounds. `docs/PROGRESS.md` is explicitly identified as historical evidence. The engineering capability tracker and detailed inventory remain intact as separate engineering references.

**Reviewed documentation revision:** `b0910348825245d588ec96a8adc6b6bbae3d7e7b`.

The roadmap prioritizes navigation and discovery, then catalog adaptability, reading, library care and portability, and cross-platform desktop polish. The rationale accounts for current paged search and workspace architecture, catalog migration/data-safety dependencies, the content-security work involved in richer reading, and the need for real platform acceptance before broadening distribution. These are proposals, not approved milestone commitments. Later opportunities—wider formats, editing/conversion, device and service integrations, automation, server access, broader extensions, an ecosystem, and possible Booklane integration—are expressly exploratory or separate product decisions.

Three independent reviewers covered product strategy, implementation accuracy, architecture/feasibility, user and contributor clarity, and documentation consistency. The strategy reviewer found the proposed priority order coherent and appropriately qualified. The implementation reviewer corrected the library/profile storage description: extension data is inside the library folder, while workspace and network state are in the separate profile. The documentation reviewer prompted clearer distinction between source and package smoke coverage and removal of links from the public roadmap/limitations into maintainer-facing release evidence. No material review findings remain.

**Verification:** Confirmed the documented app workflows against the current user guide, source, test suite, desktop CI workflow, and engineering tracker. Verified relative links across README, roadmap, limitations, progress, and this report; confirmed README and public roadmap contain no competitor-name references or competitor-based positioning. GitHub CI builds packages and smoke-tests source runs and produced packages across macOS, Windows, and Linux. On final Step 7 revision `9d7021ee6bff6a06d2dfe95dcf184c4144ae3be0`, Secret scanning (`46907029545`), Dependency audit (`46907029514`), and Desktop CI (`46907029616`) all completed successfully; all three desktop matrix jobs passed. Application screenshots and Desktop Performance did not run because their path filters did not match, and neither is a pull-request check. Step 6 CI evidence remains recorded above.

**Remaining verification:** No Step 7 product/documentation check remains. The separate GitHub issue-form rendering check is tracked under Step 9.

## Step 4 · Copyright and contribution policy

**Verdict — PASS.** The review found no remaining material licensing or contribution-policy blocker.

Apache-2.0 is the project license. The original project copyright is Copyright © 2026 Erez Korn. Community contributors retain their applicable copyrights. Third-party notices, including the MIT notice for the source-distributed node-gyp patch, are tracked in [Attribution](ATTRIBUTION.md). The [contribution guide](../CONTRIBUTING.md) permits AI assistance under the same review and licensing expectations, and recommends the verbatim [DCO 1.1](../DCO) as optional. A mandatory DCO would require a separate maintainer decision.

Historical EPUB evidence: Git blob `6b1cab1884364b37e804a51d17db7c8e54e389d0`. The recorded GITenberg source SHA-256 `8646a58ee3663ba65f45c3a7e004dd208722efcb47b7638ba370cb1b61f8b945` matched the earlier example README. All 266 story paragraphs matched the source after whitespace normalization. The file contains Passalibre's EPUB wrapper and story text without the upstream distribution preamble, footer, cover, or marks. The [attribution record](ATTRIBUTION.md#provenance-and-rights-review) records the U.S. redistribution basis and its geographic limit. The decision to remove the fixture from the current tree stands.

The independent reviewer verified the verbatim DCO and node-gyp MIT notice, corroborated the historical EPUB evidence, and reviewed the contribution, branding, and governance policies. The review clarified Git sign-off identity, retained the existing privacy safeguards, and distinguished preliminary audit findings from final dispositions.

Verification included byte-for-byte comparison with the official Apache 2.0 and DCO texts, repository-relative policy link and package metadata checks, a Git source-archive inventory, and fresh Linux directory packaging. The Linux package contains the exact project license, notice and attribution files as well as the Electron and Chromium notices. Each of its 13 packaged npm dependencies includes a license file. Type checks, the production build, and all 77 automated tests passed.

The final Step 4 revision `b4a417a62dc2054ebff715fb98b43dd305a0915d` passed [Desktop CI](https://github.com/erezak/passalibre/actions/runs/46892528050), [secret scanning](https://github.com/erezak/passalibre/actions/runs/46892527571), and the [dependency audit](https://github.com/erezak/passalibre/actions/runs/46892527466). Desktop CI verified the Linux AppImage, macOS ZIP, and Windows NSIS installation.

## Step 3 · Independent application security and intellectual property review

**Verdict: PASS — no unresolved, realistically exploitable application security or material intellectual property blocker was identified.** Publication readiness still requires the separate maintainer visibility decision and the repository-specific safeguards documented here.

The maintainer accepted the historical C2PA watermark and personal Git author metadata. These findings are closed and are not publication blockers; they are not being reopened or rewritten.

### Independent application and IP review

**Candidate implementation revision:** `1c231a8338f2d02358f833d5482390a5a7fa59fa`. Independent read-only reviewers examined the Electron boundary, EPUB/archive/XML/image handling, SQLite and managed filesystem operations, metadata/cover networking and proxy behavior, community extension trust boundaries, and intellectual-property/licensing obligations. Reviewers reconciled conclusions against source code and existing tests.

| Review area | Actual coverage | Result |
| --- | --- | --- |
| Electron architecture | Main process, renderer, preload, IPC, CSP, navigation, protocols and desktop smoke coverage | No confirmed vulnerability |
| Untrusted EPUB content | ZIP paths, XML/XHTML parsing, archive limits, malformed files and cover/image validation | No confirmed vulnerability |
| Filesystem and persistence | SQLite transactions, managed files, symlinks, imports, exports, concurrency and recovery | No confirmed vulnerability; local race and partial-export concerns are low defense-in-depth issues |
| Networking and privacy | Metadata and cover providers, redirects, proxy/TLS, auth, logging and route changes | No confirmed vulnerability; provider disclosure is user-initiated |
| Community extensions | Manifest validation, stylesheet compilation, assets, protocol isolation and tests | No confirmed vulnerability |
| IP and licensing | License/dependency notices, source and fixture provenance, packaging, example EPUB, branding/design assets and Calibre inventory | No confirmed incompatible license or unauthorized proprietary implementation identified |

No confirmed critical or high-severity application vulnerability was found. The filesystem reviewers identified only conditional local races and partial-export behavior with low realistic impact. No security fix was justified by confirmed exploit evidence.

### Intellectual property remediation

- Removed `examples/books/the-yellow-wallpaper.epub`, whose anonymous volunteer transcription had no recorded separate redistribution license. The example suite now uses `examples/books/the-evergreen-door.epub`, an explicitly synthetic fixture.
- Replaced `examples/plugins/examples.lamp-lit/paper.png` with a newly generated 64×64 synthetic Passalibre texture with no embedded metadata.
- Updated `docs/ATTRIBUTION.md` and `examples/books/README.md` so the repository no longer attributes or distributes the uncertain transcription.
- The Passalibre icon remains attributed to the book-and-portal concept supplied by Erez Korn. The historical C2PA watermark is an accepted maintainer decision and is not a licensing or publication blocker.
- Design references use geometric placeholder covers and mock catalog data; no published-cover scan was identified. The Calibre inventory contains cited public factual/feature descriptions and independently described behavior, not identified implementation code.
- The Apache 2.0 license and project notice remain intact. The macOS package directory contains Electron and Chromium license files, and the packaged app archive contains `LICENSE`, `NOTICE`, and `docs/ATTRIBUTION.md` content.

### Verification

- **Type checks:** Passed for desktop and renderer.
- **Production build:** Passed with Vite 7.3.8.
- **Unit/integration tests:** 77/77 passed in the final serial run.
- **Desktop smoke tests:** 5/5 passed after updating the texture-size assertion to match the synthetic 64×64 PNG.
- **Packaging:** macOS arm64 directory packaging passed; signing was not configured. The package contains Electron and Chromium license resources and the app archive contains project/license attribution content.
- **Gitleaks:** Gitleaks 8.30.1 current-tree and full-history scans found zero findings. The history scan reported 50 commits.
- **TruffleHog:** Previous repository scans found only unverified synthetic proxy URI matches with verification disabled; no confirmed secret finding was identified.
- **Dependency audit:** Step 1 established zero findings for the candidate dependency graph. A repeated live registry audit was attempted during Step 3 but could not complete because registry connections timed out. This does not change the lockfile or invalidate the existing Step 1 candidate audit.
- **CI:** The final Step 3 revision `0de190049fe70cb1fa8b3255996b4a31469fae89` pins the implementation reviewed at `1c231a8`. Its [Desktop CI](https://github.com/erezak/passalibre/actions/runs/46890309999) passed on Linux, macOS, and Windows. [Secret scanning](https://github.com/erezak/passalibre/actions/runs/46890309886) and the [dependency audit](https://github.com/erezak/passalibre/actions/runs/46890310010) also passed on the same revision.

### Maintainer-accepted Step 3 risks

The historical C2PA watermark and the maintainer's personal Git author email are intentionally public and acceptable. No history rewrite or metadata removal is required or proposed for these findings.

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
| Historical C2PA watermark | **Closed; maintainer-accepted** | The old `resources/branding/icon.png` has an intentional C2PA/JUMBF watermark. Its historical presence is accepted and is not a publication blocker. No history rewrite or additional metadata removal is authorized or proposed. |
| Commit identity metadata | **Accepted; intentional** | Of 51 commits reachable from `origin/*`, 43 author and 46 committer identities use a non-GitHub-noreply address. The maintainer previously confirmed the long-standing address is intentional and acceptable; values are not repeated. No unexpected address was identified in commit messages or current text. |
| Credentials and authentication secrets | **No confirmed secret; scanner caveat** | Gitleaks reported zero findings in the current public tree, history scan, and all 481 blobs at the audited revision; its post-change scan also found zero in 485 blobs. TruffleHog reported one unique unverified URI candidate in `tests/service.test.cjs:493` (three occurrences among blobs); it is the documented synthetic proxy-authentication fixture using example data. Other email-shaped matches came from lockfile author metadata and the node-gyp patch filename. Verification was deliberately disabled. The historical C2PA email-like value was found by manual inspection, illustrating that scanner silence is not proof of no disclosure. |
| Employer or proprietary source | **No evidence found; cannot certify ownership** | No proprietary Booklane/employer implementation or internal infrastructure was identified in the inspected source, docs, or history. Passalibre identifies Booklane Labs intentionally. Repository evidence alone cannot establish contributor employment rights or compare every line against private source unavailable to this review. |
| “The Yellow Wallpaper” EPUB | **Closed** | Step 3 removed the EPUB as a precaution and switched tests to the synthetic Evergreen Door fixture. Step 4 corroborated the historical unbranded story's U.S. redistribution basis against the recorded edition and upstream terms. |
| Design references and branding artwork | **Low residual; accepted as project-authored/reasonable reference material** | The screenshots use mock interfaces and geometric placeholder covers, not published-cover scans. The icon's concept is attributed to Erez Korn; no proprietary source code or asset scan is identified. |
| Example theme texture | **Closed; replaced** | Uncertain provenance prompted replacement. The current `paper.png` is the original 64×64 synthetic Passalibre texture. |
| Calibre capability inventory | **Closed; retained with attribution** | The inventory is an 87 KB Passalibre-authored feature reference with sources for the manual, release history, and plugin index. Step 3 identified paraphrased descriptions and no copied implementation code. Step 4 clarified that the project's license covers the original wording and that source material retains its own terms. |
| Dependency patch and notices | **No incompatibility found; attribution clarified** | `patches/node-gyp@12.4.0.patch` adapts a small portion of node-gyp 12.4.0, whose package declares MIT. The dependency policy already records its build-only role; attribution documentation now names the patch and license. Production license CI reports MIT packages, and packaging includes `LICENSE`, `NOTICE`, and `docs/ATTRIBUTION.md`. |
| Other repository hygiene | **No inappropriate tracked artifacts found** | No tracked build output, caches, databases, logs, local environment files, private keys, or credentials were found. `.gitignore` excludes local build/release output, environment and credential files, signing material, databases, and `.DS_Store`. Current ignored `dist/`, `release/`, and `node_modules/` files are not tracked or published by a visibility change. |

### Remediation record

- The earlier audit removed the example EPUB from the current tree as a precaution. Step 4 records the rights basis for the historical copy. No history rewrite or credential revocation was performed.
- The existing icon and design references remain as documented project concepts and mock design material.
- Retained the Calibre inventory as a cited, independently worded reference. The audit's initial request for further review was superseded by the final Step 3 assessment and Step 4 attribution clarification.
- Commit metadata includes the maintainer's long-standing contact address; the maintainer explicitly accepted it in Step 2. It is intentionally not repeated here.
- Added privacy, third-party provenance, and AI-assisted contribution guidance to `AGENTS.md` and `CONTRIBUTING.md`. Added source/license records and explicit human-review items to `docs/ATTRIBUTION.md`. The existing pinned Gitleaks CI control, Step 1 dependency safeguards, and product behavior are unchanged.
- In the earlier documentation-only audit, `corepack pnpm test` could not bootstrap pinned pnpm 11.29.0 because the npm registry connection timed out. The equivalent local sequence passed: desktop TypeScript compilation, Vite production build, renderer and desktop type checks, and all 77 unit tests with `node --test --test-concurrency=1`. The first parallel test invocation had an Electron binary directory-creation race; the serialized rerun passed. That earlier audit did not run `test:desktop` or create packages. The final Step 3 results appear in the verification section above.

### Independent review and limitations

An independent local IP/licensing review found no evidence of proprietary Booklane source, and independently identified the transcription, logo, and design-asset provenance gaps. It could not verify external license terms or authorship. The Step 2 manual GitHub review found no issues as reported by the maintainer; remote API and LFS-object inspection were unavailable. No external proprietary source repository was available for code-similarity comparison, and no private prompt/agent transcripts or asset-generation records are committed. This is an evidence-based repository audit, not a legal opinion or a guarantee that every sensitive item has been found.

**Publication decision: PASS for this Step 3 gate.** The accepted C2PA and Git identity decisions are closed, and the identified uncertain example transcription and texture provenance have been removed or replaced. Repository visibility remains unchanged by this audit.

## Step 2 · Repository disclosure audit

**Status: complete for Step 2.** The maintainer manually reviewed the GitHub-hosted resources and reported no findings or limitations. The maintainer also confirmed the long-standing contact address in commit metadata is intentional and not a concern; no history rewrite is proposed for it. No repository-visibility change was made.

The Step 3 review found that the old icon manifest remains in prior commits. The maintainer later confirmed that its C2PA watermark and the personal Git author email are intentionally public and acceptable. Step 2's current-file cleanup therefore remains a valid non-destructive remediation and does not require history rewriting.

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

The implemented scope is documented in the [README](../README.md) and [user guide](USER-GUIDE.md): local EPUB import and library management, cover-grid and list views, metadata editing, search, workspaces and tabs, bundled themes, the built-in EPUB reader, and declarative extensions. The [roadmap](ROADMAP.md) distinguishes those current capabilities from future work. The release checks above verify the advertised current flows.

## Step 8 · Repository protections

**Verdict — CONDITIONAL PASS.** The maintainer approved the target protections. SHA-pinned Actions, Dependabot alerts, and Dependabot security updates are active and verified; the Gitleaks workflow now has a 15-minute timeout. The effective default workflow token is read-only, and the five required check contexts were observed on completed pull-request-capable workflows. No confirmed workflow vulnerability was found by the independent security review.

The ruleset API returns HTTP 403 while the repository is private, and the fork-workflow approval setting is unavailable through the private-repository API. Native secret scanning/push protection and CodeQL could not be activated or verified. The private vulnerability-report link in the authenticated issue chooser returned Page not found while private; verify the feature after publication and retain the documented `SECURITY.md` fallback. The exact approved `main` ruleset, publication-dependent settings, verification commands, and recovery steps are in [Repository protections](REPOSITORY-PROTECTIONS.md). No paid subscription or visibility change is required by this checkpoint.

**Final Step 7 CI checkpoint:** `9d7021ee6bff6a06d2dfe95dcf184c4144ae3be0` passed Secret scanning (`46907029545`), Dependency audit (`46907029514`), and Desktop CI (`46907029616`), including Linux, macOS, and Windows matrix jobs. Path-filtered screenshots and performance workflows did not run. The independent reviewers found the checks suitable for ordinary pull requests and no material contributor-policy conflict.

**Maintainer decision:** Approved the PR-required ruleset with one approval for external contributions and an owner-only pull-request bypass, required CI checks, and read-only workflow permissions. All merge methods and the established optional DCO, AI-assistance, and issue-first policies remain unchanged.

**Remaining action:** After the maintainer's separate visibility decision, activate and verify the ruleset, first-time outside-contributor workflow approval, native secret scanning/push protection, CodeQL default analysis, and private vulnerability reporting as available. This is a conditional checkpoint, not a claim that those controls are currently active.

## Step 9 · Final publication-candidate verification

**Verdict: CONDITIONAL — NOT YET READY.** The synchronized source candidate at the start of this step was `e697465455f261341449d17cd79a2b6b12562518` (`origin/main`), with a clean worktree and no local/remote divergence. Its exact-commit Secret scanning run `46920535198`, Dependency audit run `46920535474`, and Desktop CI run `46920535851` all passed. Desktop CI passed Linux x64, macOS ARM64, and Windows x64 package creation and packaged-executable smoke tests. The dependency artifact records zero advisories, CycloneDX inventories of 381 full-graph and 14 production components, and a passing production-license check.

All three exact-candidate application packages were downloaded, checksum-verified against their build evidence, and inspected before artifact deletion. Linux AppImage SHA-256: `855d8cb574b90a7be84d9a4c841ecf33ad7a10cb9e69f15e61935bdec6ff851a`; macOS ZIP: `6e8971b0716582a83ec21c0aaa08d7afc1561033fa0b768c2865c7a5433b335f`; Windows installer: `7468a700f967b037909a4b2c81df4ba3f8d31d5afbab1e4a6e334cc339512ffc`. Their build evidence identifies the candidate SHA, pnpm 11.29.0, Node 24.22.3, Electron 45.5.0, and Chromium 156.0.8078.109. Linux and macOS lockfile hashes match the committed bytes; Windows' hash matches the CRLF-normalized checkout. Its different raw hash is benign Windows line-ending normalization, not dependency drift.

Each packaged app archive contains 292 files, including `LICENSE`, `NOTICE`, and `docs/ATTRIBUTION.md`; the macOS and Windows app bundles also include Electron and Chromium notices. Six source maps per app archive and common credential/token/private-key/credentialed-URL and Unix/Windows developer-home-path patterns were checked without matches. The macOS app archive is byte-identical to Linux. Windows differs in six text files: five differences normalize exactly as CRLF line endings; the remaining renderer HTML difference is one additional blank line. No package disclosure finding was identified. CI packages were built and smoke-tested, but not manually accepted on physical Windows/Linux devices.

The original inventory held 75 artifacts: 54 application packages, 18 dependency-evidence artifacts, and 3 screenshots. At the maintainer's explicit authorization, exactly the 54 `passalibre-verified-*` package artifact IDs (18 per platform) were deleted at `2026-12-02T17:26:38Z`; a follow-up inventory confirmed zero package artifacts and 21 other artifacts remaining. No dependency-evidence or screenshot artifact was deleted. The Desktop CI workflow now uploads only `build-evidence.json` and `runtime.json`, while it continues to build, install/extract, smoke-test, and hash each platform package. This preserves CI and package-integrity verification without retaining downloadable application binaries.

All 18 retained dependency-evidence and 3 screenshot artifacts were downloaded and scanned locally; no token, cloud-key, private-key, or credentialed-URL patterns matched. The screenshot artifacts contain 21 WebP images. Fourteen images in two artifacts are byte-identical to current tracked screenshots. The remaining seven are earlier captures; they were visually reviewed and show the same synthetic book data and an earlier Lamp-lit theme. That artifact's capture revision uses the same synthetic theme texture as the current tree. No EXIF, XMP, or ICCP metadata chunks were found.

The runbook also covers the current repository inventory: no tags, zero issues, no Discussions, and four open Dependabot pull requests without comments or reviews. Their four branch refs correspond to the open PRs; each diff changes only `package.json` and `pnpm-lock.yaml`, and local pattern scans found no credential or developer-home matches. The only other non-Dependabot branch, `codex/slice-2-workspace`, is 54 commits behind `main` with no unique commits or tree changes; it was not deleted. Repository webhooks, environments, and deployments are empty. Account-level GitHub App and OAuth settings were reviewed in the authenticated browser. The maintainer confirmed the reviewed grants are intentional and accepted the account-level residual risk. No integration settings were changed; names and app-specific permission details are intentionally omitted from this public report.

The three Step 8 candidate workflow logs and all 110 other currently accessible completed Actions logs (113 total) were scanned locally for common credential patterns; none matched. The older Windows profile-path matches were reviewed across all 51/51 older completed Desktop CI logs: 400 references used the standard `runner` profile and 44 used `RUNNER~1`, the Windows 8.3 short-name alias for the hosted runner's `runneradmin` profile. Every match had an `AppData` or `work` suffix. No personal Windows profile path was identified. All 655 home-directory references across the 29 historical Dependency audit logs used the standard GitHub-hosted `/home/runner` path; no other home-directory component appeared. The exact candidate workflow logs had no developer-home path matches.

**Source/workflow candidate CI and artifacts:** The workflow/documentation candidate `e4ab4a6b663495eaf76f24dc4295c151259992c3` passed Secret scanning (`46934577981`), Dependency audit (`46934577954`), and Desktop CI (`46934577952`). All three Desktop CI jobs passed: Linux x64, macOS ARM64, and Windows x64, including package creation and packaged-executable smoke tests. The dependency artifact records zero advisories, 381 full-graph and 14 production CycloneDX components, and a passing production-license check. The three platform build-evidence records match this commit, include package SHA-256 values, and agree with runtime inventories (Node 24.22.3, Electron 45.5.0, Chromium 156.0.8078.109). The artifacts contain only `build-evidence.json` and `runtime.json`; no package binaries were retained. The post-e4ab inventory contains 25 artifacts: 3 package-evidence artifacts, 19 dependency-evidence artifacts, and 3 screenshot artifacts, with zero `passalibre-verified-*` binaries. The new dependency and package evidence artifacts and all three candidate workflow logs were scanned locally for common credential patterns without matches; the candidate logs contained no unclassified developer-home paths.

**Prior publication-candidate CI and artifacts:** The candidate before the report-only update, `f7ff00c1be73a86d8485449ff71558e3ab236925`, passed Secret scanning (`46935149800`), Dependency audit (`46935149857`), and Desktop CI (`46935149813`). Linux x64, macOS ARM64, and Windows x64 package creation and packaged-executable smoke tests all passed. Its dependency evidence records zero advisories, 381 full-graph and 14 production CycloneDX components, and a passing production-license check. All three platform evidence records match `f7ff00c`, contain package hashes, and agree with runtime inventories (Node 24.22.3, Electron 45.5.0, Chromium 156.0.8078.109); only JSON evidence was retained. The post-f7ff inventory contains 29 artifacts: 6 package-evidence artifacts, 20 dependency-evidence artifacts, and 3 screenshot artifacts, with zero application-package binaries. The final-candidate dependency/package artifacts and workflow logs were scanned locally without credential-pattern matches or unclassified developer-home paths.

**Prior verified source/workflow candidate and artifacts:** `2f13adbf0e38805af8a510e4c7d910dd69e606e3` passed Secret scanning (`46935472692`), Dependency audit (`46935472691`), and Desktop CI (`46935472686`). Linux x64, macOS ARM64, and Windows x64 package creation and packaged-executable smoke tests all passed. The dependency evidence records zero advisories, 381 full-graph and 14 production CycloneDX components, and a passing production-license check. All three platform build-evidence records match this candidate, include package SHA-256 values, and agree with runtime inventories (Node 24.22.3, Electron 45.5.0, Chromium 156.0.8078.109). The full retained-artifact inventory contains 33 artifacts: 9 package-evidence, 21 dependency-evidence, and 3 screenshot artifacts; no application-package binaries were retained. The candidate evidence and workflow logs were scanned locally without credential-pattern matches or unclassified developer-home paths.

**Latest verified source/workflow candidate and artifacts:** `dc1b68b05a2a729632984a00ecfd3c45ede6f901` passed Secret scanning (`46964597818`), Dependency audit (`46964597809`), and Desktop CI (`46964597824`). Linux x64, macOS ARM64, and Windows x64 package creation and packaged-executable smoke tests all passed. The dependency evidence records zero advisories, 381 full-graph and 14 production CycloneDX components, and a passing production-license check. All three platform build-evidence records match this candidate, include package SHA-256 values, and agree with runtime inventories (Node 24.22.3, Electron 45.5.0, Chromium 156.0.8078.109). The retained-artifact inventory contains 37 artifacts: 12 package-evidence, 22 dependency-evidence, and 3 screenshot artifacts; no application-package binaries were retained. The final candidate evidence was scanned locally without credential-pattern matches or unclassified developer-home paths.

**Local validation:** Node.js `24.21.0` and pnpm `11.29.0` match the project configuration. A frozen install passed. Desktop and renderer type checking passed, the production build passed, all 77 automated tests passed serially, and all 5 Electron desktop smoke tests passed. The `pnpm test` wrapper could not bootstrap the same pinned pnpm version through Corepack because the npm registry connection timed out; the equivalent direct pnpm build and test commands passed.

**Repository identity:** The repository metadata included the topic `calibre-alternative` and the unsupported claim topic `plugin-system`. Both topics were removed; `README.md` and `docs/ROADMAP.md` remain free of competitor positioning, and the README correctly states that executable community plugins and official binaries are not available. The remote description and remaining topics were reviewed. No issues, PRs, discussions, branches, tags, or Git history were deleted. The 54 retained package artifacts were deleted only after the maintainer explicitly authorized that action.

**Independent final review:** Security/confidentiality/supply-chain, licensing/contribution policy, CI/package evidence, public documentation, and repository-protection procedure were independently reviewed. No confirmed application or workflow vulnerability, new licensing/policy blocker, or material public-documentation claim issue was identified. The duplicate-ruleset risk was addressed in the activation procedure. Candidate artifact inspection found no package disclosure; the 54 old package artifacts were removed only after the maintainer authorized that exact deletion. Authenticated issue-form rendering passed. Signed-out README rendering and private vulnerability-reporting availability remain publication-dependent checks.

**Accepted risks and limits:** The historical C2PA watermark, maintainer Git author metadata, and the reviewed account-level integration grants remain accepted. The maintainer confirmed the integrations are intentional; integration names and app-specific permission details are deliberately omitted from this public record. DCO is optional; AI-assisted contributions are permitted. Application security reviews found no confirmed exploitable vulnerability but are not a guarantee of absence. Manual native installation, visual/accessibility and screen-reader acceptance, signing, update service, official binary distribution, and full post-publication GitHub controls are separate work. None is claimed complete by automated CI.

**Publication decision: READY FOR PUBLICATION.** Steps 1–7 remain PASS; Step 8 is a conditional pass because public-only controls require activation after visibility changes. The reviewed account-level integrations are an accepted maintainer risk, not an unresolved blocker. The exact-candidate evidence above supports source publication readiness; signed-out rendering and public-only controls remain post-publication verification. This recommendation does not authorize changing visibility, publishing binaries, creating an official release, or announcing the project. Obtain separate maintainer authorization before any visibility change. The [source publication runbook](PUBLICATION-RUNBOOK.md) records the ordered pre- and post-visibility procedure and distinguishes source publication from future binary release authorization.
