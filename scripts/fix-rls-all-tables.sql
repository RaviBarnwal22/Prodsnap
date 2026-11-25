-- =============================================================================
-- FIX: Enable Row-Level Security on ALL public tables
-- Prodsnap · Supabase project: kammcwfteexyaxfvqfit
-- Last audited: 2026-11-25 · 25 Prisma models, all covered
-- =============================================================================
--
-- WHY THIS IS NEEDED
-- ------------------
-- Supabase ships the anon key in every visitor's browser. With RLS off, anyone
-- who holds that key can read, insert, update, and delete rows via the Supabase
-- REST API – bypassing the app completely.
--
-- WHY THIS IS SAFE FOR PRODSNAP
-- ------------------------------
-- All data access goes through Prisma, which connects as the DATABASE_URL owner
-- (postgres role). That role is exempt from RLS by default, so the app continues
-- to work exactly as before. No policies are added; the anon / authenticated
-- roles simply lose ALL direct table access through the REST API.
--
-- TABLES COVERED (25 total, matches prisma/schema.prisma as of 2026-11-25)
-- -------------------------------------------------------------------------
-- Core:         User, ExpertProfile, Service, Booking
-- Practice:     PracticeQuestion, PracticeSubmission, PracticeFeedback, Review
-- Puzzles:      DailyPuzzle, PuzzleAttempt, UserStreak, CategoryAttempt
-- Payments:     Subscription, SubscriptionRequest
-- Mentorship:   MentorshipBooking, MentorshipFeedback
-- Logs/Admin:   UserActivity, ApiUsageLog, EmailLog, ContactSubmission
-- Content:      Article, NewsletterSubscriber, ViralPost, Job, BlogPost
--
-- HOW TO RUN
-- ----------
-- 1. Open https://supabase.com/dashboard/project/kammcwfteexyaxfvqfit/editor
-- 2. Paste this entire file and click "Run".
-- 3. Confirm the final SELECT shows rls_enabled = true for every row.
-- 4. When adding a new Prisma model, add it to Step 3 below AND to learn.md.
--
-- =============================================================================

-- Step 1 — Current state (before)
SELECT
    c.relname   AS table_name,
    c.relrowsecurity AS rls_enabled
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r'
ORDER BY 1;

-- Step 2 — Enable RLS on every table that is missing it
DO $$
DECLARE t record;
BEGIN
    FOR t IN
        SELECT c.relname
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relkind = 'r'
          AND NOT c.relrowsecurity
    LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.relname);
        RAISE NOTICE 'RLS enabled on: %', t.relname;
    END LOOP;
END $$;

-- Step 3 — Explicit per-table statements as a belt-and-suspenders guarantee
--          (safe to re-run; ENABLE is idempotent)
ALTER TABLE public."User"                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."ExpertProfile"         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."PracticeQuestion"      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."PracticeSubmission"    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Review"                ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Service"               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Booking"               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."UserActivity"          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."ContactSubmission"     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."DailyPuzzle"           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."PuzzleAttempt"         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."UserStreak"            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Subscription"          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."CategoryAttempt"       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."SubscriptionRequest"   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."MentorshipBooking"     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."MentorshipFeedback"    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."PracticeFeedback"      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."ApiUsageLog"           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."EmailLog"              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Article"               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."NewsletterSubscriber"  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."ViralPost"             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Job"                   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."BlogPost"              ENABLE ROW LEVEL SECURITY;

-- Step 4 — Confirm: every row must show rls_enabled = true
SELECT
    c.relname   AS table_name,
    c.relrowsecurity AS rls_enabled
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r'
ORDER BY 1;
