<div align="center">

# CathoScroll

### Learn Catholic teaching one swipe at a time

A Catholic learning platform for theology, Scripture, Church history, apologetics, prayer and doctrine, with structured topics, community discussion and progress tracking.

[![Website](https://img.shields.io/badge/Website-cathoscroll.com-0D9488?style=for-the-badge&logo=vercel&logoColor=white)](https://cathoscroll.com)
[![GitHub](https://img.shields.io/badge/GitHub-TS_CathoScroll-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/joshuaargent/TS_CathoScroll)
[![Releases](https://img.shields.io/badge/Releases-v2.6.0-2563EB?style=for-the-badge&logo=github&logoColor=white)](https://github.com/joshuaargent/TS_CathoScroll/releases)

<br />

![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?logo=next.js&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL-3FCF8E?logo=supabase&logoColor=white)
![Android](https://img.shields.io/badge/Android-App-3DDC84?logo=android&logoColor=white)
![Electron](https://img.shields.io/badge/Electron-Desktop-47848F?logo=electron&logoColor=white)

</div>

---

## About CathoScroll

CathoScroll is a Catholic learning platform designed to make exploring the faith accessible through a swipe-based topic feed. It brings together theology, Scripture, Church history, apologetics, prayer and doctrine in one place, alongside tools for discussion and learning progress.

The website, Android app and Electron desktop app share the same product pages and feed implementation. Native applications also support offline catalogue access and account-scoped activity synchronisation.

## Features

- **Topic feed** - swipe through Catholic topics and explore browsable learning categories.
- **Learning tools** - search, bookmarks and learning progress.
- **Profiles** - public profiles and account features.
- **Community** - comments, replies, likes and discussion.
- **Moderation** - administrator tools for moderation, report review, appeal handling, audit history and reversible report-review actions.
- **Sponsorship** - clearly labelled sponsored placements, sponsor account access, campaign management and bank-transfer financial reconciliation. Sponsorship does not affect organic recommendations.
- **Native administration** - authorised Android and Electron users can access online-only moderation, audit, analytics, sponsor and campaign management tools.
- **Sponsor portal** - authorised sponsor members can manage eligible campaign submissions and view aggregate performance and their organisation's invoice/payment history.
- **Native applications** - Android and Electron desktop apps with offline catalogue access and account-scoped activity synchronisation. Privileged administration, sponsor and financial operations require an internet connection.

## Feed and privacy model

The general feed is the common baseline for signed-out visitors and signed-in users who have not enabled Personalisation. It uses public interactions, curated order, recency and category balancing. It does not use the current reader's private account history or sponsor events.

**Personalised ranking:** Personalisation is optional and requires an explicit choice. The recommendation service uses direct account actions and selected categories to adjust private category weights. passive reading signals are collected only under the separate Service improvement opt-in and inform recommendations only while Personalisation is also enabled. Enabling Personalisation automatically enables Service improvement analytics, which remains enabled while Personalisation is active; turn off Personalisation before withdrawing Service improvement. Sponsor measurement remains separate and never affects organic ranking or sponsor targeting.

Category pages remain editorially ordered. Native apps use the same shared feed components and API endpoints as the website.

No anonymous topic/comment/sponsor analytics and no sponsor delivery counters are collected. Signed-in Service improvement analytics and Sponsor measurement are separate explicit opt-ins. Personalisation is a separate explicit opt-in for private recommendations; enabling it automatically enables Service improvement analytics, which remains enabled while Personalisation is active. Sponsor delivery remains available without measurement and displaying a sponsor creates no delivery record.

Android and Electron store only consented, signed-in analytics events in encrypted, account-scoped queues. Users can manage their choices in Account settings; there is no first-visit consent popup.

The technical and governance records are maintained in the relevant files under [docs](docs/), including the feed architecture, analytics and consent model, privacy assessments, security controls, database bootstrap and versioned production SQL upgrades. Public-facing terms are available at [Privacy](/privacy), [Cookies](/cookies) and [Terms](/terms).

## Current release: v2.6.0 (prepared, not yet published)

The 2.6.0 version alignment and legal-document updates are committed to `main` (latest commit `8d785b529a0a215d5b907e6698e6efdc5cb42997`). The website is deployed from `main`; the `v2.6.0` tag has not been created and no signed 2.6.0 installers or GitHub release have been published.

The release candidate code at `9d6b5a91906f77b14593a5be339c26dbf817290f` passed 453 unit tests, ESLint, TypeScript checks, the Next.js production build, Android unsigned APK compilation, Windows x64, Linux x64 and universal macOS packaging. CodeQL and secret scanning passed. The dependency audit passed with one documented moderate glob advisory exception (GHSA-C6WH-W8C3-CV3G); see `docs/security-dependency-exceptions.md`. Later commits update compliance/release documentation only.

Physical-device acceptance was expressly waived by the controller and was not performed. A dedicated production rate-limit threshold test and the documented UK data-protection and sponsorship-governance approvals remain outstanding. These are not represented as completed.

The previous published release remains v2.5.1. [View all releases](https://github.com/joshuaargent/TS_CathoScroll/releases).

## Database

The canonical fresh-install database bootstrap defines:

| Database object | Count |
| --- | ---: |
| Application tables | 51 |
| Explicit indexes | 93 |
| Unique application function names | 106 |
| Application/Auth triggers | 34 |
| Row Level Security policies | 32 |

These inventory counts were checked against production on 12 December 2026; constraint-backed indexes are additional.

In summary, the bootstrap defines 51 application tables, 93 explicit indexes, 106 unique application function names, 34 application/Auth triggers, 32 RLS policies.

Use the bootstrap only for a fresh Supabase project. Existing production databases must use the ordered, versioned SQL upgrades described in the release record.

## Built with

| Area | Technology |
| --- | --- |
| Web application | Next.js 16, React 19, TypeScript |
| Styling | Tailwind CSS 4 |
| Database and authentication | Supabase / PostgreSQL |
| Web hosting | Vercel |
| Native applications | Capacitor, Android and Electron |
| Quality checks | Node.js test runner, ESLint, TypeScript, dependency audit and CodeQL |

## Run locally

### Requirements

- Node.js 22.12 or later in the Node.js 22 line.
- npm.

### Setup

```bash
git clone https://github.com/joshuaargent/TS_CathoScroll.git
cd TS_CathoScroll
npm ci
cp .env.example .env.local
```

On Windows PowerShell, use `Copy-Item .env.example .env.local` instead of `cp`.

Populate the variables in `.env.local`:

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Public site URL used by the application. |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL for the local web app. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anonymous/publishable key for the local web app. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only key for privileged routes. |
| `NEXT_PUBLIC_FORMSPREE_FORM_ID` | Optional Formspree form ID for contact form testing. |

Keep `SUPABASE_SERVICE_ROLE_KEY` server-side only and never expose it through a `NEXT_PUBLIC_` variable.

Start the web application:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Project checks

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

- Signed Android APK.
- Windows x64 installer.
- Linux x64 AppImage and Debian package.
- Universal macOS DMG and ZIP (unsigned).
- Desktop updater metadata required by supported automatic-update channels.

A successful CI build does not replace production database verification, physical-device installation/update testing, offline/reconnect testing or platform-specific acceptance.

---

<div align="center">

Made by [Joshua Argent](https://github.com/joshuaargent)

[Website](https://cathoscroll.com) · [GitHub](https://github.com/joshuaargent/TS_CathoScroll)

</div>
