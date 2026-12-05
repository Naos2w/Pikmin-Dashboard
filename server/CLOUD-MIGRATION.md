# Cloud migration

- Dedicated Neon database, initialized with the existing version-1 snapshot and operation documents.
- Use `server/neon-schema.sql` for new databases. Store the raw JSON as text because the current baseKey depends on property ordering.
- All cloud mutations replay the existing validated ledger under a row lock, retain request-id idempotency and reject stale revisions.
- The cloud API is fail-closed until a managed Neon Auth issuer/JWKS/audience and the single authorized user's subject are configured. Never use a public or anonymous data endpoint.
- The private local Tailscale service is not switched to Neon yet. Do not concurrently write to two independent databases after cutover.
- Cloud builds must use `npm run build:cloud`, which disables Vite's public directory. Do not deploy the local dist directory; it contains private snapshots.
- Before activating Vercel: exercise the owner's managed-auth login/token flow, configure the restricted database role and server-only environment variables, verify authenticated and anonymous endpoints, and reconcile any new local records against Neon. Keep a verified independent backup.
- The public repository must not contain personal snapshots, operation logs, private hostnames or real credentials.

## Audit uploader

`PIKMIN_AUDIT_DATABASE_URL` must be supplied privately to the auditing machine (a database role limited to reading state and updating snapshot columns). At the start of an audit, use `npm run audit:upload -- --state` to get the cloud base key and revision. Save the newly verified complete audit in a private JSON file containing `{ baseKey, revision, snapshot }`. Run `npm run audit:upload -- <private-file>` for a dry run; add `--apply` only after verifying the result. The upload appends a new snapshot transactionally and retains the entire operation ledger. Old or concurrent audit revisions are rejected. Do not run two independent writable stores after cutover.

## Cloud action origin and errors

Set `PIKMIN_APP_ORIGIN` to the exact HTTPS website origin, for example `https://your-project.vercel.app` (no path or query). The API also recognizes Vercel-provided deployment and branch hostnames and, on production, `VERCEL_PROJECT_PRODUCTION_URL`. All writes still require a verified owner JWT, trusted origin and `X-Pikmin-Action: 1`. The source allowlist never trusts request Host or forwarded headers. `ACTION_ORIGIN` and `ACTION_HEADER` are write errors, not logout events.
