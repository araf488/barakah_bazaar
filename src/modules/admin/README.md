# Admin / Backoffice module

**Status:** Phase 2B complete — audit trail, catalog write-side, account management, staff invitations (with resend), customer accounts opened by support, and auth settings

Order management, catalog and inventory CRUD, promotions, dispatch, reports, staff roles and the audit log.

## Owned tables

- `admin_audit_log` ✅ — append-only; the application has no update or delete. The one exception is the one-time scrub migration `20261014120000_scrub_user_credentials_from_audit`, which stripped password hashes and TOTP fields from existing `User` rows. `AdminMapper.toAdminUser` is an allowlist, so none are written now
- `staff_invitations` ✅ — pending permission grants; no RLS policy at all, which is a deny

## Changing an account

Role changes, enabling, disabling, signing out and resetting two-step sign-in all go through
`AdminUserRepository.changeAccount`: one transaction that locks the account, asks the service to
decide, writes the row, **ends every session the account has**, and appends the audit row. A
failure changes nothing, so the caller simply retries.

The `users.role` column is where a role lives, and the only place. `SessionAuthGuard` reads it on
every request and no token carries a role claim, so a change applies from the very next request.

Ending the sessions is what makes the rules hold. A session opened as a customer never passed the
second factor staff need, and one that outlived a disabled account would work again once the account
was enabled. A sign-in racing the change cannot slip through: inserting a session needs a lock on its
user's row, so it either commits first and is ended, or waits and is refused by the re-read in
`SessionService.issue`.

| Rule                                                                                                                              | Answer                            |
| --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Nobody may act on their own account                                                                                               | 403 `CannotActOnSelf`             |
| SUPPORT may enable and disable customers only                                                                                     | 403 `StaffAccountNeedsSuperAdmin` |
| The last enabled super admin stays. Counted with every super admin locked, so two of them removing each other cannot both succeed | 409 `LastSuperAdmin`              |
| `POST /admin/users/:id/sign-out` and `/two-step/reset` are for staff accounts (SUPER_ADMIN only)                                  | 409 `NotStaffAccount`             |

**A two-step reset** is for someone who lost both their phone and their recovery codes. It clears the
secret, the lockout and the codes. Until they set it up again the password alone gets them to
enrolment, so be sure who is asking.

## Reading accounts

`GET /admin/users` lists accounts, newest first; `group=customer|staff` narrows it. `GET
/admin/users/:id` adds whether the email is proved and two-step sign-in is on, and
`GET /admin/users/:id/orders` gives the last 10 orders as number, date, status and total, and nothing
else: no address, items or payment.

SUPPORT sees customers only. Its list is always narrowed to them, and asking for staff, by group, by
role or by id, is a 403 (`StaffAccountHidden`).

`lastSeenAt` is worked out from the account's sessions, for one account only. Nothing writes
`users.last_seen_at`, so lists and audit rows carry null. Sessions are deleted once their ceiling
passes, so null means "not lately", not "never".

A search matches the email and the name, and the phone on the account when the text is one
(`BangladeshPhone.searchDigits`). A customer's is the phone they confirmed, not the ones on their
addresses or orders. A staff member's is the one they typed on their own page, see below.

## A staff member's own details

`PUT /admin/me` saves the caller's own name and phone, for every staff role. Both are always sent;
`phone: null` removes it. A change writes a `staff.profile_updated` audit row, and saving the same
details again writes nothing. A number another account has is a 409.

**The phone is a contact number, not a way in.** No code is texted, so a new number clears
`phoneVerifiedAt`. The email cannot be changed here, because it is what they sign in with, and the
role is another super admin's to change.

## Staff invitations

Inviting someone who does not have an account yet, as opposed to changing the role on one that
does. Those are deliberately two endpoints: two paths to the same state invite drift, so an
address that already has an account is refused with `InviteeAlreadyExists` and pointed at the
role-change route.

**The token is a bearer credential that grants a permission, and is handled like one.** 32
bytes of entropy, only its SHA-256 stored, never logged, and never returned by any read
endpoint — a compromised staff account must not be able to list pending invitations and accept
one. The raw value exists once, in the email. While `EMAIL_PROVIDER=noop` the create response
echoes it so the super admin can hand the link over, and `emailSent` is false; with a real
provider the token field is null, even when the send fails: send a new link instead. The role must
be a staff role: `CUSTOMER` is a 400.

The list names who sent each invitation (`invitedByName`: their name, or their email), and is at
most 50 to a page. Only the operator's start-up invitation has no inviter.

`POST /staff/invitations/accept` is **public**: the invitee has no account yet, so the emailed
token is the credential, and the route sits in the per-IP auth throttle bucket. It carries no
`@Roles`, and lives on its own controller because the class-level `@Roles(SUPER_ADMIN)` on the
management controller would otherwise apply. The account is created on accept, with a verified
email (the invitation link proved the address) and the invited role. **No session is returned**:
staff accounts require a second factor, so the invitee signs in afterwards and enrols MFA. An
address that already has an account gets a 409; the admin role-change endpoint is the path for
that case.

An unknown token and a revoked one return the **same** 404, so the endpoint cannot be used to
discover which tokens exist. An expired one returns 410, which is safe to distinguish because
the caller already proved possession.

Accepting closes the invitation and creates the account in **one transaction**
(`StaffInvitationRepository.acceptCreatingAccount`). The two must not be able to disagree: a
closed invitation whose account never landed would spend the token and give the invitee
nothing. A failure therefore creates nothing and leaves the invitation open, and the caller can
retry. A weak password is refused before anything is written, so the same link works again.

Two invitations racing to accept the same token cannot both win: the `UPDATE` filters on
`status = PENDING`, so the loser writes nothing, grants nothing, and gets a conflict rather
than closing an invitation twice.

Expiry is **derived from `expires_at`, never a status value.** A row cannot claim to be open
while its deadline has passed, and only a deliberate act moves the status column.

## Customer accounts opened by support

`POST /admin/users` (SUPER_ADMIN, SUPPORT) opens a CUSTOMER account for someone who ordered by
phone or in person. The role is fixed in code and `forbidNonWhitelisted` rejects a `role` field.
The account gets a random, never-disclosed scrypt hash, `emailVerifiedAt: null`, and the customer
sets a real password through the ordinary password-reset email (`PasswordResetService.request`,
60-minute TTL). That email says "reset your password", which is accepted for assisted sign-ups.

The address is checked case-insensitively before hashing (409 `CustomerAlreadyExists`); a unique
index on `users.email` decides a lost race to the same 409. The create and its
`customer.created_by_staff` audit row are one transaction. A failed reset request is logged at warn
and never fails the committed create, so `passwordSetupEmailQueued: true` means "handed off", not
"sent". It is false while `EMAIL_PROVIDER=noop`: the customer has been sent nothing, and needs the
forgot-password email once email is on. The response never carries the password, token or code. A pending staff invitation for the
same address is not checked, so a later accept of it answers 409.

## Resending an invitation

`POST /admin/staff/invitations/:id/resend` (SUPER_ADMIN) rotates the token and extends the
deadline to 7 days from now; role and email never change. In one transaction it updates
`{ id, status: PENDING }` with the new `tokenHash` and `expiresAt` and appends a
`staff.invitation_resent` audit row (the hash is never in it). An expired invitation that is still
PENDING may be resent. The old link dies at commit because its hash is gone.

Resend and accept cannot both win. The accept claim matches `{ id, status: PENDING, tokenHash }`,
so an accept that read the invitation before a committed resend claims nothing and answers 409
`InvitationNotPending`; a resend that waits on an accept's row lock finds the status ACCEPTED and
updates nothing. Revoke vs resend and resend vs resend are status-guarded the same way. The raw token
is in the response only while `EMAIL_PROVIDER=noop`.

## First SUPER_ADMIN bootstrap

`StaffBootstrapService` runs at start-up (`onApplicationBootstrap`) and does nothing unless
`BOOTSTRAP_SUPER_ADMIN_EMAIL` and `BOOTSTRAP_SUPER_ADMIN_TOKEN` are both set (the env schema
refuses half of the pair, and a token outside 32-128 URL-safe characters). It then opens a
SUPER_ADMIN invitation for the address whose token hash is the SHA-256 of the configured token,
so the operator takes it up at `/admin/accept-invitation?token=<token>` through the ordinary
accept endpoint. The token is the operator's own secret: nothing is emailed, returned or logged.

The row has `invited_by = NULL`, which is what marks it as the operator's; staff-sent invitations
always carry an inviter. Opening it writes no audit row, because `admin_audit_log` needs a staff
actor and none exists; the `staff.invitation_accepted` row records the take-up with this row as
`before`. Every outcome is a log line and none blocks start-up: an address that already has an
account, an open invitation for this token, a used or expired token (refused: set a new one), and
an open staff-sent invitation for the address (left alone) all open nothing. An older open
bootstrap invitation for the address is rotated onto the new token and deadline instead of a
second one being opened. Operator steps are in `deploy/vm/RUNBOOK.md`.

## Auth settings

`GET` / `PATCH /admin/auth-settings` are SUPER_ADMIN only. Read and write share one rulebook
(`auth-settings.rules.ts`), so a value the write accepts is one the read keeps. The read
bound is wider: a SQL-set window above `SettingsMinutesMax` (10 years) is enforced but cannot be
re-submitted.

- **Fallbacks and healing.** GET returns the effective settings plus `fallbacks`, the fields whose stored value was invalid and is served as its default. PATCH merges over the effective settings, so an unrelated change never fails on a bad stored field, and writing heals it. The audit row keeps the evidence: `after.healedFallbacks` and `before.healedFrom` (the raw stored values).
- **Compare-and-set.** The write is guarded on the `updatedAt` it read. A lost race answers 409 `SettingsChangedConcurrently`; reload and retry. Without it, a stale `staffMfaRequired: false` could re-disable staff MFA with no confirmation. A form should also send the `updatedAt` it was filled from as `expectedUpdatedAt` (null when there was no row): anything written since is the same 409. Left out, only the write itself is guarded.
- **Turning staff MFA off** needs `confirmDisableStaffMfa: true` (400 otherwise) and is audited as `auth.staff_mfa_disabled`.
- **Turning staff MFA back on** revokes every active non-CUSTOMER session in the same transaction as the write and its audit row (`auth.staff_mfa_enabled`, `after.revokedStaffSessions`) and returns `staffSessionsRevoked`. The acting admin's own session ends too: the guard checks `revokedAt` per request, so their next call is a 401. After the commit each affected user's Redis session cache is bumped; a failed bump is logged at warn and the cache TTL (300 s) is the backstop.
- **Propagation.** `propagatesWithinSeconds` (`AUTH_SETTINGS_CACHE_SECONDS`) covers new sign-ins and refreshes on other instances. Existing sessions keep their absolute deadline.

## 503 rule

A **lookup** fault (the read returned `null` before any write) answers 503
`ErrorMessages.ServiceUnavailable`. A fault in an **audited write** (`*Audited` returned `null`)
answers 503 `AdminMessages.AuditTrailUnavailable`. This holds for every endpoint here, including
create customer, invite, revoke, resend and the settings PATCH; both are 503, so clients tell them
apart by message. A lost race is a 409, never a 503.

## Product images

Files never stream through this API: staff request a signed URL and PUT straight to Supabase
Storage, then register the result.

The client supplies an **object path, never a URL** — and only one we issued. A
caller-supplied URL could point anywhere, which would turn a product image into an
arbitrary-content embed on the storefront; the path is additionally required to sit under
`products/{productId}/`, so one product cannot register another's file. The filename is
generated server-side, because a caller-chosen name is a path-traversal and collision vector.

One image per product is primary. Promoting clears the previous one in the same transaction,
and deleting the primary hands it to the next by sort order.

## Audit trail

`AuditLogService.record()` returns a **boolean, and the caller must decide what a false
means.** That is deliberate: losing the record of a description edit is regrettable, losing
the record of a price change or a role grant is not acceptable. Money- and
permission-touching operations must treat `false` as a failure and refuse the write, using
`AdminMessages.AuditTrailUnavailable`.

Catalog writes go further than `record()`: `AdminCatalogRepository.writeAudited` performs the
domain write and its audit row in ONE transaction, so a price that changed without a record of
who changed it cannot exist. A `null` from any write means both rolled back, and the service
surfaces `AdminMessages.AuditTrailUnavailable`.

`GET /admin/audit-log` (SUPER_ADMIN) reads it back, newest first, and by id within one moment, so no
row is repeated or skipped between pages. It filters by person, action, kind of record, one record
and a time window (`from` included, `until` not). An id or a moment the database could not compare is
a 400. Each entry carries `actorName` as it is now beside the email and role as they were, and
`targetType`, `targetId`, `targetLabel`: the record a reader would open. A pack leads to its product,
a payment to its order, an image to its product, and an account that shops now is a `Customer`, not a
`User`, since the portal shows the two on different pages. `RecordNamesRepository` finds the names, for this
list and the dashboard's feed. If it fails, the log is still shown, without names.

Order status changes, stock received and stock counts are not here. They have their own append-only
histories: `order_events` and `stock_movements`.

Actions are a closed set (`AdminAuditActions`, and the inventory module's own), not free text — the trail is queried by
action, and a typo'd verb makes a write invisible to the search that would have found it.

`before`/`after` are serialised with an explicit BigInt replacer rather than relying on the
global hook `main.ts` installs, so the service behaves identically outside the bootstrap.

## Design notes

- Every endpoint carries an explicit `@Roles(...)`. There is no default-allow for staff routes.
- Every write appends to admin_audit_log: actor, entity, before/after, timestamp. Non-negotiable once money and stock are involved.
- Role changes are a single write to `users.role`, transactional with their audit row. That column is the source of truth; nothing outside this database holds a copy.
- Bulk CSV product import: `POST /admin/catalog/import`. One row is one VARIANT; rows sharing
  a slug become one product, which is how a grocery catalog actually arrives (250g / 500g /
  1kg of one item) and lets a buyer maintain the file in a spreadsheet.

  **Create-only and all-or-nothing.** An existing slug is an error, not an update — editing
  live prices through a spreadsheet upload is a different and much riskier feature, and
  conflating them means a typo'd slug silently rewrites a real product. Every row must
  validate before anything is written, because a partly-applied import is worse than a
  rejected one: nobody can tell which half landed.

  Send `dryRun: true` first. The report lists every problem with its line and column, so a
  buyer fixes the whole spreadsheet in one pass. The route answers 200 even when rows were
  rejected — the body IS the report, and a 4xx would make the portal treat a useful
  validation result as a failure. Capped at 500 rows so the write fits one transaction.

## Before writing code here

Copy the shape of `src/modules/catalog` — controller → service → repository,
with the mapper owning the wire format and constants in `<module>.constants.ts`.
The rules that apply to every module are in the repository README under
**Conventions**; the ones this module will get wrong if skipped:

1. Every public method on the controller, service and repository wraps its body
   in `try`/`catch` and logs with the error object first.
2. Services return `ServiceResponse<T>`; only the controller turns that into an
   HTTP status, via `unwrapOrThrow`.
3. Money is integer poysha (`BigInt`), converted to a number only in the mapper.
4. Unit tests for every layer this module touches, in the same commit.
5. Enable RLS on any table added here, in `prisma/rls/`, in the same commit.
