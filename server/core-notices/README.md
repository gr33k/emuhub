# Supplemental Web core notices

This directory preserves upstream texts from the source revisions listed in
sources.json. The index records the original URL and SHA-256 for each file.
Read these alongside the notices inside each core and the source distribution.
The texts apply to their respective projects, not to EmuHub as a whole.

- FBNeo: use the full src/license.txt notice, not just its LICENSE.md pointer.
- RetroArch: the COPYING file also applies to the Genesis Plus GX companion's
  pinned frontend revision.
- The parallel-n64 files here cover individual components, not the whole core.
- Opera includes the opening FreeDO license and author credits from opera_3do.c.
  The index includes both excerpt and full source file hashes.
- Virtual Jaguar's docs/README and GPLv3 are from the archive's pinned source.
- web-builds.json pairs 13 Web payloads with source archives and SHA-256
  checksums. All 13 have embedded revision markers. The prior TyrQuake
  v0.62 binary without a core marker is not covered by the rebuild.
- FB Alpha 2012, CPS1 and Neo Geo have byte-identical full notices.
- identicalSources lists additional pinned files with exactly the same
  bytes as a notice we already include.
- Ishiiruka's full revision and Flycast's short revisions were found in the
  binaries. VitaQuake2's LICENSE matches the source revision recorded for
  the four July builds. Quasi88's LICENSE corresponds to its quasi88Commit.
  RetroArch's COPYING text also matches 170ffa717026f4cc1c17a6096d09a245e4f9b448.
- The doublecherryGB, ECWolf, Gearboy, PokeMini and X Millennium notices relate
  to the corresponding extra cores. A similar core name is not evidence of
  identical source in other builds.

This supplement is not a complete corresponding source distribution or a
determination of compatibility. Do not publish solely on the basis of this index.
