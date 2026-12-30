# Third-party notices

KemptLeaf's own code and artwork are [MIT licensed](LICENSE). It uses the packages below, which are **not** included in this repository. `pip` downloads them from their own publishers, and each one installs its full license text in its `.dist-info` folder.

Checked on 2026-12-30 against the installed Windows packages for Python 3.15.

## Standard install (`requirements.txt`)

All permissive.

| Package | Version | License | Copyright |
|---|---|---|---|
| [Flask](https://github.com/pallets/flask) | 3.1.3 | BSD-3-Clause | 2010 Pallets |
| [Werkzeug](https://github.com/pallets/werkzeug) | 3.1.9 | BSD-3-Clause | 2007 Pallets |
| [Jinja2](https://github.com/pallets/jinja) | 3.1.6 | BSD-3-Clause | 2007 Pallets |
| [MarkupSafe](https://github.com/pallets/markupsafe) | 3.0.4 | BSD-3-Clause | 2010 Pallets |
| [itsdangerous](https://github.com/pallets/itsdangerous) | 2.2.0 | BSD-3-Clause | 2011 Pallets |
| [click](https://github.com/pallets/click) | 8.5.1 | BSD-3-Clause | 2014 Pallets |
| [blinker](https://github.com/pallets-eco/blinker) | 1.9.0 | MIT | 2010 Jason Kirtland |
| [colorama](https://github.com/tartley/colorama) (Windows only) | 0.4.6 | BSD-3-Clause | 2010 Jonathan Hartley |
| [Pillow](https://github.com/python-pillow/Pillow) | 13.0.0 | MIT-CMU | 1997-2011 Secret Labs AB, 1995-2011 Fredrik Lundh and contributors, 2010 Jeffrey A. Clark and contributors |

### Libraries inside Pillow's prebuilt download

| Library | Version | License |
|---|---|---|
| Brotli | 1.2.0 | MIT |
| FreeType | 2.14.3 | FreeType License (BSD-style) or GPLv2, at the user's choice. KemptLeaf relies on the FreeType License. |
| HarfBuzz | 14.5.0 | MIT (Old MIT) |
| Little CMS | 2.19.1 | MIT |
| libavif | 1.4.2 | BSD-2-Clause, with bundled parts under other permissive licenses |
| libjpeg-turbo | 3.2.0 | IJG and BSD-3-Clause |
| libpng | 1.6.58 | libpng License |
| libwebp | 1.6.0 | BSD-3-Clause |
| OpenJPEG | 2.5.4 | BSD-2-Clause |
| LibTIFF | 4.7.2 | libtiff License |
| XZ Utils (liblzma) | 5.8.4 | 0BSD. Its GPL and LGPL parts are command-line and build tools, not the library. |
| zlib-ng | 2.3.3 | zlib License |

Downloads for macOS and Linux can contain a slightly different set. See the `LICENSE` file installed with Pillow.

## Optional HEIC add-on (`requirements-heic.txt`)

**This add-on includes GPL and LGPL software.** It is not part of the standard install.

| Component | Version | License |
|---|---|---|
| [pillow-heif](https://github.com/bigcat88/pillow_heif) | 1.9.0 | BSD-3-Clause for its own code, 2021-2023 Pillow-Heif contributors. **Its prebuilt downloads are GPLv2 as a whole**, because of the libraries below. |
| [x265](https://github.com/Multicorewareinc/x265) | 4.3 | **GPLv2** |
| [libheif](https://github.com/strukturag/libheif) | 1.23.7 | **LGPLv3** |
| [libde265](https://github.com/strukturag/libde265) | 1.1.3 | **LGPLv3** |
| MinGW-w64 runtime (Windows only) | | GPLv3 with the GCC Runtime Library Exception; MIT and BSD |

KemptLeaf works without this add-on, and this repository contains none of its files. If you distribute KemptLeaf together with it, for example as an installer, the GPL and LGPL terms apply to what you distribute.

## Tests only (`requirements-dev.txt`)

| Package | Version | License | Copyright |
|---|---|---|---|
| [pytest](https://github.com/pytest-dev/pytest) | 9.2.0 | MIT | 2004 Holger Krekel and others |
| [pluggy](https://github.com/pytest-dev/pluggy) | 1.7.0 | MIT | 2015 Holger Krekel |
| [iniconfig](https://github.com/pytest-dev/iniconfig) | 2.3.1 | MIT | 2010-2023 Holger Krekel and others |
| [packaging](https://github.com/pypa/packaging) | 26.4 | Apache-2.0 or BSD-2-Clause | Donald Stufft and individual contributors |
| [Pygments](https://github.com/pygments/pygments) | 2.21.1 | BSD-2-Clause | 2006-2022 the respective authors |
| [pypdf](https://github.com/py-pdf/pypdf) | 7.4.2 | BSD-3-Clause | 2006-2008 Mathieu Fenniak and others |

## Fonts, icons and other assets

None from third parties. KemptLeaf uses fonts already on your computer, and its leaf icon was drawn for this project.
