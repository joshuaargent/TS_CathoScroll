# CathoScroll AQA A-level Computer Science NEA technical audit

This is a source-level engineering audit of the repository. It is not evidence that the candidate completed analysis, design, testing, or evaluation activities; those require the candidate's own dated artefacts and observed results. Do not claim marks or completion from source review alone.

**Scope limitation:** I have not manually inspected every line of every source file, so I will not describe this as a completed line-by-line senior engineering audit. This document records a targeted review of selected high-risk algorithms, security boundaries, database changes and release-critical paths, alongside automated checks. Repository file counts are deliberately omitted because generated, platform and test files change between revisions. Automated test and scanner results must be reported separately from manual review.

## AQA 7517 coverage and evidence gap

AQA assesses Analysis (9), Design (12), Technical Solution (42), Testing (8), and Evaluation (4). This repository audit can inspect the technical solution and identify evidence needed, but cannot verify the candidate's original problem investigation, stakeholder consultation, design evolution, executed tests, or evaluation against the candidate's stated objectives.

For the submitted NEA, map each measurable objective to: (1) a design decision/algorithm, (2) implementation locations, (3) test ID and actual result, and (4) evaluation evidence. Keep screenshots, test data, and results authentic and contemporaneous. Do not turn this document's proposed tests into claimed completed tests.

## Source-level algorithm review

### Recommendation feed and pagination

The recommendation page procedure uses a JSON cursor with per-category served counts and keyset positions. The described selection rule chooses the category with the lowest served-to-weight ratio, avoids a third consecutive item from one category where possible, and advances only the selected category's keyset. The cursor is checked for shape, size, types, bounds, duplicate category slugs, and authenticated-user ownership. Keyset order is `(order_index, id)`.

Pseudocode for the intended invariant:

```text
validate cursor and ensure cursor.userId = authenticated user
for each eligible category:
    derive effective weight from current consented profile or baseline
while page has capacity and an eligible category remains:
    choose category with lowest served_count / effective_weight
    if choosing it would create 3 consecutive items and another category is eligible:
        choose the best eligible alternative
    fetch next item using that category's keyset
    append item and advance only that category's keyset
    increment that category's served count
return items and updated cursor
```

The client carries this cursor as a structured JSON object. The continuation API validates the bounded object shape, checks that its `userId` matches the authenticated account, and then passes it to the database RPC, which repeats the authoritative schema and account checks. A source audit found that the API had incorrectly required a string even though the client and RPC used an object; this caused personalised pagination requests after the first page to be rejected. The route now accepts the actual contract, with structural validation in `src/lib/recommendation-cursor.ts` and regression coverage in `tests/recommendation-cursor.test.mjs`.

The feed parity audit found that signed-out visitors and signed-in users without Personalisation already shared the same public general-feed query, `TopicFeed` component, ranked-feed mode and continuation API. However, the initial server page loaded 50 topics for signed-out visitors and 24 for signed-in baseline users. This meant the signed-out client mounted twice as many initial topic records despite using the same renderer. Both paths now request 24 topics, matching the personalised initial window; `tests/no-anonymous-analytics.test.mjs` locks this parity down. Analytics remains gated separately by account identity and explicit consent.

Risks and required tests:
- Stable data should not duplicate items across pages; concurrent inserts/reorders may alter later pages and need explicit expected semantics.
- Weight must be positive and bounded; zero/invalid weights must not divide or starve categories.
- Empty/exhausted categories must be removed from candidate selection.
- A fallback must terminate if every category is exhausted or filtered.
- Test page-size limits, malformed/oversized cursors, wrong-user cursors, duplicate/unknown slugs, category exhaustion, one-category-only inventory, equal weights, extreme weights, and a third-consecutive-category constraint when no alternative exists.
- Verify the SQL and client agree on cursor shape and versioning; changing cursor semantics should invalidate or safely migrate old cursors.

### Consent and personalization

The documented product rule is that Service improvement analytics and Sponsor measurement are separate signed-in purposes. Personalisation requires explicit consent and automatically requires Service improvement analytics; passive reading signals may influence recommendations only while Personalisation is enabled. General ranking must not use the current reader's private history or sponsor events. Anonymous analytics and sponsor delivery counters are excluded.

Pseudocode for the consent gate:

```text
load authoritative consent state and current disclosure version
if personalization is enabled:
    require service-improvement consent to remain enabled
    use explicit account actions, selected categories, and eligible passive signals
else:
    use baseline ranking; do not read private personalization signals
if sponsor measurement is enabled:
    permit account-linked measurement events subject to server validation
else:
    deliver eligible sponsor placements without creating measurement records
```

The derived interest-profile algorithm in `catho_private.refresh_user_interest_profile` uses separate short- and long-term decay windows, per-signal caps, explicit account actions, and a repeated-skip penalty. Its implementation-level pseudocode is:

```text
require current Personalisation consent and a valid account
require current Service improvement consent before reading passive events
IF profile was refreshed within five minutes: return existing profile count
read passive events from the last 90 days, after both relevant consent timestamps
for each topic:
    calculate decayed view, duration, swipe-depth, completion and return-visit scores
    cap each passive signal contribution at its defined maximum
    group skips by session and apply a bounded penalty only after repeated skips
    read explicit progress, bookmark, like, comment and eligible comment-card actions
    calculate 14-day short-term and 90-day long-term weighted scores
    combine short-term and long-term scores using 0.35 and 0.65 weights
    clamp the final topic score to [-4, 8]
upsert scores only for currently published topics
remove stale profile rows and record the refresh timestamp
```

Passive reading signals are excluded unless Service improvement consent is active; explicit account actions remain the separate direct-interest inputs while Personalisation is enabled. The category scheduler consumes the resulting category weights using a square-root transform, then applies served-count fairness in the recommendation-page algorithm. Source locations: `catho_private.refresh_user_interest_profile`, `catho_private.get_user_recommendation_category_weights`, and `public.get_my_recommendation_page` in the bootstrap SQL. The tests in `tests/personalization-analytics.test.mjs` cover consent gating, deletion and version invalidation; they do not by themselves prove the statistical quality of the ranking model.

Audit risks:
- Client state is not authoritative; API/RPC must re-check consent and version.
- Withdrawal must stop future collection, clear relevant local queues/profile data as specified, and safely handle offline withdrawal/retry.
- Consent controls must distinguish “not chosen” from an explicit refusal where the product requires that distinction.
- Personalisation's dependency on Service improvement must be consistent in signup, account settings, native storage/sync, server RPCs, and privacy copy.
- Analytics labels must not imply total audience/delivery when data represents only the consented population. Removing “opted-in” wording is appropriate for UX, but explanatory text must still disclose scope where the metric could otherwise be misleading.

### Sponsor selection and measurement

Documented selection separates measured from unmeasured delivery. Unmeasured placement selection uses eligibility and placement weight without recording a delivery counter. For consented accounts, measurement receipts authorize viewable impressions/clicks and bounded active duration; measured events support pacing/frequency caps. Sponsor events do not feed organic ranking.

Pseudocode:

```text
select eligible campaign using placement weight
if user has current Sponsor measurement consent:
    attach server-issued measurement receipt
else:
    return placement without a measurement receipt
client records view only after visibility threshold and active-page checks
server verifies consent, receipt, event bounds, and idempotency before accepting
frequency/pacing use only qualifying consented measurements
```

Required tests: no event on unmeasured delivery; no click without a qualifying view; invalid/expired/reused receipt rejection; duplicate event idempotency; consent withdrawal and account switch; caps under concurrent requests; and no sponsor signal entering organic recommendation calculations. Sponsor dashboards must label measured counts and must not imply total delivery, reach, or all-visitor CTR.

### Feed card/session mapping and native parity

The product documentation describes a session mapping for topic order, comment groups, sponsor placements, cadence, and reserved comment IDs. Back/forward navigation and loops reuse the mapping; reload/account change starts a new one. Native catalogue updates should append unseen IDs without replacing loaded history or changing the active topic.

The shared placement algorithm in `src/lib/feed-entry-system.ts` is a separate deterministic algorithm from topic ranking. It validates rule identifiers/intervals/cadence, sorts rules by priority with a stable ID tie-break, then advances each rule's own cadence at every topic boundary. A due rule may return no entry when inventory is empty; that due boundary is still consumed, so later placements do not drift. The per-boundary cadence snapshot allows a newly appended page to resume from the previous page's exact state. Pseudocode:

```text
validate every rule and its initial cadence
sort rules by priority, then stable identifier
FOR each topic in original order:
    append the topic entry
    FOR each rule:
        advance only that rule's cadence modulo its interval
        IF due:
            create the card entry
            IF inventory exists: append the card
    store this boundary's cadence snapshot
RETURN ordered boundaries and final cadence
```

The comment and sponsor rules are registered separately in `src/lib/feed-card-placement-registry.ts`; comments reserve IDs before later groups are assigned, and sponsor inventory may be pending, ready, or confirmed empty. Stable navigation cursors in `src/lib/feed-entry-cursor.ts` resolve by entry key and fall back to the topic anchor if an optional card disappears. The refresh coordinator in `src/lib/feed-refresh-coordinator.ts` coalesces concurrent requests, applies a cooldown, and permits one forced retry after a reconnect races an in-flight failure. Regression coverage is in `tests/feed-entry-system.test.mjs`, `tests/feed-entry-map.test.mjs`, and the feed-entry runtime/integration tests.

Required regression tests include signed out, signed in, each analytics consent combination, offline/online transition, account switch, repeated back/forward, loop boundary, newly appended catalogue items, and card cadence collisions. The earlier Android swipe lag was not reproduced in a controlled runtime test. The source audit did find and fix the 50-versus-24 initial page-size difference described above; this reduces initial signed-out work but does not prove it caused the reported lag. Confirm parity by comparing state transitions and card order, not only screenshots.

### Moderation and undo/redo

The existing moderation procedures cover comment bans, appeal decisions, and report reviews. Ban operations can create hidden-comment records; approving an appeal can unban and optionally restore those comments. These are multi-record effects.

The report-review undo/redo feature records the minimum before/after report fields required for restoration plus the comment's prior deletion state, applies changes transactionally, and checks for stale state. Undo/redo compares report status, admin note, reviewer, review timestamp, linked comment ID, and comment deletion state; it therefore refuses to overwrite a later note/reviewer change or silently act on a different comment. Null directions must be rejected.

Do not use one generic history stack for bans and appeals. A ban/unban can be made reversible only with a domain-specific snapshot of the ban row and the exact comments changed by that action. Appeal approval is different: it changes the appeal, linked ban and possibly many comments, and its database trigger sends a user-visible notification. That notification cannot reliably be recalled after delivery, so appeal decisions should use an explicit reopen/correction workflow rather than a generic undo button. If ban/unban becomes reversible, implement separate domain-specific history records and transactions:
- Ban history must capture the exact ban row and each comment changed by that ban, distinguishing comments already deleted from comments newly hidden. Undo/redo must not restore comments changed by a later moderator or another ban.
- Appeal history must capture appeal status/review fields, linked ban state, and any comments restored by approval. It must reject reversal if the ban or affected comments have since changed.
- Each stack needs actor scoping, row locks, expected-state conflict checks, audit events, branching rules, and tests for repeated undo/redo, intervening actions, concurrent requests, and transaction rollback.
- Irreversible account deletion or external side effects require a recovery workflow, not generic undo.

### Security and data integrity

Review all SECURITY DEFINER functions for a fixed safe search path, explicit role checks, input bounds, row locks where concurrent writes can conflict, and narrow EXECUTE grants. API routes should authenticate before performing privileged actions, apply rate limits, validate bounded request bodies, avoid returning internal errors, and use no-store responses for admin data.

For every RPC that accepts an actor/user ID, verify that the caller cannot impersonate another actor. A service-role route must derive the actor from authenticated identity rather than trust a body-supplied ID. Verify private-schema grants and RLS, and ensure service-role functions remain inaccessible to anon/authenticated roles.

## Pseudocode and design-document quality

Pseudocode should describe the algorithm's purpose, inputs, outputs, state, invariants, and failure/termination behavior. The recommendation, consent/sponsor, feed-placement/refresh, and persistent moderation-stack pseudocode above is linked to implementation locations and regression tests; it must still be reconciled with the candidate's own design and explanation before submission. Avoid comments that merely narrate syntax. Link each non-trivial algorithm to a source location and tests that demonstrate its edge cases.

## Verification matrix - required, not claimed as executed

| Area | Test | Expected result |
|---|---|---|
| Authorization | unauthenticated/non-admin moderation history request | Denied; no mutation |
| Actor integrity | body attempts another admin's ID | Ignored/rejected; authenticated actor used |
| Atomicity | injected failure during undo/redo | All database changes roll back |
| Undo/redo | review → undo → redo | Recorded state restored exactly |
| Multi-action order | review A → review B → undo twice → redo twice | A is redone before B, preserving stack order |
| Branching | undo then new review | old redo branch is permanently invalidated |
| Concurrency | simultaneous review and undo/redo requests by one actor | actor-scoped history mutations serialize; no interleaved stack state |
| Conflict | report/comment changed after review | operation refuses without overwrite |
| Report hide | comment already deleted before review | undo does not reveal it |
| Ban | ban hides comments, then another moderator changes one | undo refuses unsafe restoration |
| Appeal | approve restores comments, then comment changes | undo refuses unsafe restoration |
| Cursor | malformed, oversized, wrong-user, duplicate category | rejected safely |
| Pagination | stable catalogue over multiple pages | deterministic order without duplicates |
| Ranking | absent/false/outdated personalization consent | baseline path; no private signals |
| Consent withdrawal | online and offline/native | no future collection; local/server state reconciles safely |
| Sponsor | unmeasured placement | no measurement event/counter |
| Sponsor | invalid receipt, duplicate event, click before view | rejected/idempotent as specified |
| Native parity | web/native with same account/consent state | same topic/card ordering and state transitions |
| UX regression | account analytics/footer and admin report/appeal cards | requested spacing and matching visual structure |


## Source-code annotation and NEA cross-reference

Comments are deliberately concentrated around decisions that are difficult to infer from syntax: algorithm steps, data-structure invariants, security boundaries, concurrency, persistence, failure recovery and complexity. Routine JSX, imports, simple assignments and self-explanatory getters should not receive line-by-line comments. Repeating the code in prose makes maintenance harder and does not demonstrate understanding.

The following implementation files contain the corresponding algorithm explanations and should be cross-referenced from the candidate's final code listing:

| Technique / algorithm | Implementation | Evidence to explain |
| --- | --- | --- |
| Independent feed-card cadence and deterministic ordering | `src/lib/feed-entry-system.ts`, `src/lib/feed-entry-map.ts` | Rule validation, priority tie-break, modulo cadence, boundary snapshots and empty-inventory behaviour |
| Stable feed navigation cursor | `src/lib/feed-entry-cursor.ts` | Stable keys, adjacent-entry lookup and topic-anchor fallback after inventory changes |
| Recommendation cursor validation | `src/lib/recommendation-cursor.ts`, `src/app/api/content/recommendations/route.ts` | Bounded input, Set-based duplicate detection, account binding and database revalidation |
| Weighted recommendation scheduling | `docs/cathoscroll-database-bootstrap.sql`, recommendation RPCs | Category fairness, served counts, keyset pagination, cursor ownership and bounded weights |
| Offline activity outbox/inbox synchronization | `src/lib/offline/activity-sync.ts`, `src/lib/offline/activity-store.ts` | Ordered batches, idempotency IDs, receipts, cursor pagination, cancellation and single-flight concurrency |
| Incremental offline catalogue refresh | `src/lib/offline/catalogue-refresh.ts` | Revision checks, staged snapshot, completeness validation and atomic promotion |
| Persistent undo/redo stack | `docs/cathoscroll-database-bootstrap.sql`, `src/app/api/admin/moderation-history/route.ts`, `src/components/admin/AdminModerationHistoryControls.tsx` | Push/undo/redo, actor-scoped locking, branch invalidation and stale-state conflict rejection |
| Consent and data-processing gate | `src/lib/analytics-consent.ts`, `src/lib/analytics-consent-server.ts`, consent RPCs | Versioned choices, server authority, withdrawal and separation of processing purposes |
| Administrator authorization | `src/lib/moderation/require-admin.ts`, `src/app/api/admin/moderation-history/route.ts` | Server-side role check, safe return path, request validation and least-privilege RPC boundary |

The code comments explain intent and invariants; the tests demonstrate selected executable cases; this document records the algorithm design. They are complementary evidence, not substitutes for one another. Before submission, the candidate should be able to trace each pseudocode step to the final source and explain why the data structure or algorithm was selected, its time/space costs, edge cases and test evidence in their own words.


## Release and evidence gate

Before merge/release, run repository lint, type-check, tests, and build through the configured pipelines; inspect their actual results. For the existing-production SQL, preflight the live PostgreSQL/Supabase schema directly: confirm every referenced table, column, constraint, function signature, owner and grant. Do not use a disposable database for this project. After source, security and build checks pass, apply the upgrade as one atomic SQL transaction to the linked production project, then query back the resulting columns, constraints, function definitions and effective privileges. Smoke-test the moderation workflow with a controlled administrator action and verify undo/redo state transitions before claiming production behavior.

For the NEA, the candidate must still provide their own objective-linked evidence, complete design artefacts, executed test results, and evaluation. This file is a technical review aid, not a completed candidate submission.


## Production verification recorded 2026-11-30

The following checks were executed against the linked production Supabase project after the moderation upgrade:

- Queried the live definitions of `admin_review_comment_report`, `admin_undo_redo_comment_report`, and `admin_review_comment_ban_appeal`; their definitions match the hardened implementation in the upgrade SQL.
- All three are `SECURITY DEFINER` with an explicitly empty `search_path`.
- Effective EXECUTE privileges for those three functions were limited to `postgres`, `service_role`, and `supabase_admin`; neither `anon` nor `authenticated` can execute them.
- The private moderation-history table has no grants to application roles. Its writes occur inside the definer-owned moderation functions.
- Supabase's current security checks reported other SECURITY DEFINER RPCs callable by anon/authenticated, and leaked-password protection disabled. These are separate, pre-existing project-wide findings and must be reviewed against intended public RPC access and current Auth settings; this moderation change does not claim to remediate them.

This confirms production definitions and privilege state only. It does not substitute for exercising undo/redo against representative report records, testing concurrent requests, or validating the Android feed in a running build.

A further read-only production preflight on 2026-12-03 found the live history table had zero rows, did not yet contain `redo_invalidated_at`, and retained three `ON DELETE RESTRICT` foreign keys to `auth.users`. The installed review and undo/redo functions also predated actor-scoped transaction locking, permanent redo-branch invalidation and oldest-first redo selection. These differences are addressed by the current existing-production upgrade script; they were not yet applied at the time of that preflight.

The production upgrade was subsequently applied as one transaction on 2026-12-03 against PostgreSQL 17.11. Post-apply queries confirmed `redo_invalidated_at` exists; all three history-to-`auth.users` foreign keys are absent; the history table still has zero rows; and anon, authenticated and service_role have no direct SELECT/INSERT/UPDATE/DELETE privileges on the table. The review and undo/redo functions are `SECURITY DEFINER` with an empty fixed `search_path`; both acquire the actor-scoped advisory lock, and undo/redo now performs oldest-first redo with permanent branch invalidation. The undo/redo RPC is executable by service_role only, not anon or authenticated. No existing history rows required backfill. The review function stores only the five fields needed for safe restoration (`status`, `admin_note`, `reviewed_by`, `reviewed_at`, and `comment_id`), rather than duplicating reporter identity, report reason/details or creation metadata in the history snapshots. Production transaction-level smoke tests exercised dismiss, resolve and hide; undo/redo and repeated undo/redo; permanent abandoned-branch invalidation; rejection when a report's linked comment changes; exact five-field snapshot minimisation; and preservation of comments that were already deleted before a hide action. All fixtures were rolled back; follow-up counts confirmed zero test comments, zero test reports and zero retained moderation-history rows. Additional rollback-only calls against the live recommendation RPC confirmed that malformed account bindings, non-numeric weights, invalid keyset pairs, duplicate/oversized category arrays, malformed keyset order values and invalid page limits all return the expected `22023` validation error. Empty undo and redo calls against the live moderation stack also returned unchanged without mutation. The production project currently has one active admin account, so cross-admin isolation has been source-reviewed but could not be exercised using two real admin identities.

The post-upgrade Supabase advisor still reports pre-existing project-wide findings: 37 RLS-enabled tables without policies, seven anon-executable SECURITY DEFINER RPCs, 19 authenticated-executable SECURITY DEFINER RPCs, unused indexes (including the new history index while its table is empty), and leaked-password protection disabled. A read-only privilege audit confirmed all 31 `catho_private` tables have no direct SELECT/INSERT/UPDATE/DELETE grants to anon, authenticated or service_role. All public tables have RLS enabled; the public tables flagged without policies also have no direct anon/authenticated table privileges. The only direct anon SELECT grants on public tables are for the published categories and topics catalogue. Therefore, the no-policy notices do not indicate that these internal tables are directly exposed through the Data API.

The seven anon-executable definer RPCs are public read paths for the general topic feed, published catalogue revision/count/change data, public profile metrics, topic comments and topic-like state. The 19 authenticated-executable definer RPCs include user-scoped workflows. Targeted source review confirmed the offline activity functions compare their supplied user ID with `auth.uid()`, feed analytics ingestion requires an authenticated account and service-improvement consent, and the recommendation RPC binds its cursor to `auth.uid()`. The new moderation RPC is not exposed to anon or authenticated. These RPCs must not be blanket-revoked without replacing their intended public/client API paths; each still warrants endpoint-specific review as the product evolves. Leaked-password protection remains disabled in Supabase Auth and requires a separate Auth-settings decision; it was not changed by this database upgrade. The end-to-end admin UI smoke test remains pending deployment of this PR; the production schema, function definitions, direct table grants and moderation RPC privileges have been verified.


## Follow-up production security verification recorded 2026-12-12

A read-only privilege check after the v2.5.1 general-feed cutover confirmed six public-schema `SECURITY DEFINER` functions remain executable by `anon` and 18 remain executable by `authenticated`. These are current function counts, not a blanket security failure: the intentionally public catalogue, feed, profile, comment and like read paths and authenticated user workflows must be reviewed individually before any permission changes. The 2.5.1 general-feed RPC is excluded from client execution and is callable only by `service_role`. The production database still reports 37 RLS-enabled tables without policies across the inspected application schemas; the 31 `catho_private` tables have no direct SELECT/INSERT/UPDATE/DELETE grants to `anon`, `authenticated` or `service_role`. The Supabase Auth leaked-password protection setting remains disabled and requires a separate plan/settings decision.

The v2.5.1 website/API deployment has completed. The authenticated administrator UI undo/redo smoke test remains outstanding as a manual acceptance check; the earlier statement that it was pending deployment is retained above as a dated historical record, not the current deployment status. Physical Android/Electron acceptance and independent penetration testing also remain outstanding.

## AQA mark-scheme alignment: persistent moderation history stack

AQA 7517 Technical Solution separates completeness (15 marks) from techniques (27 marks). The top techniques band is not awarded merely for naming a Group A technique: the program must demonstrate proficiency, and the exact mark also depends on how well the criteria are met, coding style, and solution effectiveness. AQA's Group A examples explicitly include stacks and stack operations. The relevant source is the AQA 7517 specification, section 4.14.3.3: https://www.aqa.org.uk/subjects/computer-science/a-level/computer-science-7517/specification/subject-content/non-exam-assessment-the-computing-practical-project

The moderation history is a persistent, actor-scoped stack implemented in the database rather than an in-memory UI-only stack. Each successful report review appends a snapshot record (push). Undo selects the latest non-undone record for that moderator (peek/selection), verifies the current report and comment still match the recorded post-action state, restores the pre-action state, and marks the record undone (pop-like state transition). Redo selects the oldest eligible undone record (the next action in the redo stack), verifies the pre-action state still matches, reapplies the recorded post-action state, and marks it redone. A new review after undo permanently invalidates that actor’s abandoned redo branch using `redo_invalidated_at`; redo also refuses to cross a newer applied action. Row locks and transaction scope protect each state transition. Both review writes and undo/redo acquire the same transaction-scoped advisory lock keyed by administrator before touching history, so simultaneous requests by one administrator cannot interleave stack mutations.

Pseudocode matching the implemented report-review stack:

```text
PUSH_REVIEW(actor, report, action):
    ACQUIRE transaction-scoped advisory lock for actor
    LOCK report and its linked comment
    REQUIRE report is pending and action is valid
    capture minimal before-state
    apply dismiss/resolve/hide and comment-deletion change
    capture after-state and append history record
    COMMIT report change and history together

UNDO(actor):
    ACQUIRE the same transaction-scoped advisory lock for actor
    h ← newest applied history for actor
    IF no h: RETURN unchanged
    LOCK h, h.report, and the recorded comment
    IF current report/comment ≠ h.after state: REJECT conflict
    RESTORE h.before report fields and comment deletion state
    SET undone_at and undone_by; clear redone_at and redone_by
    COMMIT atomically

REDO(actor):
    ACQUIRE the same transaction-scoped advisory lock for actor
    h ← oldest history for actor where undone_at is set,
         redone_at is NULL, redo_invalidated_at is NULL,
         and no newer action is currently applied
    IF no h: RETURN unchanged
    LOCK h, h.report, and the recorded comment
    IF current report/comment ≠ h.before state: REJECT conflict
    RESTORE h.after report fields and comment deletion state
    CLEAR undone metadata; SET redone metadata
    COMMIT atomically

ON_NEW_REVIEW(actor):
    FOR each history record for actor where undone_at is set,
        redone_at is NULL, and redo_invalidated_at is NULL:
        SET redo_invalidated_at to the current timestamp
    APPEND the new history record in the same transaction
```

The stack's practical purpose is moderator error recovery: reversing a mistaken dismiss/resolve/hide decision without silently overwriting another moderator's subsequent work. Its scope is deliberately limited. Ban and appeal actions affect multiple records and are not safely represented by this report-review stack; they require separate domain-specific history and conflict rules before reversibility is added.

Evidence mapping for the NEA technical-solution section:
- Group A data structure/algorithm: persistent LIFO history with actor scoping, newest-action selection, undo/redo state transitions, and branch invalidation.
- Proficiency evidence: transactionally coupled history writes, row locks, before/after snapshots, stale-state rejection, authorization, bounded API input, and rate limiting.
- Effectiveness evidence to collect: executed tests for push/undo/redo, empty stack, branching, conflict, concurrent requests, rollback, and cross-admin isolation. Passing CI alone does not prove these behavioural cases were executed against representative database state.
- Completeness evidence: link this feature to a stated user requirement such as safe recovery from an accidental report-review action, then demonstrate it in the deployed admin workflow. Do not claim a mark or top-band outcome solely because the stack exists.
- Regression tests now cover SQL bootstrap/upgrade parity and stack invariants (`tests/admin-moderation-history.test.mjs`), the structured recommendation cursor contract (`tests/recommendation-cursor.test.mjs`), and Linux desktop/window identity (`tests/electron-linux-desktop-identity.test.mjs`).

Pseudocode and implementation must be cross-referenced in the submitted code listing. The pseudocode above documents the intended/current behavior; confirm it against the final source revision before submission.


### Feed navigation state machine

`src/components/topic/TopicFeedCore.tsx` resolves navigation through stable `type:topicId` entry keys, rather than relying on topic-index arithmetic after interstitial cards are inserted. Its navigation pseudocode covers the exit/enter lifecycle, adjacent-entry lookup, page-boundary fallback and cancellation of a deferred forward advance when the reader swipes backwards. `TopicSwipeViewer` is keyed by the active topic ID on both web and native so a topic change resets slide position and viewability state; this also prevents a stale slide index from producing false completion analytics.


### General-feed ranking algorithm

`public.get_public_general_topic_page` in the canonical database bootstrap is a server-side ranking and category-balancing algorithm. Its AQA-style pseudocode is in the SQL function header. In outline, it validates the bounded cursor, calculates each published topic's score once per page from opt-in aggregate engagement and public engagement counts, ranks topics within each category, then selects the least-served available category while discouraging a third consecutive topic from the same category. It reads the next ranked topic by direct JSON-array offset and indexed topic-ID lookup rather than rescanning every category array on each page slot. The cursor stores per-category served counts and offsets so pagination continues deterministically without recalculating a different order. The documented approximate complexity is `O(T log T + P*C*(log T + log C))` time and `O(T+C)` space, where `T` is published topics, `P` is the page limit (maximum 50), and `C` is published categories (maximum 200).


### Personalised recommendation algorithm

`public.get_my_recommendation_page` is the authenticated recommendation state machine. Its AQA-style pseudocode is in the canonical SQL bootstrap. It authenticates from `auth.uid()`, rate-limits each account, binds the cursor to that account, and validates cursor bounds before using it. With current consent, it builds category weights from consent-gated preference signals and explicit interests; without consent it uses equal weights and includes completed topics. During pagination it uses per-category `(order_index, id)` keysets, selects the category with the lowest `served / weight` ratio, and discourages a third consecutive topic from one category. If the personalisation model changes, weights are rebuilt while cursor positions are preserved; if consent is withdrawn, the weights and completed-topic policy are reset to the non-personalised baseline. The approximate page-selection complexity is `O(P*C*(log T + log C))` time and `O(C)` cursor space, with the user-signal refresh adding work proportional to that account's stored signal history.
