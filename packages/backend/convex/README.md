# Embota backend

Clerk identifies the person who signs in. The studio creates a personal workspace through `@clipin/convex-teams` on first sign-in. The studio calls a workspace a library. Each library has an address, `/app/library/<slug>`, with `/new` and `/settings` below it. Renaming a library keeps its address. Books keep `/app/books/<bookId>` in every library.

Functions take a workspace ID or a book ID and check the live membership of that workspace. `requireBook` finds the workspace from the book, so a book link works for every member. `workspaces.select` stores the library used last. It decides what `/app` opens and never grants access.

The workspace owns books, characters, pages, versions, exports and usage. Each workflow records who started it. R2 keys use `workspaces/<workspaceId>/books/<bookId>/`. Signed read links expire within one hour. The browser refreshes links before expiry.

## Identity and invitations

Configure these claims in the Clerk `convex` template for each environment.

```json
{
  "aud": "convex",
  "email": "{{user.primary_email_address}}",
  "email_verified": "{{user.email_verified}}",
  "name": "{{user.full_name}}"
}
```

Only a verified primary email can send or accept invitations. Owners and admins can copy an invitation link or open an email draft. The link opens `/app/invitations`. Its token travels in the URL fragment. The page removes the fragment and keeps the token in tab storage during sign-in. Acceptance checks the recipient and the sender’s current permissions. Replacing a link invalidates the previous one.

Automatic delivery is optional. Configure the following variables in Convex to use Plunk.

| Variable           | Value                                                                               |
| ------------------ | ----------------------------------------------------------------------------------- |
| `APP_ORIGIN`       | Public site origin without `/app`. Use HTTPS or localhost. Checkout returns here.   |
| `PLUNK_API_KEY`    | Secret key for this environment                                                     |
| `PLUNK_FROM_EMAIL` | Sender on a verified domain                                                         |
| `PLUNK_TEST_MODE`  | Set to `false` only when real emails should go out. Otherwise share links manually. |

## Shared workspace permissions

| Role   | Permissions                                                                                                          |
| ------ | -------------------------------------------------------------------------------------------------------------------- |
| Member | View, create, edit, buy plans for and export shared books, access reference photos, delete their own books and leave |
| Admin  | Member permissions plus renaming, managing regular members and their invitations, and deleting any shared book       |
| Owner  | All admin permissions plus canceling any checkout, managing admins, transferring ownership and closing the workspace |

Shared libraries are free. An account can own three of them and join any number. A library has room for twelve people. The owner and open invitations count. `libraryLimits` in `catalog.ts` sets both limits. A library over a limit keeps its people and books. Only new libraries, transfers and invitations stop.

Any member can pay for a book in a shared library. Only the buyer can return to an open checkout. The buyer or the library owner can cancel it.

The author can move a finished book from the personal library to a shared one and back. Everyone in the shared library can then read it, download its latest PDF and see its characters and reference photos. At first, only the author can edit it. The author can add chosen members or everyone as editors. Editors change text and pictures and create PDFs. Only the author can delete the book, return it or choose editors. If the author leaves the library, its owner takes over. A book that starts in a shared library stays there, because every member works on it.

A move copies the stored files to the new library, then switches the book in one transaction. If the copy fails, the book stays where it was. A scheduled job deletes the old files after 75 minutes, when no signed link can still use them.

Transfer ownership before leaving a workspace. The former owner becomes an admin. If Clerk deletes an owner’s account directly, Embota transfers each shared workspace to its longest-standing active admin or, if needed, its longest-standing active member. It closes workspaces with no remaining members. The signed webhook also closes the personal team and schedules removal of its books and files. Embota keeps the deleted Clerk subject to prevent stale sessions from creating another workspace.

## Artwork copies

The studio and digital PDFs use smaller copies of each picture. Print PDFs re-encode the original at full resolution, and image models use the original. After you upgrade an installation with existing books, run `bunx convex run render:addMissingCopies` once from `packages/backend`. The studio and digital PDFs fall back to the original when a copy is missing.

## Book plans and redraws

The catalog in `catalog.ts` controls checkout, page limits, included redraws and print-shop PDFs. A verified account can try one free sample with up to two illustrated pages and one correction. Plus includes up to ten pages and two redraws. Pro includes up to twenty pages, three redraws and a print-shop PDF. Every plan starts at eight pages. The cover is separate from the page count. Every PDF can be printed at home. Mini includes eight pages and one redraw. Another language is provisioned but unavailable. Retired purchases keep their original rights.

The library offers packs of 5, 15 and 40 redraws. A pack order has no book. Its workspace ID identifies the buyer’s personal account even when a shared library is selected. Signed payment events settle the order and grant the pack once. A redraw uses the book allowance first, then the editor’s pack balance. Pack redraws never expire. The server reserves a redraw before work starts and completes it when it saves the image. A retry keeps the reservation. A terminal failure or book deletion releases it.

Deleting the buyer’s account closes pending pack checkouts and removes access to the balance. No other member inherits it. The balance component retains its transaction history under the former personal account ID. Payments received after account deletion require a refund.

## Mini and delivery email

Guests can answer the five questions at `/app/mini`. The tab keeps their answers in session storage during sign-in. At checkout the app saves a Mini draft in the buyer’s personal library. Mini has no free preview. The server requires the Mini page count and prevents changing plans. The same workflow approves the character sheet and storyboard automatically. After delivery, customers can edit text and redraw pictures. The internal picture checks still run.

When the first digital PDF succeeds, the workflow queues one email for the buyer of a Mini, Plus or Pro book. It uses the checkout language, the verified account email and an authenticated book link. The order tracks delivery in `readyEmail`. Repeated workflows, redraws and later exports do not queue another email. Plunk retries use the same idempotency key for each book. Check orders marked `failed` after the retries. With `PLUNK_TEST_MODE=true`, the order records `test` and the app makes no email request.

## Checkout and deletion

Run `bun run stripe:sandbox` in the backend workspace for development. The sandbox accepts test keys only. A deployment without a supported Stripe configuration cannot open a checkout.

For production, set `APP_ORIGIN`, `STRIPE_ACCOUNT_ID` and a restricted live `STRIPE_SECRET_KEY` in Convex production. The runtime key needs to read the account, prices and products, and to read and write Checkout Sessions. Use a separate restricted provisioning key with account read access and write access to products, prices and webhook endpoints. Supply it as `STRIPE_PROVISIONING_KEY` only to `bun run stripe:production`. The command checks the account, checks that live payments are off, configures the seven one-time, tax-inclusive EUR prices, registers the Checkout events at `/stripe/webhook` and stores the signing secret in Convex. It leaves payments off on a new installation.

Verify model access, private storage, the prices, and webhook delivery before setting `STRIPE_LIVE_ENABLED=true` in Convex production. Clear that flag to stop new checkouts. Signed Stripe events can still settle existing orders. When generation credentials are missing, users can save drafts without using a free preview.

Checkout enables Stripe promotion codes (`allow_promotion_codes: true`). Manage coupons and promotion codes in the Stripe Dashboard. To accept 100%-off codes, enable zero-cost orders in Stripe Dashboard under Settings → Checkout and Payment Links. Embota checks `amount_subtotal` against the catalog price, accepts `payment_status: "no_payment_required"` only when `amount_total === 0`, and stores the charged amount in `orders.paidCents`.

Finish or cancel an open checkout before you delete its book or close its workspace. If Clerk deletes an account during checkout, Embota expires the Stripe session. If the payment completes first, the order gets the status `refund_due` and the log shows `Refund needed`. Refund these orders in Stripe.

A job checks for unfinished book deletions every ten minutes and restarts them.

## Upgrading

This schema requires workspace IDs. Before upgrading an installation with user-owned books, finish active workflows, migrate existing records and copy their R2 objects to the workspace paths. Empty installations need no data migration.

The workflow supports cast approval, optional storyboard review and draft review. Mini skips these pauses. The workpool permits ten concurrent steps. Every saved model result has a workflow operation ID so that replay can reuse the result. A provider can still charge for a call that fails before its result is saved.

## Picture line

Google has no fixed quota for the image models. It refuses requests with status 429 when its shared capacity is full. All books therefore wait in one line per image model, in the order in which their pictures were requested. See `pictures.ts`.

- The line draws two pictures at a time.
- A refusal pauses the whole line for 10 seconds. Each further refusal doubles the pause, up to one minute. During this time the line tries one picture at a time. The next finished picture ends the pause.
- A refusal does not count as a failure. A picture fails only when the service refuses every request for an hour, or after four other errors.
- The log shows one `Image service busy` line per pause.

The studio tells the author that the book is in line. Workflows that started before this line existed keep their original steps.

## Caption places

Captions are printed over the finished art, at the top of each panel. The artwork check also looks at the exact area that each caption covers. If it hides a face there, the caption moves to the bottom of the panel. `lowCaptions` on the page version stores these panels. If both places hide a character's eyes, the page is flagged for repair. A text edit does not repeat this check. See `captions.ts`.

## Vertex authentication

For local use, select a Vertex project and configure Application Default Credentials. For hosted use, set up a dedicated workload identity pool and OIDC provider. Use the deployment's HTTPS site URL as issuer. Map the subject and require an exact subject match. Set the allowed audience to the full provider resource starting with `//iam.googleapis.com/`.

Grant only that subject the Workload Identity User role on a dedicated service account. Grant the service account only `aiplatform.endpoints.predict` in the billing project. Enable the Vertex AI, Security Token Service and IAM Credentials APIs.

Generate an RSA signing key pair with a key ID of `studio`. Upload only the public JSON Web Key Set to the provider. Store the private JSON Web Key as the `key` field of `VERTEX_FEDERATION` in the matching Convex deployment. Include the provider `issuer`, `audience`, expected `subject` and service account `email` in the same JSON object. The server signs short-lived identity assertions and exchanges them for access tokens. Rotate the key pair when changing deployments. Keep production credentials and providers separate.

## Operations

Use the [root setup guide](../../../README.md) for environment variables. Use `bun run test` from the backend workspace to exercise authorization and workflow behavior locally. The tests use the real teams, workflow and rate limiter components with in-memory substitutes for cloud storage and model responses.
