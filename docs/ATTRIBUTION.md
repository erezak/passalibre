# Copyright and attribution

[Apache License 2.0](../LICENSE) applies to Passalibre's original contributions. The [NOTICE](../NOTICE) records project credits. Contributors retain their applicable copyrights. Third-party works retain the copyright, license, and notices supplied by their authors.

## Contributions and redistribution

- Identify material brought in from outside the project. Record the upstream project, creator or copyright holder, source, license, and applicable notices. Include any notices the material's license requires.
- Check that the proposed use and distribution are compatible with the project's license. Keep upstream headers and notices intact. Remove or replace material whose provenance or permissions cannot be established.
- Passalibre is independently implemented. Do not copy Calibre source, interface assets, or other material subject to terms that are incompatible with the project's distribution. Published format specifications are appropriate interoperability references.
- Include the project license, project notice, and required upstream notices with a release. Follow Apache License 2.0's terms for modified files and redistribution. Ask before using Booklane Labs or Passalibre names or marks beyond ordinary identification or attribution.
- User-imported books and images belong to their respective rights holders. Keep personal or restricted material out of the repository, examples, and public issue attachments.

## Repository materials

| Material | Attribution |
| --- | --- |
| Source, documentation, and example extension manifests | Original Passalibre contributions under the project license. |
| `examples/books/the-evergreen-door.epub` and generated test EPUBs | Synthetic Passalibre fixtures with original cover swatches and sample text. `tests/fixtures.cjs` generates them. |
| `examples/books/the-yellow-wallpaper.epub` | Story by Charlotte Perkins Gilman. Public-domain text in the United States from an anonymous volunteer transcription. See [source and scope](../examples/books/README.md). |
| `resources/branding/icon.png` | Passalibre artwork based on the book-and-portal concept supplied by Erez Korn. |
| `docs/design/` | Passalibre design references with illustrative catalog data. The HTML preview draws geometric placeholder covers rather than using book-cover scans. Confirm that mock data and image sources are appropriate for redistribution. |
| `examples/plugins/examples.lamp-lit/paper.png` | Small texture bundled with the example theme. Record its origin or replace it with a demonstrably original pattern before release. |
| `docs/calibre-9.19-feature-inventory.md` | Passalibre-authored capability inventory based on the cited Calibre manual, release history, and official plugin index. Entries are summarized/paraphrased; no Calibre implementation code is included. Keep implementations independent and review attribution and redistribution scope before release. |
| `patches/node-gyp@12.4.0.patch` | Small adaptation to node-gyp 12.4.0's `lib/install.js`, licensed under MIT. The upstream package's LICENSE contains the required copyright and permission notice; keep it with the dependency and retain this attribution when redistributing the patch. |

## Provenance and rights review

- The story transcription in `the-yellow-wallpaper.epub` is attributed to an anonymous volunteer, but separate permission or licensing terms for that transcription are not recorded. The story is identified as public domain in the United States; confirm intended distribution jurisdictions and transcription rights before release, or replace it with a synthetic fixture.
- The original source/export and rights evidence for the design-reference PNGs and branding artwork are not recorded here. Confirm authorship and redistribution rights, including any AI-generation terms, before release.
- The feature inventory cites public references and describes itself as paraphrased. Have a maintainer or qualified reviewer confirm that its selection and summaries can be distributed with this project before applying the project's Apache-2.0 terms to the repository.

## Dependency notices

Use the versions in [pnpm-lock.yaml](../pnpm-lock.yaml) and the license and notice files shipped with those packages. Packaging must preserve notices for redistributed dependencies. Electron distributions include the Electron and Chromium license material shipped with Electron.

| Dependency | License | Upstream source |
| --- | --- | --- |
| Electron | MIT, with separate notices for bundled components | [electron/electron](https://github.com/electron/electron) |
| React, React DOM, and Scheduler | MIT | [facebook/react](https://github.com/facebook/react) |
| fast-xml-parser | MIT | [NaturalIntelligence/fast-xml-parser](https://github.com/NaturalIntelligence/fast-xml-parser) |
| image-size | MIT | [image-size/image-size](https://codeberg.org/image-size/image-size) |
| yauzl | MIT | [thejoshwolfe/yauzl](https://github.com/thejoshwolfe/yauzl) |

React, React DOM, and Scheduler are embedded in the renderer output. Their shared upstream MIT notice is reproduced here for that distribution.

```text
MIT License

Copyright (c) Meta Platforms, Inc. and affiliates.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
