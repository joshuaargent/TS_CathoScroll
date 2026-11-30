# CathoScroll AQA A-level Computer Science NEA technical audit

This is an engineering audit of the current implementation, not a substitute for the candidate's own NEA evidence.

## Scope and AQA criteria

AQA 7517 assesses Analysis (9), Design (12), Technical Solution (42), Testing (8), and Evaluation (4). Source review alone cannot verify the analysis objectives, complete design pack, executed test evidence, or objective-based evaluation. Keep objectives measurable and link each to actual tests and results.

## Source-level findings

### Recommendation feed

The database procedure public.get_my_recommendation_page uses a JSON cursor with per-category served counts and keyset positions. It selects the category with the lowest served-to-weight ratio, avoids a third consecutive item from one category where possible, and advances only the selected category's keyset. It validates cursor shape, size, types, bounds, duplicate slugs, and authenticated-user ownership.

Invariants to document and test:
- Cursor userId must match auth.uid(); page size is bounded.
- Category slugs are unique and valid.
- Keyset ordering is (order_index, id), preventing repeats on a stable dataset.
- Personalisation weights apply only with the current explicit consent version; otherwise baseline weights apply.
- Fewer than the requested number of items may be returned when no eligible topics remain.

### Moderation

The admin_manage_comment_ban, admin_review_comment_ban_appeal, and admin_review_comment_report procedures validate inputs and administrator role in SECURITY DEFINER functions, lock report/appeal rows, and apply related changes transactionally.

Important hazard: report-hide sets comments.is_deleted=true. The added report-review history records the prior deletion state and restores that exact value, rather than blindly making a previously deleted comment visible. Ban hiding records comments newly hidden by that ban, which is a safer restoration basis.

### Undo/redo implementation and remaining validation

Report-review undo/redo is implemented as a durable server-side history, transactional report-review RPC, administrator-only API, and dashboard controls. It records before/after report fields and comment deletion state, locks affected rows, compares expected state before undo/redo, and refuses stale conflicts. The stack is scoped per administrator. A newer active action blocks redo of an older undone action, so branching cannot replay stale work. Only report dismiss/resolve/hide actions are reversible; bans and appeal decisions are intentionally excluded.

This is source-level implementation, not verified behavior. CI and database execution must validate authorization, rollback, stack branching, repeated cycles, and concurrent changes before merge.

## Required verification matrix

| Area | Case | Expected result |
|---|---|---|
| Permissions | unauthenticated/non-admin undo or redo | Denied; no state/history change |
| Atomicity | failure after mutation | Entire transaction rolls back |
| Undo/redo | undo then redo | Exact recorded report/comment states restored |
| Branching | undo then new action | Redo of the older action is blocked |
| Conflict | moderator changes target afterward | Operation refuses; no overwrite |
| Scope | unsupported action | Rejected without mutation |
| Repeat | undo/redo twice | No duplicated effects; invalid repeat rejected |
| Report hide | comment already deleted before review | Undo does not make it visible |
| Ban restore | another action changed hidden comment | Restoration does not override later state |
| Cursor | malformed, oversized, duplicate, wrong-user | Rejected |
| Pagination | stable dataset across pages | No duplicates; deterministic ordering |
| Consent | absent/false/outdated personalization consent | Baseline ranking; no personal signals |

## Comments and pseudocode

Use pseudocode comments for algorithms, invariants, state transitions, and non-obvious security decisions. Comments should explain intent, not restate syntax. Keep algorithm descriptions in design documentation and connect them to tests; avoid repetitive comments on straightforward JSX or CRUD.

## Release gate

Run the repository's lint, type-check, tests, and build scripts; inspect CI; validate the production-upgrade SQL against a disposable database matching the supported PostgreSQL/Supabase version; then verify deployed schema separately. This source review did not execute those checks and does not claim they pass.