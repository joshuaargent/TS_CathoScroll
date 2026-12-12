# UK GDPR and PECR analytics assessment

**Controller working assessment - 21 November 2026**

This is not a legal opinion.

This document records the intended CathoScroll analytics model and the issues the controller must verify. It is not formal legal advice and must not be treated as completed solicitor sign-off.

## 1. Final product decision

CathoScroll does not collect anonymous analytics or sponsor delivery counters. This applies to signed-out visitors and signed-in users who have not opted into the relevant account-linked purpose.

No anonymous topic/comment totals, anonymous sponsor views/clicks/duration/frequency, served counters, campaign/day totals, visitor/session tokens, anonymous event receipts, anonymous retry queues or anonymous analytics database tables are to remain active.

Sponsor cards continue to be delivered when measurement is disabled. The act of selecting or displaying a sponsor is not recorded as an analytics event. There is no served count, anonymous reach estimate or delivery pacing counter.

The retained optional streams are:

- Signed-in Service improvement analytics, requiring explicit account opt-in; non-identifying aggregates from this stream may also inform the shared general topic ranking for all readers, without using an individual reader's account history.
- Signed-in Sponsor measurement, requiring a separate explicit account opt-in.
- Personalisation, requiring explicit account opt-in and used only for private recommendations.

Sponsor measurement is never used for organic ranking, Personalisation or individual belief-based targeting.

## 2. Data flows and purposes

### Service improvement analytics

When enabled, signed-in topic-feed and Top Comments events are linked to the account and include defined content identifiers, event identifiers, session identifiers, event types and bounded measurements. The purpose is to understand engagement and improve CathoScroll. The subject matter may reveal or permit inference of religious or philosophical beliefs.

### Sponsor measurement

When enabled, signed-in sponsor viewability, click, bounded active-duration and frequency events are account-linked. Event payloads are limited to campaign/event/session identifiers, the server-issued placement receipt, event type and a bounded duration value for active-duration events. The receipt proves that the campaign was selected for this opted-in account and expires after seven days. Do not add topic IDs, category IDs, reading histories or recommendation profile fields. Sponsor reports are aggregated and restricted to the consented population; they must not be presented as total platform delivery or total audience reach.

### Personalisation

Personalisation maintains a private account-level recommendation profile from eligible post-consent activity and selected category interests. It must not be used for sponsor targeting. Turning it off stops new recommendation processing and deletes the derived profile and selected interests under the implementation's deletion procedure.

Personalisation and Service improvement analytics are separately presented choices, but Personalisation requires Service improvement consent to remain enabled. Personalisation uses direct account actions and selected categories. Passive reading signals are collected under Service improvement consent and inform recommendations while Personalisation is enabled. Service improvement cannot be withdrawn until Personalisation is turned off; withdrawing Personalisation deletes the derived profile while leaving Service improvement active for service reporting unless the user withdraws it afterward.

## 3. Lawful basis and special-category data

The intended Article 6 mapping for controller review is:

| Processing purpose | Proposed Article 6 basis | Additional condition |
|---|---|---|
| Account creation, authentication and user-requested learning/community features | Article 6(1)(b), contract or pre-contract steps | None unless a particular field is special-category data |
| Optional Service improvement analytics | Article 6(1)(a), consent | Article 9(2)(a), explicit consent, wherever the event data reveals or permits inference of religious/philosophical beliefs |
| Optional Sponsor measurement | Article 6(1)(a), separate consent | Article 9(2)(a), explicit consent, wherever campaign/placement context reveals or permits inference of religious/philosophical beliefs |
| Optional Personalisation | Article 6(1)(a), separate consent | Article 9(2)(a), explicit consent, wherever selected interests or the derived profile reveals or permits inference of religious/philosophical beliefs |
| Security, fraud prevention, abuse prevention and service integrity | Article 6(1)(f), legitimate interests, supported by a documented LIA | Do not rely on this basis for special-category belief data without a valid Article 9 condition |
| Accounting and other legally required records | Article 6(1)(c), legal obligation | Any special-category data requires a separate Article 9 condition |

This is the intended mapping, not a substitute for the controller's documented decision. The controller must confirm each purpose, the actual data fields and whether any processing intentionally reveals, infers or uses religious/philosophical beliefs. Article 6 consent alone is not an Article 9 condition.

Explicit consent under Article 9(2)(a) is the proposed condition for Personalisation and for any analytics purpose that processes special-category belief data. It must be specific, informed, freely given, affirmative, recorded and as easy to withdraw as to give. The live consent wording identifies the relevant account activity or placement context and the recommendation or analytics purpose. Personalisation and Service improvement analytics are separately presented choices, but Personalisation requires Service improvement analytics to remain enabled. Sponsor measurement remains a separate optional choice.

Do not use legitimate interests to bypass Article 9 or PECR. For operational processing that does not involve special-category data or terminal storage/access, legitimate interests may be considered only after a documented necessity and balancing assessment. A working security LIA is in [security-legitimate-interests-assessment.md](security-legitimate-interests-assessment.md); controller approval and verification of actual log fields/retention remain outstanding.

## 4. PECR

The anonymous pipelines have been removed rather than relying on the statistical-purposes exception. Sponsor measurement is advertising measurement and is gated behind prior explicit opt-in.

The controller must still inspect actual web and native behaviour for storage/access technologies. Check Vercel Web Analytics, Speed Insights, application code, embedded WebViews, local databases and any SDKs. Do not assume that memory-only queues, account linkage, first-party processing or short retention automatically avoids PECR. Any optional storage/access must be covered by valid prior consent where required, with withdrawal stopping future access.

## 5. Sponsor targeting and reporting

Sponsor eligibility may use campaign configuration and the current page context to decide which campaign to show. Do not persist a person's religious-content interests for sponsor targeting or link sponsor campaigns to their recommendation profile.

Sponsor measurement reports must include only account-linked events from users who enabled Sponsor measurement. Do not extrapolate these results to all deliveries, total reach or all CathoScroll users. No campaign served totals or anonymous delivery counts are collected.

## 6. Retention and technical controls

- Signed-in raw feed/community/sponsor event records and the restricted viewer bridge: up to 180 days. Separate HMAC-protected API rate-limit records are security data, opportunistically pruned after two days.
- Native pending signed-in analytics: encrypted app-private storage, maximum 2,000 events per stream, seven-day expiry, acknowledgement deletion and account/consent cleanup.
- Website pending signed-in analytics: memory-only retry queues.
- Derived Personalisation profile: delete on Personalisation withdrawal; retain no longer than required for the active recommendation purpose.
- Consent records/history: retain only as needed to demonstrate and administer the user's choices, subject to account deletion and legal requirements.
- Anonymous analytics and sponsor delivery counters: not collected; the legacy anonymous tables, functions, cron jobs and queues were removed by the 2.4.0 production database upgrade; current code and schema checks prohibit their reintroduction.

Withdrawal must stop new collection locally immediately, clear pending events for the withdrawn stream, prevent subsequent uploads, and synchronise the denial to the server when connectivity returns. Do not silently switch lawful basis for the same optional purpose after withdrawal.

## 7. DPIA, records and provider due diligence

Complete a DPIA screening and a proportionate DPIA. A full DPIA is mandatory if the processing is likely to result in high risk; assess the scale of special-category data, systematic profiling, vulnerable users, data linkage and likely effects. Keep a record of processing activities, purpose-specific retention, access controls, processor instructions, consent evidence and data-subject request procedures.

Verify current Article 28 processor terms, subprocessors, processing locations, international transfer safeguards, security logs and retention for Vercel, Supabase and every other provider. Update the privacy notice with controller identity, purposes, Article 6 bases, Article 9 conditions, recipients, transfers, retention, rights and complaint route. Complete the ICO fee self-assessment and confirm registration status. As a sole trader, the controller may fall into Tier 1 (£52 annually where turnover is no more than £632,000 or staff numbers no more than 10), unless a specific exemption applies. Do not assume exemption; consider the public-register address before registering.

## 8. Implementation and ongoing verification checklist

- Confirm all anonymous analytics clients, APIs, controls, native queues, SQL tables/functions, cron jobs and admin/sponsor reporting paths are removed.
- Confirm sponsor delivery creates no served counter, event receipt, session token, frequency record or aggregate delivery row when measurement is off.
- Confirm opted-in signed-in Sponsor measurement records only qualifying viewable impressions, clicks after viewability and bounded active-duration events, with frequency derived from consented viewability events.
- Confirm signed-in Service improvement analytics and Personalisation remain properly gated and withdrawal-safe on web, Android and Electron.
- Confirm no sponsor targeting or organic ranking uses religious-interest profiles or sponsor activity.
- Run full tests, type-check, lint, production build and Android/Electron builds; obtain fresh independent code review.
- The production SQL and v2.5.1 deployment have already been applied. Obtain controller and solicitor sign-off for the current processing model; these approvals remain outstanding and must be completed before any further material rollout. Do not treat the completed deployment as legal approval.


## Withdrawal behaviour

A withdrawal stops collection immediately, clears the relevant local queue, deletes the account's raw event records and receipts for that purpose, and rebuilds recent aggregate reporting without those records. Service improvement withdrawal also removes the user's viewer-bridge rows and refreshes any private recommendation profile without passive reading signals. Sponsor measurement withdrawal removes account-linked sponsor events and placement receipts and rebuilds recent campaign aggregates from the remaining opted-in event ledger. Older aggregate totals may remain only where they no longer identify or link to an individual.
