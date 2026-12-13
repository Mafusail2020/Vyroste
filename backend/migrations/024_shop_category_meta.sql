-- ============================================================
-- 024 — Shop category banners + descriptions (Slice 24)
-- Run manually in the Supabase SQL Editor.
--
-- The catalog page now opens with a banner photo + the category name, and a
-- short text above the grid (as on francis-miot.com):
--   * shop_categories.banner_image / description — per category.
--   * shop_settings (singleton id=1) — the same for the «Усі товари» start view.
-- Banner photos are uploaded to the public `shop-images` bucket (path banners/).
-- ============================================================

ALTER TABLE public.shop_categories
    ADD COLUMN IF NOT EXISTS banner_image text,
    ADD COLUMN IF NOT EXISTS description  text NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS public.shop_settings (
    id           int  PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    banner_image text,
    title        text NOT NULL DEFAULT 'Магазин',
    description  text NOT NULL DEFAULT '',
    updated_at   timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.shop_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- Public read (anon key), writes only through the backend service key.
ALTER TABLE public.shop_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "shop_settings public read" ON public.shop_settings;
CREATE POLICY "shop_settings public read" ON public.shop_settings FOR SELECT USING (true);
