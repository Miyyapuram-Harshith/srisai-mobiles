# Cashfree sandbox

Use a private development environment. Apply db/migrations/0090_cashfree_sandbox.sql to an initialized local D1 database. Set CASHFREE_TEST_ENABLED=true, CASHFREE_APP_ID and CASHFREE_SECRET_KEY in ignored .dev.vars using sandbox credentials only. Keep CASHFREE_MODE=sandbox. Run npm run build and npm run pages:dev. Select Cashfree (test only) in checkout. Register /api/payments/webhook on a reachable HTTPS development host for payment success events. Use only test data.

Run node tests/cashfree.mjs for local SQLite checks with mocked gateway responses. Confirm a sandbox payment and cancellation separately with the provider. Sandbox payments are isolated from orders and do not reserve stock. In-stock coupon discounts are verified on the server. Sandbox payments never consume a redemption. See [coupon setup](COUPONS.md). Offline orders remain pending.

Before live use, implement authenticated order ownership, server-controlled catalogue and admin writes, rate limits, payment reconciliation and atomic stock reservation. Do not deploy this test flow as a live payment processor.
