# Prodsnap — Security & Development Best Practices

> **Keep this file updated.** Every time a new table, feature, or security
> pattern is added, record it here so the next developer (or future you) never
> repeats a mistake.

---

## 1. Row-Level Security (RLS) — Never Skip It

### What happened (Nov 2026)
`BlogPost` was created via `scripts/create-blog-table.sql` without enabling
RLS. Supabase flagged it within days: *"Table publicly accessible — anyone
with your project URL can read, edit, and delete all data."*

### Why it matters
Supabase's `anon` key ships **in every visitor's browser** (it's in the JS
bundle as `NEXT_PUBLIC_SUPABASE_ANON_KEY`). With RLS off, anyone can query
your REST API directly:
```
GET  https://<project>.supabase.co/rest/v1/User          → reads all users
DELETE https://<project>.supabase.co/rest/v1/BlogPost    → deletes all posts
```

### How Prodsnap is wired
| Path | Role used | RLS applies? |
|---|---|---|
| Prisma / server-side API routes | `postgres` (table owner) | ❌ No — owners bypass RLS |
| Supabase Auth (login/signup) | `auth` schema | ❌ Not affected |
| Browser → Supabase client | `anon` | ✅ Yes — blocked with no policies |
| Logged-in user → Supabase client | `authenticated` | ✅ Yes — blocked with no policies |

Prodsnap has **no Supabase client queries to data tables** — only Prisma. So
enabling RLS with zero policies is the correct posture: anon/authenticated get
nothing, Prisma continues to work unchanged.

### Rule: Every new table must have RLS enabled on creation

**In any raw SQL script:**
```sql
CREATE TABLE "MyNewTable" ( ... );
ALTER TABLE public."MyNewTable" ENABLE ROW LEVEL SECURITY;  -- ← always add this
```

**After `prisma db push` or a new migration**, run the check query:
```sql
SELECT relname, relrowsecurity
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity;
-- Should return 0 rows. If any rows appear, run fix-rls-all-tables.sql.
```

### Adding a new Prisma model — checklist
1. Add the model to `prisma/schema.prisma`
2. Run `npx prisma db push` (or create a migration)
3. Add the table to `scripts/fix-rls-all-tables.sql` → Step 3 explicit list
4. Update the "TABLES COVERED" count in that file's header
5. Update the table list in this file (Section 1 → Current table inventory)
6. Run `fix-rls-all-tables.sql` in the Supabase SQL Editor to apply

### Current table inventory (25 tables · audited 2026-11-25)
| Group | Tables |
|---|---|
| Core | `User`, `ExpertProfile`, `Service`, `Booking` |
| Practice | `PracticeQuestion`, `PracticeSubmission`, `PracticeFeedback`, `Review` |
| Puzzles | `DailyPuzzle`, `PuzzleAttempt`, `UserStreak`, `CategoryAttempt` |
| Payments | `Subscription`, `SubscriptionRequest` |
| Mentorship | `MentorshipBooking`, `MentorshipFeedback` |
| Logs/Admin | `UserActivity`, `ApiUsageLog`, `EmailLog`, `ContactSubmission` |
| Content | `Article`, `NewsletterSubscriber`, `ViralPost`, `Job`, `BlogPost` |

---

## 2. Environment Variables — What Goes Where

### Rules
| Variable prefix | Visible to | Use for |
|---|---|---|
| `NEXT_PUBLIC_*` | Everyone (browser bundle) | Supabase URL, anon key — safe because RLS enforces access |
| No prefix | Server only | `DATABASE_URL`, `DIRECT_URL`, API secrets, Razorpay keys |

### Never put these in `NEXT_PUBLIC_*`
- `DATABASE_URL` / `DIRECT_URL` — these bypass RLS entirely
- Razorpay secret key
- Email API keys (Resend, SendGrid, etc.)
- Any admin or service-role Supabase key

### Supabase keys explained
| Key | Location | Power |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Browser | Minimal — blocked by RLS |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only | Bypasses RLS — treat like a DB password |
| `DATABASE_URL` (Prisma) | Server only | Direct Postgres — table owner, bypasses RLS |

---

## 3. Supabase SQL Editor — Safe Workflow

When you need to run raw SQL on production:

1. **Always read before write** — run a `SELECT` first to verify what will be affected
2. **Test on a `SELECT` equivalent** — e.g., check RLS state before enabling it
3. **Keep scripts in `scripts/`** — never run one-off SQL that isn't saved to the repo
4. **Scripts must be idempotent** — use `IF NOT EXISTS`, `ON CONFLICT DO NOTHING`,
   and `ENABLE ROW LEVEL SECURITY` (safe to re-run)
5. **Paste the full file** — never copy partial scripts; the step numbers matter

---

## 4. Supabase Security Advisor — Check Regularly

URL: `https://supabase.com/dashboard/project/kammcwfteexyaxfvqfit/advisors/security`

The advisor runs automated checks. Known categories:
| Check | Fix |
|---|---|
| `rls_disabled_in_public` | Run `scripts/fix-rls-all-tables.sql` |
| Leaked service role key | Rotate key in Supabase dashboard, update `.env` |
| Auth: email confirmations disabled | Enable in Auth → Email settings |
| Auth: weak password policy | Increase minimum length in Auth → Policies |

**Cadence:** Check the advisor after every new table, auth change, or deploy.

---

## 5. Prisma + Supabase — Architecture Rules

### How they interact
```
Browser  →  Next.js API Route  →  Prisma  →  Supabase Postgres
                                               (postgres role, bypasses RLS)

Browser  →  Supabase client  →  Supabase REST API
                                  (anon role, blocked by RLS ✓)
```

### Rules
- **Never query data tables from the browser Supabase client.** Use it only
  for auth (`signIn`, `signOut`, `getSession`).
- **All data reads/writes go through Prisma** via API routes or Server
  Components.
- If you ever need a Supabase client query to a data table (e.g., real-time
  subscriptions), you must write an explicit RLS policy for that table first.

### `src/lib/supabase/client.ts` and `server.ts`
These files exist for auth only. They use `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
If you add a data query here, **stop** — route it through Prisma instead.

---

## 6. Adding a New Feature — Security Checklist

Run through this before every PR that touches the database or auth:

### Database
- [ ] New Prisma model → add `ALTER TABLE public."ModelName" ENABLE ROW LEVEL SECURITY` to `fix-rls-all-tables.sql` (Step 3 explicit list + header count) and update the table inventory in this file
- [ ] Run `fix-rls-all-tables.sql` in Supabase SQL Editor after every new table

### API Route authoring rules
- [ ] **Every route that reads or writes user data calls `getUser()` first** — no exceptions
- [ ] **Payment routes** — always require an authenticated session (`getUser()` → 401 if null)
- [ ] **Admin routes** — call `isAdmin(user)` or `isOwner(user)` before any DB operation
- [ ] **Redirect params** — validate with: `safePath.startsWith('/') && !safePath.startsWith('//')` before using
- [ ] **Error responses** — never return `error.message` from DB/external APIs to the client; use a generic string
- [ ] **Resource scoping** — when looking up a booking/submission/request by ID, always add `userId: currentUser.id` or `email: currentUser.email` to the `where` clause so users can only see their own data
- [ ] No `console.log` with PII (email, name, phone, user ID) — use `console.error` for real errors only
- [ ] No secrets in `NEXT_PUBLIC_*` env vars

### Environment variables
- [ ] New secrets → add to `.env.local` (with a value), to Vercel project settings, and document in this file's env var table below
- [ ] No hardcoded fallback literals for secrets in source code — throw at startup if missing
- [ ] No dedicated salt reused across concerns — each hashing/signing use case gets its own env var

### Supabase & data access
- [ ] No data queries from `src/lib/supabase/client.ts` or `server.ts` — auth only
- [ ] All data reads/writes go through Prisma API routes or Server Components
- [ ] Supabase Security Advisor checked after every deploy: [link](https://supabase.com/dashboard/project/kammcwfteexyaxfvqfit/advisors/security)

### File uploads
- [ ] MIME type verified from magic bytes (not `Content-Type` header)
- [ ] SVG blocked (can carry `<script>`)
- [ ] File size limit enforced server-side
- [ ] Upload endpoint protected by `isOwner()` or `isAdmin()`

---

## 6b. Required Environment Variables

| Variable | Purpose | Server/Public | Required? |
|---|---|---|---|
| `DATABASE_URL` | Prisma connection (bypasses RLS) | Server only | ✅ Yes |
| `DIRECT_URL` | Prisma direct connection | Server only | ✅ Yes |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL | Public (safe) | ✅ Yes |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key (blocked by RLS) | Public (safe) | ✅ Yes |
| `SUPABASE_SERVICE_ROLE_KEY` | Bypasses RLS — blog image upload only | Server only | ✅ Yes |
| `ADMIN_EMAIL` | Admin identity check — **throws at startup if missing** | Server only | ✅ Yes |
| `GEMINI_API_KEY` | AI evaluation | Server only | ✅ Yes |
| `RESEND_API_KEY` | Email sending | Server only | ✅ Yes |
| `CASHFREE_APP_ID` | Payment gateway | Server only | ✅ Yes |
| `CASHFREE_SECRET_KEY` | Payment gateway secret | Server only | ✅ Yes |
| `CASHFREE_ENV` | `production` or `sandbox` | Server only | ✅ Yes |
| `CRON_SECRET` | Cron route bearer token — fails closed if missing | Server only | ✅ Yes |
| `GUEST_QUOTA_SALT` | Stable salt for IP fingerprinting | Server only | ✅ Yes |
| `HEALTH_CHECK_TOKEN` | Gates detailed health response | Server only | ✅ Yes |
| `NEXT_PUBLIC_APP_URL` | Base URL for Cashfree return_url | Public | ✅ Yes |
| `NEXT_PUBLIC_CALENDLY_URL` | Calendly embed link | Public | Optional |
| `GROQ_API_KEY` | Alternative AI provider | Server only | Optional |

---

## 7. Full Security Audit Checklist (run before every major release)

| Category | Check |
|---|---|
| **Database** | All tables in `prisma/schema.prisma` have `ENABLE ROW LEVEL SECURITY` in `fix-rls-all-tables.sql` |
| **Auth** | All `/api/admin/*` routes call `isAdmin()` before any DB operation |
| **Auth** | All routes that return user data are scoped to `userId === currentUser.id` |
| **Payment** | Payment verification routes require a valid session |
| **Redirect** | `redirectedFrom` / redirect params validated as relative paths only (no `//` or `http`) |
| **Logging** | No PII (email, name, phone) in `console.log` — only `console.error` for errors |
| **Env vars** | No secrets hardcoded as fallbacks — throw if missing |
| **Headers** | Security headers present in `next.config.ts`: HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy |
| **File upload** | MIME type verified from magic bytes, not browser-supplied type; SVG blocked |
| **Cron** | Bearer token required; fails closed if secret unset |
| **Health** | Health endpoint does not leak env, DB errors, or internal details publicly |
| **CSP** | Content-Security-Policy is a full policy (not just `frame-ancestors`) |

### Known deferred items
- Full `Content-Security-Policy` (nonce-based) — blocked on validating Cashfree SDK + Calendly compatibility
- `x-forwarded-for` spoofing on guest quota — accepted risk (cost guard only, not security boundary)

---

## 8. Incident Log

| Date | Issue | Fix | Verified |
|---|---|---|---|
| 2026-11-22 | `BlogPost` table created without RLS → Supabase security alert `rls_disabled_in_public` | Ran `scripts/fix-rls-all-tables.sql` in Supabase SQL Editor | 2026-11-25 — all 25 tables confirmed `rls_enabled = true` ✅ |
| 2026-11-25 | Full security audit: 1 critical (payment verify no auth), 2 high (health endpoint info leak, PII in login logs), 3 medium (open redirect, hardcoded admin email, guest quota salt), + exposed Cashfree prod key in .env.local comment | All code fixes applied & typechecked (`tsc --noEmit` passes); `.env.local` cleaned up & populated with `ADMIN_EMAIL`, `GUEST_QUOTA_SALT`, `HEALTH_CHECK_TOKEN`. Remaining manual steps: rotate Cashfree prod key in dashboard and set `ADMIN_EMAIL`, `GUEST_QUOTA_SALT`, `HEALTH_CHECK_TOKEN` in Vercel env vars. | Code & `.env.local` verified ✅ — Vercel env vars & Cashfree key rotation pending |

---

*Last updated: 2026-11-25*
