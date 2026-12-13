# CathoScroll 2.6.0 - legal and compliance review

**Review date:** 13 December 2026  
**Controller/operator:** Joshua Argent, trading as CathoScroll (UK sole trader)  
**Status:** Engineering and documentation review only. This is not legal advice, a completed DPIA, or controller/specialist approval.

This review records issues identified while checking the v2.6.0 release candidate. It deliberately distinguishes implemented technical controls from legal decisions and provider-contract checks that remain outstanding. A passing software build does not establish legal compliance.

## 1. Controller identity and contact details

**Status: publication change completed; external registration still to check.**

The public Privacy Policy identifies Joshua Argent as the sole-trader controller and includes the business contact address supplied by the controller. The same address is published in the Terms, Cookie Policy and Contact page. This addresses the missing public geographic contact-address item for the online service, assuming it is the address at which the sole trader is established.

The controller has chosen to publish a home address. This is a deliberate privacy trade-off: the address is public on the website and in the public source repository. Do not copy it into additional documents or systems unless required.

The ICO data protection fee self-assessment remains outstanding. Sole traders must assess whether they need to pay or qualify for an exemption. If registration is required, confirm what address will appear on the ICO public register and that it is accurate.

Relevant guidance:
- Electronic Commerce (EC Directive) Regulations 2002, regulation 6: https://www.legislation.gov.uk/uksi/2002/2013/regulation/6
- ICO data protection fee: https://ico.org.uk/for-organisations/data-protection-fee/

## 2. Special-category data, analytics and personalisation

**Status: unresolved controller/legal decision; release blocker for claiming legal approval.**

CathoScroll is a Catholic educational service. Account-linked topic and reading activity, selected interests and derived recommendation profiles may reveal religious or philosophical beliefs. Where the processing reveals those beliefs, it is special-category data.

The controller must identify and document:
- an Article 6 lawful basis for each processing purpose;
- a separate Article 9 condition wherever special-category data is processed;
- the exact data and purposes covered by each explicit consent;
- why each data field and retention period is necessary and proportionate;
- withdrawal behaviour and evidence of consent.

The working records propose Article 6(1)(a) consent and Article 9(2)(a) explicit consent for relevant optional processing. That proposal is not an approved legal conclusion. The operational analytics purpose, Personalisation purpose and sponsor measurement purpose need separate analysis. The review must also cover core account features: bookmarks, learning progress, quiz results, comments, replies and private notes may reveal religious or philosophical beliefs in context. The current ROPA maps ordinary account processing to Article 6(1)(b) but leaves Article 9 for special-category content to be assessed separately. Article 6 contract is not, by itself, an Article 9 condition. Determine which core data actually reveals beliefs and identify a valid Article 9 condition for each affected activity before treating the processing as lawful. Public content deliberately made public may require a different analysis from private notes, reading activity and progress. A legitimate-interests assessment for security does not provide an Article 9 condition for religious-belief processing.

The current consent implementation also couples Personalisation with Service improvement analytics: enabling Personalisation automatically enables Service improvement, and the user must turn off Personalisation before withdrawing Service improvement. This needs a documented necessity and consent-granularity review. If the purposes are not objectively inseparable, redesign the controls so each purpose can be independently refused and withdrawn. Do not treat the current wording alone as proof that the arrangement is valid.

Relevant guidance:
- ICO special-category data: https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/lawful-basis/a-guide-to-lawful-basis/special-category-data/
- ICO explicit-consent conditions: https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/lawful-basis/special-category-data/what-are-the-conditions-for-processing/

## 3. Children and age-appropriate design

**Status: unresolved; child-focused assessment required.**

The Terms permit users aged 13 and over, subject to local minimum age and parent/guardian permission where a user is under the age of majority. CathoScroll is a public Catholic educational service and may be accessed by children. The current privacy notice only says it is not directed to children under 13; that does not resolve the position for users aged 13-17.

The ICO Children's Code applies to online services likely to be accessed by children. The controller must complete a child-focused DPIA, consider the best interests of children, decide whether to establish user age or apply the code's protections to everyone, and assess transparency, profiling, data sharing, privacy settings and age-appropriate defaults. Particular care is required where religious-belief information or inferred interests are processed.

The existing personalisation/analytics DPIA screening mentions minors but is not a completed Children's Code DPIA and has not been approved. Do not claim this issue is resolved by the current minimum-age clause.

Relevant guidance:
- ICO Children's Code - DPIAs: https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/childrens-information/childrens-code-guidance-and-resources/age-appropriate-design-a-code-of-practice-for-online-services/2-data-protection-impact-assessments/
- ICO Children's Code - age-appropriate application: https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/childrens-information/childrens-code-guidance-and-resources/age-appropriate-design-a-code-of-practice-for-online-services/3-age-appropriate-application/

## 4. PECR and device storage/access

**Status: technical verification outstanding.**

The Cookie Policy describes essential cookies, authentication, browser local storage, IndexedDB, offline storage and optional analytics. The working DPIA correctly notes that PECR cannot be dismissed merely because data is account-linked, first-party, or stored outside a traditional cookie.

Inspect actual production behaviour on web and native WebViews, including Supabase authentication, Vercel Web Analytics/Speed Insights, local storage, IndexedDB, SQLite and other SDK storage/access. Record which technologies are strictly necessary, which require prior consent, and how withdrawal prevents further access. Verify the deployed experience rather than relying only on source-code comments or policy wording. The current Cookie Policy explains broad technology categories and names providers, but it does not provide a verified cookie-by-cookie/storage inventory with each identifier, purpose, first/third-party status, session/persistent status and lifetime. Complete that inventory and update the notice with accurate details. The ICO requires clear and comprehensive information about what technologies are used, their purposes, third-party involvement and how long information is stored or accessed.

## 5. Processors and international transfers

**Status: material provider-contract actions outstanding.**

### Vercel

The production CathoScroll project is recorded as using Vercel Hobby, with production functions in US East (iad1). Vercel's Terms restrict Hobby use to personal or non-commercial purposes. CathoScroll offers paid sponsor campaign placements, so the controller must not assume the current Hobby deployment is permitted for commercial operation.

Vercel's DPA states that it applies to Pro and Enterprise customers, not Hobby. Before commercial operation, obtain written confirmation from Vercel that the current use is permitted or move the project to a suitable plan and confirm that the DPA is incorporated. This may involve a paid subscription. No plan change has been made in this review. There is a further DPA limitation: Schedule 1, section 6 says customers are prohibited from including sensitive data or special-category data in Customer Data. A source review confirms that Vercel-hosted route handlers receive authenticated user IDs and topic/category context: analytics feed-event routes accept account-linked event batches; recommendation routes authenticate the user and process account-bound cursors; sponsored-campaign routes accept category slugs and topic IDs and use the authenticated user ID; search receives the search query; notification routes return topic IDs/slugs and notification content. In a Catholic learning service, these combinations may reveal religious or philosophical beliefs. This creates a concrete risk that special-category data is included in Vercel Customer Data, not merely a hypothetical analytics concern. Map all remaining route paths, headers, function payloads, analytics, logs and support systems, and obtain written confirmation from Vercel that the relevant processing is permitted or redesign the architecture so this data does not pass through Vercel. Moving to Pro alone does not resolve the DPA restriction. Vercel's current Terms also state that Hobby customers may have their content used for AI/ML model training and shared with third parties for model improvement; the Terms provide an opt-out mechanism. Review the scope and set the team preference to opt out if that use is not intended. This is separate from the DPA and special-category-data issue.

Sources:
- Vercel Terms: https://vercel.com/legal/terms
- Vercel DPA: https://vercel.com/legal/dpa

### Supabase

The production project is recorded in AWS Stockholm (eu-north-1). The public Supabase DPA has been reviewed, but the controller must confirm it is incorporated into the actual account terms, obtain the current subprocessor list, identify all transfer paths and complete/retain any required transfer assessment.

### Formspree and email

The contact form is active and sends name, email, subject and message to Formspree. The working ROPA records US hosting and SCC reliance, but the controller still needs the actual DPA, current subprocessors, processing/retention details and confirmation of the destination mailbox provider and its terms.

Do not mark processor due diligence complete until the relevant account-specific contracts and transfer safeguards have been retained.

## 6. Sponsorship and advertising

**Status: one presentation correction implemented; governance and contract approval outstanding.**

The sponsor feed component now displays an upfront “Ad” label and retains any sponsor-provided disclosure as supplementary text. This is clearer than relying on “Sponsored” alone. The Terms have been updated to describe paid placements as advertising.

This code change does not approve every campaign or guarantee that every creative is compliant. Review the actual presentation on all platforms and ensure each paid placement is immediately recognisable as advertising. Maintain separation between paid placement and editorial/educational decisions.

Before accepting sponsor campaigns, approve written sponsor rules and a standard sponsor agreement covering eligibility and prohibited categories, due diligence, substantiation, creative approval, placement scope and dates, fees and VAT treatment, payment deadlines, cancellation, refunds, campaign suspension, complaints, intellectual property, liability, reporting definitions and the absence of editorial control. The current Terms refer to a written sponsor agreement or invoice, but a complete standard agreement and approved sponsorship policy have not been evidenced in this review.

Relevant guidance:
- CAP Code, Section 2 - Recognition of marketing communications: https://www.asa.org.uk/type/non_broadcast/code_section/02.html
- ASA guidance on advertisement features: https://www.asa.org.uk/advice-online/recognising-ads-advertisement-features.html

## 7. Consumer-facing terms, liability and indemnity

**Status: specialist review required.**

The Terms apply to ordinary users as well as sponsor organisations. The limitation-of-liability section excludes several categories of loss “to the fullest extent permitted by law”, and the indemnity section is broadly worded. The current text does not expressly set out the main non-excludable liability categories or explain that statutory consumer rights are unaffected.

Have a UK solicitor review the clauses against the Consumer Rights Act 2015, the Consumer Rights Act digital-content/service provisions where applicable, the Unfair Contract Terms Act 1977 and rules on unfair consumer terms. In particular, check whether the broad indemnity is appropriate for ordinary users, including minors, and distinguish consumer terms from sponsor B2B terms. Do not assume “to the fullest extent permitted by law” alone cures an otherwise unfair or unenforceable term.

## 8. Accounting, invoices and records

**Status: controller/accountant confirmation outstanding.**

Confirm whether CathoScroll must register for VAT, the correct VAT treatment of sponsor services, invoice requirements, accounting record retention and treatment of refunds/credit notes with an accountant or HMRC guidance. The ROPA currently says sponsor invoice/payment retention periods still need to be set. Do not invent a retention period in the privacy notice before the controller has established it.

## 9. Release position

The following technical/documentation changes have been made in the v2.6.0 candidate:
- sole-trader controller identity and contact address published in the legal pages and Contact page;
- sponsor feed paid placements now have an upfront “Ad” label;
- release and governance documents record the outstanding issues and avoid claiming legal approval.

The following remain open:
1. Controller approval of Article 6 and Article 9 positions for each relevant purpose.
2. Completion and approval of the analytics/personalisation DPIA.
3. A Children's Code assessment and child-focused DPIA, with resulting product safeguards.
4. PECR storage/access verification on deployed web and native clients.
5. Vercel Hobby commercial-use restriction and DPA applicability, including the DPA's special-category-data prohibition and confirmed account/topic data flows through Vercel routes.
6. Supabase, Formspree and mailbox processor contracts, subprocessors and transfer assessments.
7. ICO fee self-assessment and any required registration.
8. Sponsor policy and standard sponsor agreement approval.
9. Accounting/VAT and sponsor financial-record retention confirmation.
10. Specialist UK data-protection/legal review, including the consumer liability and indemnity clauses in the Terms.

The controller has waived physical-device acceptance testing for this release. That waiver is recorded separately and is not evidence of physical-device testing.

**Conclusion:** the address and advertising-label corrections are complete, but the release is not yet legally approved. The controller should not describe CathoScroll as fully legally compliant, and should not begin commercial sponsor operations on the current Vercel Hobby plan without resolving the provider restriction.
