# Copyright and attribution

Passalibre is a Booklane Labs project founded by Erez Korn. Copyright © 2026 Erez Korn covers original material owned by Erez Korn. [Apache License 2.0](../LICENSE) applies to original Passalibre contributions. Contributors retain their applicable copyrights. Third-party works retain their own copyrights, licenses, and notices. See [NOTICE](../NOTICE) for project credits and [CONTRIBUTING.md](../CONTRIBUTING.md) for submission terms. Booklane is a separate, closed-source product.

## Contributions and redistribution

- Identify material brought in from outside the project. Record the upstream project, creator or copyright holder, source, license, and applicable notices. Include any notices the material's license requires.
- Check that the proposed use and distribution are compatible with the project's license. Keep upstream headers and notices intact. Remove or replace material whose provenance or permissions cannot be established.
- Passalibre is independently implemented. Do not copy Calibre source, interface assets, or other material subject to terms that are incompatible with the project's distribution. Published format specifications are appropriate interoperability references.
- Include the project license, project notice, and required upstream notices with source and application distributions. Follow Apache License 2.0's terms for modified files and redistribution.
- User-imported books and images belong to their respective rights holders. Keep personal or restricted material out of the repository, examples, and public issue attachments.

## Names and marks

Apache License 2.0 permits forks, modification, and redistribution under its terms. Section 6 allows reasonable and customary use of the names and marks to describe the origin of the work and reproduce NOTICE. You may identify a fork as based on Passalibre and credit Booklane Labs. Identify who maintains a fork so users can distinguish it from an official build. Get permission before representing a derivative as an official Passalibre or Booklane Labs release. Booklane's separate product and marks carry their own terms.

## Repository materials

| Material | Attribution |
| --- | --- |
| Source, documentation, and example extension manifests | Original Passalibre contributions under the project license. |
| `examples/books/the-evergreen-door.epub` and generated test EPUBs | Synthetic Passalibre fixtures with original cover swatches and sample text. `tests/fixtures.cjs` generates them. |
| `resources/branding/icon.png` | Passalibre artwork based on the book-and-portal concept supplied by Erez Korn. |
| `docs/design/` | Passalibre design references with illustrative catalog data and placeholder covers. The Step 3 review found no published book-cover scans. |
| `examples/plugins/examples.lamp-lit/paper.png` | Original synthetic paper texture generated for Passalibre. |
| `docs/calibre-9.19-feature-inventory.md` | Passalibre-authored summaries of documented capabilities, with sources for the Calibre manual, release history, and plugin index. The project's license covers its original wording. Calibre and third-party material retain their own terms. |
| `patches/node-gyp@12.4.0.patch` | Small adaptation to node-gyp 12.4.0's `lib/install.js`. The upstream MIT notice is reproduced below for source redistribution. |
| `DCO` | The Linux Foundation and contributors' Developer Certificate of Origin 1.1, reproduced under the document's verbatim-copy permission. |

## Provenance and rights review

The Step 3 review accepted the original synthetic texture, mock design references and cited Calibre inventory for publication. It retained the attribution for the book-and-portal artwork and recorded the maintainer's historical C2PA decision. The [release-readiness report](RELEASE-READINESS.md) records the evidence and its limits.

The historical `the-yellow-wallpaper.epub` is an unbranded edition of Charlotte Perkins Gilman's story. The [Project Gutenberg catalog](https://www.gutenberg.org/ebooks/1952) and [GITenberg edition metadata](https://github.com/GITenberg/The-Yellow-Wallpaper_1952/blob/master/metadata.yaml) identify the text as public domain in the United States. The story body matches the [recorded transcription](https://github.com/GITenberg/The-Yellow-Wallpaper_1952/blob/master/1952.txt) after whitespace normalization. The EPUB has no upstream cover, trademark references, or distribution wrapper. The recorded transcription's front matter contains no edition-specific copyright permission notice. Paragraph 1.C of the [upstream terms](https://www.gutenberg.org/policy/license) permits U.S.-based distributors to redistribute the U.S. public-domain text with Project Gutenberg references removed. Copyright elsewhere depends on local law. The fixture remains in Git history and the current example is synthetic.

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

### node-gyp source patch notice

```text
(The MIT License)

Copyright (c) 2012 Nathan Rajlich <nathan@tootallnate.net>

Permission is hereby granted, free of charge, to any person
obtaining a copy of this software and associated documentation
files (the "Software"), to deal in the Software without
restriction, including without limitation the rights to use,
copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the
Software is furnished to do so, subject to the following
conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES
OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT
HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR
OTHER DEALINGS IN THE SOFTWARE.
```
