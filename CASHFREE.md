# Cashfree sandbox

Use a private development environment. Apply db/migrations/0090_cashfree_sandbox.sql to an initialized local D1 database. Set CASHFREE_TEST_ENABLED=true, CASHFREE_APP_ID and CASHFREE_SECRET_KEY in ignored .dev.vars using sandbox credentials only. Keep CASHFREE_MODE=sandbox. Run npm run build and npm run pages:dev. Select Cashfree (test only) in checkout. Register /api/payments/webhook on a reachable HTTPS development host for payment success events. Use only test data.

Run node tests/cashfree.mjs for local SQLite checks with mocked gateway responses. Confirm a sandbox payment and cancellation separately with the provider. Sandbox payments are isolated from orders and do not reserve stock. Only standard in-stock pricing and SAI10/NEW5 are supported. Offline orders remain pending.

Before live use, implement authenticated order ownership, server-controlled catalogue and admin writes, rate limits, payment reconciliation and atomic stock reservation. Do not deploy this test flow as a live payment processor.
