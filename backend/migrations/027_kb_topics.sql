-- ============================================================
-- Виросте — Slice 26: Knowledge Base topics
-- Run in Supabase SQL Editor BEFORE deploying the code that uses it.
--
-- * Subcategories become real records, so articles can be put in them.
-- * An article can be in several categories and subcategories.
-- * Optional description for Google, separate from the excerpt.
--
-- Only adds things: nothing is deleted, and the previous version of the site
-- keeps working after it. Safe to run more than once.
-- ============================================================

-- ── Subcategories ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.kb_subcategories (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category_id UUID NOT NULL REFERENCES public.kb_categories(id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    sort_order  INTEGER NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS kb_subcategories_category_idx ON public.kb_subcategories(category_id);

-- Public read only. Writes go through the backend's service key, which bypasses
-- RLS — never add INSERT/UPDATE/DELETE policies here (see migration 026).
ALTER TABLE public.kb_subcategories ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
    CREATE POLICY "kb_subcategories_public_read" ON public.kb_subcategories
        FOR SELECT USING (true);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── Articles: several topics + Google description ───────────────────────────
-- `category_id` stays as the main category (always the first of `category_ids`).
ALTER TABLE public.kb_articles
    ADD COLUMN IF NOT EXISTS category_ids    UUID[] NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS subcategory_ids UUID[] NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS seo_description TEXT;

-- ── Carry over what is there now ────────────────────────────────────────────
-- `kb_categories.subcategories` (the old list of names) is kept in step by the
-- backend, so running this again never brings back a deleted subcategory.
INSERT INTO public.kb_subcategories (category_id, name, sort_order)
SELECT c.id, btrim(s.name), min(s.pos)::int
FROM public.kb_categories c
CROSS JOIN LATERAL unnest(c.subcategories) WITH ORDINALITY AS s(name, pos)
WHERE btrim(s.name) <> ''
  AND NOT EXISTS (
      SELECT 1 FROM public.kb_subcategories k
      WHERE k.category_id = c.id AND lower(k.name) = lower(btrim(s.name))
  )
GROUP BY c.id, btrim(s.name);

UPDATE public.kb_articles
SET category_ids = ARRAY[category_id]
WHERE category_id IS NOT NULL AND category_ids = '{}';
