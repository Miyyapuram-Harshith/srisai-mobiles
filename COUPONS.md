# Coupon setup

The store login and role simulator are unchanged. **Super Admin → Coupons** also requires an independent verified Cloudflare Access identity. The server rejects management requests without it, including requests made directly to the Worker. No sample coupons are installed.

## Enable in a private test deployment first

1. Check the deployment's D1 binding and take a backup. Apply only [0091_coupons.sql](db/migrations/0091_coupons.sql) to that database. It adds tables, triggers and an index without changing the catalog or existing orders. Do not reseed the store. The checked-in binding is named srisai_db_dev.
2. Create a dedicated Cloudflare Access self-hosted application for the store hostname and path `/api/admin/coupons`. Allow only the store owner's verified email with MFA, a short session and no bypass policies. Use RS256 application tokens. See [Cloudflare's verification guide](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/).
3. Set these server-only Worker variables for this environment and redeploy. Keep these settings separate for previews and production. Never put tokens or keys in the frontend.
   - `COUPON_ACCESS_ISSUER` equals the team URL such as `https://your-team.cloudflareaccess.com` without a trailing slash.
   - `COUPON_ACCESS_AUD` is the dedicated application's audience tag.
   - `COUPON_SUPERADMIN_EMAIL` is the single authorized email.
4. Verify the existing CHECKOUT_LIMIT binding. Quotes use a separate rate-limit key from checkout. Configure Turnstile for checkout before taking real orders.
5. Open Coupons. If asked, choose **Verify access**, complete Cloudflare verification and return to **Retry**. Check that a second, unapproved identity cannot list or create codes. Test a limited code with two carts, check the usage count, then pause it and verify checkout rejects it. Use a private browser profile for the owner. The store's simulated logout does not end the independent Cloudflare Access session. Sign out of Access before leaving a shared device.

## Rules

- Codes start immediately, expire within 366 days and cannot be reused. Amounts are whole rupees. Percentages are rounded to the nearest rupee with an optional maximum. At least ₹1 of the subtotal must remain.
- Only one code can apply to an in-stock cart. The minimum uses the current merchandise subtotal including active flash prices, before coupon and shipping. Shipping codes apply only to paid home delivery. Quotes do not hold stock or reserve a redemption.
- A successfully submitted offline order consumes one use, even if cancelled later. The order, inventory and redemption commit together. Payment tests do not consume uses. Pausing and resuming preserve history. Issue a new code to change terms.
- Limits are global. Simulated accounts cannot reliably enforce one use per person. The existing catalog and order-management APIs still need server authorization before real sales. Protect those routes and verify customer identity before enabling valuable promotions. This change does not make the whole store production-ready.
- Run `node tests/coupons.mjs` for isolated verification with temporary signing keys and an in-memory database. Never use production credentials or data for these tests.
