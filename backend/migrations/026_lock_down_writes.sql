-- ============================================================
-- Виросте — security: no direct writes with the public (anon) key
-- Run in Supabase SQL Editor. Safe to run more than once.
--
-- The anon key ships inside the site's JavaScript, so anyone can call the
-- Supabase REST API with it. These policies let such calls:
--   * user_profiles   — set is_admin / is_premium on one's own row
--   * blog_posts      — create, edit and delete any post, even without an account
--   * nurseries       — publish or edit an entry past moderation
--   * nursery_reviews — approve one's own review
--   * gdd_alerts_sent — insert rows for any user
-- The app never uses them: the site talks only to the FastAPI backend, whose
-- service key bypasses RLS. Read policies stay as they are.
-- ============================================================

DROP POLICY IF EXISTS "profiles_insert_own"   ON public.user_profiles;
DROP POLICY IF EXISTS "profiles_update_own"   ON public.user_profiles;

DROP POLICY IF EXISTS "service_write"         ON public.blog_posts;

DROP POLICY IF EXISTS "nurseries_insert_auth" ON public.nurseries;
DROP POLICY IF EXISTS "nurseries_update_own"  ON public.nurseries;

DROP POLICY IF EXISTS "reviews_insert_own"    ON public.nursery_reviews;
DROP POLICY IF EXISTS "reviews_update_own"    ON public.nursery_reviews;

DROP POLICY IF EXISTS "service_insert_alerts" ON public.gdd_alerts_sent;

-- Check 1: every remaining policy on these tables must be SELECT.
SELECT tablename, policyname, cmd
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('user_profiles', 'blog_posts', 'nurseries', 'nursery_reviews', 'gdd_alerts_sent')
ORDER BY tablename, policyname;

-- Check 2 (run separately): who is an admin right now? Every email must be familiar.
-- SELECT u.email, p.id, p.created_at
-- FROM public.user_profiles p JOIN auth.users u ON u.id = p.id
-- WHERE p.is_admin;
