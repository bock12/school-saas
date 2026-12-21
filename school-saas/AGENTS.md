<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Setup and Deployment

## Initial Setup (Required)

Before first run, configure environment variables in `.env.local`:

1. **Get Supabase credentials** from your Supabase dashboard:
   - `NEXT_PUBLIC_SUPABASE_URL` - Project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` - Publishable key
   - `SUPABASE_SERVICE_ROLE_KEY` - Secret key (server-only!)
   - `DATABASE_URL` - Direct PostgreSQL connection string

2. **Set initial admin password**:
   ```bash
   SUPERADMIN_PASSWORD=your_secure_password_here
   ```

3. **Run setup scripts**:
   ```bash
   # Create super admin account
   npm run setup:admin

   # Run database migrations (if needed)
   npm run migrate

   # Seed a demo tenant (optional)
   npm run setup:tenant
   npm run setup:admin:tenant
   ```

## Environment Variables

See `.env.example` for the full list of supported environment variables.

Key variables:
- `SUPERADMIN_PASSWORD` - Required for initial super admin account creation
- `ADMIN_EMAIL` - Optional, defaults to `superadmin@schoolsaas.com`
- `TENANT_SLUG` - For tenant seeding, defaults to `school-a`

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
