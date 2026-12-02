# Restaurant QR Ordering

A dine-in ordering app with three interfaces in one SPA. Customers use a permanent table QR and temporary four-digit PIN. A waiter confirms the order in person before the transaction that approves it and releases a kitchen ticket. Kitchen Display is part of the Server App. The seeded menu is fictional and the restaurant is named `{ RESTAURANT NAME }`.

## Stack

Node.js 22 for tooling, React, TypeScript, Vite and Tailwind CSS for the SPA, Supabase Auth/PostgreSQL/RLS/Realtime for the backend, and Vercel for hosting. PostgreSQL RPCs implement the backend. A separate always-on Node server is unnecessary for this MVP.

## Set up

1. Run `npm ci` with Node.js 22. Copy `.env.example` to `.env.local` and enter the dedicated Supabase project's URL and publishable key. The frontend never needs a secret or service-role key.
2. Apply the SQL files under `supabase/migrations` in filename order. With a linked Supabase CLI this is `supabase db push`. For a fictional demo only, also apply `supabase/seed.sql`. The seed creates ten tables and six dishes without creating users, PINs or permanent QR credentials.
3. Create or invite staff in Supabase Auth. Bootstrap the first manager using that Auth user's exact UUID in the SQL editor:

   ```sql
   insert into dining.staff (restaurant_id, user_id, role)
   values ('11111111-1111-4111-8111-111111111111', '<auth-user-uuid>'::uuid, 'manager');
   ```

   The UUID shown for the restaurant is the demo restaurant. For a fresh restaurant, first insert a named row in `dining.restaurant` and use its generated UUID. Managers can assign waiter, kitchen and manager access to existing Auth accounts in the Admin Panel. Configure Auth email delivery and set passwords if using invites. Disable public signup when using invitation-only staff provisioning.
4. Run `npm run dev`. Sign in as manager, open Admin → Tables & QR, generate a QR and print or download it. A QR is a bearer locator. For printing later, retain the downloaded image. Replacement and revocation invalidate the previously printed locator.
5. Open the table from the staff floor and give the guest the displayed PIN. The app only displays plaintext PINs on issuance. A refresh requires staff to rotate the PIN to display another code. Keep a waiter and kitchen sign-in available to test the handoff.

## Routes

| Path | Interface |
|---|---|
| `/menu/:tableToken` | Public menu, guest cart, orders and service requests |
| `/login` | Staff sign-in |
| `/server` | Staff floor and optional QR scanner |
| `/server/tables/:id` | Visit, PIN, manual order, amendments and table operations |
| `/server/approvals` | Pending customer orders |
| `/server/kds` | Kitchen and waiter ticket views |
| `/server/bills` | Bill finalization and manual payment recording |
| `/admin` | Menu, tables, QR, roles, settings and reports |

## Data and permissions

Business data lives in the private `dining` schema with RLS enabled and no client grants. Tenant foreign keys protect references. Definer RPCs have pinned search paths and explicit role grants. Staff identity comes from Supabase Auth, with the role and assignments checked against the database. PINs use a restaurant-specific HMAC; QR and guest credentials are stored as SHA-256 digests. Guest credentials expire after up to three hours and become invalid after PIN rotation, transfer, merge or checkout. Each guest order also requires a PIN. PIN attempts are capped per table session and requester. Guest status uses scoped polling. Staff subscribe to tenant-scoped change signals with periodic refetch, and KDS receives approved tickets only.

Menu configuration and immutable order/ticket lines use typed JSON option and pricing snapshots. An amendment is a separate ticket with quantity deltas. The running bill is derived from the sum of approved deltas. Finalization stores immutable financial lines and totals. Discount is fixed minor units for managers, allocated proportionally for tax calculation. Tax rounds to the nearest minor unit; no cash rounding is applied. Payment is recorded manually and an already settled bill cannot be recorded twice. Transfers preserve the active visit, while merging moves orders to a destination visit but keeps original visit references and audit events.

The PWA caches only versioned JS/CSS and icon assets. Credential-bearing requests and application data require a network connection. Vercel keeps the SPA routes available on page reload and sets browser security headers. The CSP permits Supabase's standard hostnames. Change its connect-src if using a custom Supabase hostname.

## Verification

- `npm run lint`
- `npm run typecheck`
- `npm test` runs isolated PostgreSQL tests using PGlite.
- `npx playwright install chromium` then `npm run test:browser`. Set `CHROMIUM_PATH` if using a provisioned Chromium. The browser suite uses real migrations and RPCs through a test-only HTTP/Auth adapter. It exercises mobile guest, waiter, kitchen and manager sessions. This adapter is never included in the SPA or deployed. A hosted Supabase smoke test is also required to verify GoTrue, PostgREST and Realtime.
- `npm run build`

## Deploy

Deploy to a new Vercel project using framework Vite, Node 22 and output directory `dist`. Set both `VITE_*` variables in the Vercel project and redeploy. Set the Supabase Auth site URL and allowed redirects to your intended Vercel host. Enable the Data API containing the public RPCs and ensure `public.dining_updates` is included in `supabase_realtime`. Open a table, scan the deployed QR, submit an order, verify KDS remains empty until waiter approval, move the ticket to served, then settle and check that the guest loses access. Test with the actual pilot phones, kitchen tablet and network before use.

The demo tax is 5% and needs owner confirmation. Branding, menu, images, seat counts, staff provisioning and tax/service charge rules should be set by the restaurant. Reports are basic. Direct printing uses the browser, and ticket printer integration and real payments are outside this MVP. This version records a single settled payment per bill and requires manager authority to cancel items already in preparation. The Admin Panel assigns memberships; email invitations are provisioned through Supabase Auth.

## Hosted demo

The demo uses the dedicated Supabase project `jzynfxigxjqxthknnyqh` and the Vercel project `restaurant-qr-demo`. The [public demo](https://restaurant-qr-demo-khaki.vercel.app/) uses the fictional seed. Provision the first manager in Supabase Auth and grant the membership as described above. The initial database migrations and Vercel environment variables have already been applied to those projects.

## Template branding

The landing page displays `{ RESTAURANT NAME }` and `{ RESTAURANT IMAGE }` until you set the optional `VITE_RESTAURANT_NAME` and `VITE_RESTAURANT_IMAGE_URL` variables and rebuild. Set the customer menu name under Admin → Settings and add each dish image in its menu editor. A dish without a configured photo displays `{ DISH IMAGE }`.

## Three-screen interactive demo

Open `/app` or `/demo/menu` for a connected Menu, KDS and Management workspace.

- **Menu**: category/search filters, quantities, table selection, kitchen notes and order submission.
- **KDS** (`/demo/kds`): New → Preparing → Ready → Served tickets, with a table filter.
- **Management** (`/demo/management`): order value, active/served counts, order history and menu availability controls.

This clearly labelled demo uses tab-scoped session storage and needs no credentials. Refresh retains the demo in the same tab. It does not synchronize between devices or tabs, collect payments, or calculate actual profit. Demo data never touches Supabase. Existing authenticated `/server`, `/server/kds`, `/admin` and QR guest routes remain the live operations workspace, with their existing database permission checks. Use the welcome-page staff sign-in link for those routes.

## Separate live experiences and cache behavior

- `/start`: chooser for the three independent experiences.
- `/guest`: table-link entry; a printed `/menu/:tableToken` QR goes directly to the guest menu. Guests never see staff navigation.
- `/management` (also `/app`): authenticated management app, with table occupancy, approvals, service requests and open bill totals. Existing floor, billing and admin paths remain compatible.
- `/kds`: focused, authenticated kitchen website with station filtering, completed-ticket visibility, manual refresh and fullscreen mode. Kitchen users cannot access management data; server-side RPC authorization remains authoritative.
- Install the management PWA from your browser, or use the Android demo under `../android-management`.

A single authoritative Supabase database stores orders, kitchen tickets and bills. Do not duplicate mutable order records into independent databases. Staff views retain small restaurant/role-scoped memory caches (max 40 entries), not persisted business-data copies. Sign-out/user changes and successful staff mutations clear the cache. Realtime tenant update signals trigger coalesced reads; KDS has a five-second polling fallback and the floor uses 15 seconds. With a healthy realtime connection, these views only perform a fallback safety read after 60 seconds without a successful read. Reports refresh every 60 seconds. Polling pauses in hidden tabs and refreshes on return/reconnection. Requests do not overlap inside a query; pending changes trigger one follow-up. RPC requests time out after 15 seconds. Guest status polls every five seconds because unauthenticated guests cannot subscribe to staff channels.

Offline mutations are rejected instead of queued blindly. Cached views remain visible with a connectivity warning. This is an online ordering system; offline ordering is not supported.

Validation: browser tests cover the guest → waiter approval → KDS → served → external payment record flow using real SQL in a test transport, separate roles, 360/768/1440px layouts, sign-in return destinations, cache reuse, offline warning and guest/staff separation. These tests do not substitute for live Supabase Auth/Realtime or physical Android verification. The live database initially has no staff accounts; provision manager/kitchen accounts before live acceptance. Vercel project-wide SSO also needs explicit owner approval before public guest access can be enabled.

## Waiter-assisted orders and guest consent

Manual orders, pending-order edits and additions require one of ten assistance reasons. Reasons cover no smartphone, no internet, unavailable phone/battery, menu understanding, requested senior assistance, accessibility, language, guest-requested changes, unavailable dishes and Other. Other requires at least ten characters of explanation. Reason details are capped at 120 characters.

The waiter chooses either guest phone approval (a pending proposal under My orders, followed by guest confirmation and waiter approval) or in-person approval (read back the dishes, quantities and prices, obtain guest approval, record the attestation, and send atomically to KDS). A reason alone never authorizes submission. Changing items, reasons or approval method clears the in-person checkbox. Guest-approved additions made after an earlier order use a separate pending order; in-person additions remain amendment tickets. Cancellations require explicit in-person guest approval and retain the existing manager restriction once preparation starts.

The backend validates reason codes, consent, current order version, assigned waiter and tenant permissions. Audit events retain the actor, timestamp, approval method, reason and before/after edited lines; guest phone confirmations record the customer credential ID and version. The manager report displays the reason and approval method. In-person approval is a staff attestation, not an independently verified guest signature. No offline or cross-device business-data cache is added.

## Simple staff setup and restaurant registration

Managers use Admin → Staff → enter a name and role → Review staff → Confirm and add staff. Mobile/contact email are optional; no invitation email or repeated manager login is required. The `cyberdine-staff` Edge Function verifies the existing user token and live manager membership, creates a confirmed staff Auth account, and assigns only the selected restaurant role. It returns a generated staff ID and password once. Staff IDs work at normal staff sign-in. Sessions retain the existing Supabase persistence/refresh behavior; backend authorization is still checked on every request. Managers can reset passwords for accounts provisioned by their restaurant; owner/personal accounts retain their own password flow. No passwords or service keys are stored in business tables or frontend configuration.

Deploy `supabase/functions/cyberdine-staff/index.ts` with JWT gateway verification disabled only because its body explicitly verifies the bearer token through Auth before any privileged operation. The standard server runtime `SUPABASE_SERVICE_ROLE_KEY` is used only inside that function. Keep that key out of every `VITE_*` variable. Provisioning failures clean up the newly created Auth account. Repeated request IDs do not create duplicate usernames; if a response is lost, check the staff list and reset that account's password.

`/register` supports an owner account, single restaurant or multi-branch company registration, company and owner names, business email/mobile, optional GSTIN, and each branch's restaurant name, full address, city, state and Indian PIN code. Owners review before saving. Registration data lives in the private `dining.registrations` table and is only read/updated by that owner through the restricted RPC. Repeated saves update the same pending registration.

**Payment and activation remain pending configuration.** The ₹499 monthly plan is displayed, but there is no connected payment merchant, no live checkout, no recurring mandate, and no unpaid tenant activation. The UI explicitly marks payment unavailable and registration inactive. Confirm whether multi-branch billing is ₹499 per branch or per company, connect the chosen merchant account, then implement verified payment/webhook activation before accepting payments. Client-supplied status and price cannot activate a registration or override the fixed 49900-paise plan field. Existing restaurant demo operations are unaffected by registration drafts.

Staff directory names/contact details and password-reset audit entries use the dedicated manager-only `dining_staff_directory` RPC. The onboarding migration creates only new tables and narrowly scoped APIs; it does not replace the shared ordering function.

### Restaurant onboarding (`/register`)

The owner signs up (and verifies their email when enabled) or signs in, then completes four steps:

1. Business: single restaurant or company, company name, legal structure, owner name, business email, Indian mobile and optional GSTIN.
2. Branches: restaurant name, address, city, state and PIN; optional branch mobile, table count and 14-digit FSSAI number. Companies can add up to 100 branches.
3. Payments: existing gateway or setup later, gateway account email when applicable, and a company-wide or per-branch settlement preference. Food bills are intended to go directly to the restaurant; the Cyberdine subscription is separate.
4. Review: edit earlier steps, acknowledge the payment arrangement and confirm saving. Return to `/register` to view progress or edit an unpaid registration.

The owner-only `dining_registration` RPC validates input, stores only allowed fields, records acknowledgement time/version and ignores caller-supplied activation or verification flags. Unpaid registration does not provision restaurant/staff access. No bank numbers, KYC documents or gateway secrets are collected by this form.

**Release:** apply `20261202041159_restaurant_payment_onboarding.sql` after the existing migrations, then release the updated frontend. Existing saved registrations remain readable; editing adds the new setup details and acknowledgements. Older frontend versions cannot save after this migration because the new fields are required, so deploy them together. To roll back, restore the previous `dining_registration` definition and frontend; existing JSON records remain intact.

**Payment availability:** this release prepares onboarding only. It does not connect a gateway, create a subscription, authorize auto-renewals, perform KYC, collect guest payments or settle funds. The displayed ₹499 is the base monthly plan; multi-branch pricing is left for confirmation. Gateway onboarding/connection, server-owned account mapping, verified webhooks, subscription activation and live acceptance tests remain required before enabling real checkout. Never treat an entered gateway email as a verified merchant account.

**Frontend preview:** `/demo/onboarding` walks through the same four screens without an owner account. “Use sample restaurant” fills fictional details; finishing the preview only updates memory in the current tab. This route never calls registration/auth APIs or enables checkout. The preview is marked on screen and links to `/register` for real signup. Desktop uses a fixed-in-view plan panel beside the form; mobile stacks the plan above the steps. The `/start` portal links to both registration and the preview.
