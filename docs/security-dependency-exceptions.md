# Dependency audit exceptions

## GHSA-C6WH-W8C3-CV3G - glob absolute-ignore pattern bypass

Moderate - temporarily accepted, compatibility-scoped

The advisory affects glob through 14.0.5 and fixes the issue in 14.0.6. CathoScroll currently resolves glob@7.2.3 in both dependency trees. There is no patched release on the 7.x line.

The root dependency tree reaches this version through legacy build tooling, including Workbox 6.6.0 (used by the existing Next PWA build), del/globby, and rimraf 2.7.1. The Electron tree reaches it through @electron/asar 3.4.1 and rimraf 2.6.3. These dependencies are used for build, PWA asset generation, cleanup and desktop packaging; CathoScroll request handlers do not call glob or pass user-controlled root, cwd or absolute ignore patterns to it.

A blind override to glob 14.x would cross a major API boundary for Workbox 6 and the older packaging/cleanup consumers. It could silently break the PWA build or packaging pipeline. Do not force that override. Replace or upgrade the parent tooling to versions that support a fixed glob release, then remove this exception.

The security workflow permits only this exact advisory ID. It still fails on every other advisory, unresolved dependency chain, malformed audit report or npm audit execution failure. This is not a package-wide suppression. Reassess when the affected parent dependencies can be upgraded or replaced with compatible versions.

The root and Electron lockfiles now resolve minimatch@11.0.10; this removes the separate vulnerable minimatch@11.0.8 resolution.

Source: https://github.com/advisories/GHSA-C6WH-W8C3-CV3G


## css-what - three selector parser and serializer advisories

Resolved in CathoScroll 2.5.1 by pinning the root dependency tree to css-what@8.1.0, the first release that fixes GHSA-4X64-245J-54H4, GHSA-2XP8-P559-R942 and GHSA-9J36-46C5-8QFF. The previous lockfile resolved css-what@6.2.2 through css-select.

The override is intentionally exact rather than a broad range. The release build must verify the installed version with npm audit and the lockfile; do not add these advisories to the allowlist. If a parent dependency later declares a compatible fixed range, remove the override and regenerate the lockfile using npm.

Sources:
- https://github.com/advisories/GHSA-4X64-245J-54H4
- https://github.com/advisories/GHSA-2XP8-P559-R942
- https://github.com/advisories/GHSA-9J36-46C5-8QFF
