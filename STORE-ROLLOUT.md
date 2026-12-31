# Test environment rollout

Keep this build on test data. Sign-in is still simulated. Staff permissions, private customer records, inventory writes and trustworthy audit attribution require verified identity and server-side authorization before production. Rate limits and Turnstile do not establish identity. Cashfree remains sandbox-only.

## Worker settings

- Build with npm run build. Inspect the Worker with npx wrangler deploy --dry-run. The D1 binding currently points to srisai_db_dev. Never run the initial schema against an existing database.
- The Worker configuration declares per-location limits of 120 general API requests and 10 checkout requests per minute per IP. The signed webhook is exempt. Local Pages development without bindings skips these limits.
- Set TURNSTILE_SITE_KEY and the secret TURNSTILE_SECRET together for the checkout hostname. Both absent disables verification, one missing blocks checkout. Test a successful checkout and rejection of a reused token in staging.
- Worker logs record server failures. Restrict log access and configure alerts in the account. The existing upload binding is disabled. Use a dedicated private STORAGE bucket only for public catalog media once staff access is enforced.
- The audit clear action is disabled. Entries still contain client-reported actions and identities.

## Backups

The workflow runs from main only. Configure the CLOUDFLARE_ACCOUNT_ID repository variable, a least-privilege D1_EXPORT_TOKEN secret and an independent high-entropy STORE_BACKUP_KEY secret of at least 32 characters. Keep a separate secure copy of the key. Set STORE_BACKUPS_ENABLED to true only after checking the database binding. Run the workflow manually and verify the encrypted artifact. Scheduled exports run daily at 20:37 UTC with 14-day artifact retention. Files in R2 are outside the database backup.

For a recovery drill download a trusted artifact into an isolated directory with restricted access. Run gpg --output store.sql --decrypt store.sql.gpg and enter the backup key when prompted. Run python3 scripts/verify-backup.py store.sql. Before any production recovery, import into a separate empty D1 database and compare order and inventory counts. Keep plaintext exports out of Git. Test the offline fixture with python3 tests/recovery.py.

## Preflight

Run `npm run release:check` before considering a live launch. It reports repository configuration and known blockers, exits nonzero while blocked, and does not deploy or change the database. The existing test deployment command is unchanged. The storefront shows the sandbox payment choice only when the server reports the test gateway is configured.
