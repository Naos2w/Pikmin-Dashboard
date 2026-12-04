# Cloud migration

- Dedicated Neon database, initialized with the existing version-1 snapshot and operation documents.
- Use `server/neon-schema.sql` for new databases. Store the raw JSON as text because the current baseKey depends on property ordering.
- All cloud mutations replay the existing validated ledger under a row lock, retain request-id idempotency and reject stale revisions.
- The cloud API is fail-closed until a managed Neon Auth issuer/JWKS/audience and the single authorized user's subject are configured. Never use a public or anonymous data endpoint.
- The private local Tailscale service is not switched to Neon yet. Do not concurrently write to two independent databases after cutover.
- Cloud builds must use `npm run build:cloud`, which disables Vite's public directory. Do not deploy the local dist directory; it contains private snapshots.
- Before activating Vercel: implement and exercise the managed-auth login/token flow, create a restricted database role, configure server-only environment variables, verify authenticated and anonymous endpoints, and reconcile any new local records against Neon. Keep a verified independent backup.
- The public repository must not contain personal snapshots, operation logs, private hostnames or real credentials.
