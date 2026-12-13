-- ============================================================
-- 024 — Shop category texts (Slice 24)
-- Run manually in the Supabase SQL Editor.
--
-- The catalog page shows the page title and a short text above the grid
-- (as on francis-miot.com):
--   * shop_categories.description — per category.
--   * shop_settings (singleton id=1) — title + text of the «Усі товари» start view.
-- ============================================================

ALTER TABLE public.shop_categories
    ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS public.shop_settings (
    id          int  PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    title       text NOT NULL DEFAULT 'Магазин',
    description text NOT NULL DEFAULT '',
    updated_at  timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.shop_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- Public read (anon key), writes only through the backend service key.
ALTER TABLE public.shop_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "shop_settings public read" ON public.shop_settings;
CREATE POLICY "shop_settings public read" ON public.shop_settings FOR SELECT USING (true);
