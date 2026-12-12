<div align="center">

# CathoScroll

### Learn Catholic teaching one swipe at a time

A Catholic learning platform for theology, Scripture, Church history, apologetics, prayer and doctrine, with structured topics, community discussion and progress tracking.

[Website](https://cathoscroll.com) · [GitHub](https://github.com/joshuaargent/TS_CathoScroll) · [Releases](https://github.com/joshuaargent/TS_CathoScroll/releases)

</div>

## Product

CathoScroll provides:

- A swipe-based topic feed and browsable learning categories.
- Search, bookmarks, learning progress and public profiles.
- Comments, replies, likes and community discussion.
- Administrator moderation, report review and appeal handling.
- Clearly labelled sponsored placements. Sponsorship does not affect organic recommendations.

The website, Android app and Electron desktop app share the same product pages and feed implementation. Android and desktop apps also support offline catalogue access and account-scoped activity synchronisation.

## Feed and privacy model

The general feed is the common baseline for signed-out visitors and signed-in users who have not enabled Personalisation. It uses public interactions, curated order, recency and category balancing. It does not use the current reader's private account history or sponsor events.

**Personalised ranking:** Personalisation is optional and requires an explicit choice. The recommendation service uses direct account actions and selected categories to adjust private category weights. The passive reading signals are collected only under the separate Service improvement opt-in and inform recommendations only while Personalisation is also enabled. Enabling Personalisation automatically enables Service improvement analytics, which remains enabled while Personalisation is active; turn off Personalisation before withdrawing Service improvement. Sponsor measurement remains separate and never affects organic ranking or sponsor targeting.

The general feed uses public interactions, curated order, recency and category balancing, with non-identifying Service improvement aggregates only where the relevant consent permits their use. It does not read the current reader's private account history, anonymous analytics or sponsor events. Category pages remain editorially ordered. **Native apps use the same shared feed components and API endpoints as the website.**

No anonymous topic/comment/sponsor analytics and no sponsor delivery counters are collected. Signed-in Service improvement analytics and Sponsor measurement are separate explicit opt-ins. Personalisation is a separate explicit opt-in for private recommendations; enabling it automatically enables Service improvement analytics, which remains enabled while Personalisation is active. Sponsor delivery remains available without measurement and displaying a sponsor creates no delivery record.

Android and Electron store only consented, signed-in analytics events in encrypted, account-scoped queues. Users can manage their choices in Account settings; there is no first-visit consent popup.

The technical and governance records are maintained in the relevant files under [docs](docs/), including the feed architecture, analytics and consent model, privacy assessments, security controls, database bootstrap and versioned production SQL upgrades. Public-facing terms are available at [Privacy](/privacy), [Cookies](/cookies) and [Terms](/terms).

## Current v2.5.1 status

The v2.5.1 code was merged into `main` on 11 December 2026 as commit `34bb7d6449030bff3680d131144b68897f85e990`. The production Vercel deployment completed and the final database permission upgrade was applied and verified. The annotated `v2.5.1` tag was pushed at commit `31ef61dfdf62b24be1e37e162784e58a2d19b96c`. The CathoScroll Release workflow completed successfully: all six jobs passed, including source validation, Windows x64, Linux x64, universal macOS, signed Android APK and GitHub Release finalisation. The release has been published. A live HTTP POST smoke test of `/api/content/general-feed`, physical-device acceptance and the documented UK data-protection governance approvals remain outstanding; they are not represented as completed.

## Database baseline

The canonical fresh-install database bootstrap defines 51 application tables, 93 explicit indexes, 106 unique application function names, 34 application/Auth triggers, 32 RLS policies and the current database security configuration. Its inventory counts were checked against production on 12 December 2026; constraint-backed indexes are additional. Use it only for a fresh Supabase project. Existing production databases must use the ordered, versioned SQL upgrades described in the release record.

## Technology

| Area | Technology |
| --- | --- |
| Web application | Next.js 16, React 19, TypeScript |
| Styling | Tailwind CSS 4 |
| Database and authentication | Supabase / PostgreSQL |
| Web hosting | Vercel |
| Native applications | Capacitor, Android and Electron |
| Quality checks | Node.js test runner, ESLint, TypeScript, dependency audit and CodeQL |

## Run locally

Requirements: Node.js 22.12 or later in the Node.js 22 line, and npm.

```bash
git clone https://github.com/joshuaargent/TS_CathoScroll.git
cd TS_CathoScroll
npm ci
cp .env.example .env.local
```

On Windows PowerShell, use `Copy-Item .env.example .env.local` instead of `cp`.

Populate the variables in `.env.local`: `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` for the local web app; `SUPABASE_SERVICE_ROLE_KEY` for server-only privileged routes; and `NEXT_PUBLIC_FORMSPREE_FORM_ID` if you want to test the contact form. Keep `SUPABASE_SERVICE_ROLE_KEY` server-side only and never expose it through a `NEXT_PUBLIC_` variable. Then start the web application:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Run the project checks before submitting changes:

```bash
npm test
npm run lint
npm run type-check
npm run build
```

## Android

Build and synchronize the native application, then open the Android project:

```bash
npm run cap:open:android
```

The Android release is distributed as a signed APK. Updates must use the same long-lived production signing key as existing installations. The release workflow checks the certificate fingerprint against the latest published APK. Never commit signing keys or passwords.

## Desktop

CathoScroll uses Electron for Windows, Linux and macOS:

```bash
npm run desktop:run
npm run desktop:package
```

The commands build the shared native interface and offline catalogue before running or packaging. Desktop release targets are Windows x64, Linux x64 and universal macOS. Windows and Linux AppImage use automatic updates; Linux DEB and unsigned macOS builds use a manual update notice.

## Release process

Three GitHub Actions workflows support release quality:

- **CathoScroll Release Build Validation** runs on pull requests to `main` and pushes to `release/**` and `feat/**` branches. It tests the source, runs lint and TypeScript checks, builds the website, compiles the Android release APK and packages the desktop targets without publishing.
- **CathoScroll Release** runs when an annotated version tag matching `v*.*.*` is pushed. It validates the tagged source, creates the signed Android APK and desktop installers, and publishes the GitHub release and update metadata.
- **Security audit** runs on pull requests and pushes to `main`, `release/**` and `feat/**`, on a weekly schedule, and by manual dispatch. It checks dependency advisories, secrets and CodeQL findings.

Before tagging a future release:

1. Merge the release pull request only when all required checks pass on its exact head commit.
2. Deploy the matching website/API code to production and verify the server-side general-feed endpoint with a live request.
3. Apply the staged production database cutover in the documented order. Do not revoke client RPC permissions before the new server-side caller is deployed and verified.
4. Complete the physical-device and platform acceptance checks, including signing/update continuity, offline queue synchronisation and administrator moderation undo/redo.
5. Complete applicable data-protection governance reviews and record any remaining limitations.
6. Confirm the repository Actions variables and signing secrets required by the release workflow are configured.

The exact v2.5.1 tag command below has already been executed successfully. It is retained as release history only; **do not run it again**:

```bash
git tag -a v2.5.1 -m "CathoScroll v2.5.1"
git push origin v2.5.1
```

For a future release, create an annotated tag from the updated `main` branch only after the release gates are satisfied. Replace the example version below with the actual release version:

```bash
git switch main
git pull --ff-only origin main
git tag -a vX.Y.Z -m "CathoScroll vX.Y.Z"
git push origin vX.Y.Z
```

The tag starts the release workflow. Do not create a second manual release or upload installers yourself. Verify that all platform jobs and expected assets are present on the [GitHub Releases](https://github.com/joshuaargent/TS_CathoScroll/releases) page before distributing the release. The v2.5.1 tag and release have already been published; do not recreate that tag.

## Release assets

The release workflow publishes:

- Android signed APK.
- Windows x64 installer.
- Linux x64 AppImage and Debian package.
- Universal macOS DMG and ZIP (unsigned).
- Desktop updater metadata required by supported automatic-update channels.

A successful CI build does not replace production database verification, physical-device installation/update testing, offline/reconnect testing or platform-specific acceptance.
