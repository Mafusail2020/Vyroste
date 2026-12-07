-- ============================================================
-- Виросте — Slice 22: «Вітрина» (curated product rows above the shop search).
-- Run in Supabase SQL Editor.
--
-- Sections are ordered, named rows (e.g. «Набори», «Варення та джеми»);
-- each holds hand-picked products in a chosen order. Admin manages both in
-- the «Вітрина» tab. Empty/hidden sections are not shown to buyers.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.shop_showcase_sections (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    title       text NOT NULL,
    sort_order  int  NOT NULL DEFAULT 0,
    is_visible  boolean NOT NULL DEFAULT true,
    created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.shop_showcase_items (
    section_id  uuid NOT NULL REFERENCES public.shop_showcase_sections(id) ON DELETE CASCADE,
    product_id  uuid NOT NULL REFERENCES public.shop_products(id) ON DELETE CASCADE,
    sort_order  int  NOT NULL DEFAULT 0,
    PRIMARY KEY (section_id, product_id)
);
CREATE INDEX IF NOT EXISTS shop_showcase_items_section_idx ON public.shop_showcase_items (section_id, sort_order);

ALTER TABLE public.shop_showcase_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_showcase_items    ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "shop_showcase_sections_public_read" ON public.shop_showcase_sections;
CREATE POLICY "shop_showcase_sections_public_read" ON public.shop_showcase_sections
    FOR SELECT USING (is_visible);
DROP POLICY IF EXISTS "shop_showcase_items_public_read" ON public.shop_showcase_items;
CREATE POLICY "shop_showcase_items_public_read" ON public.shop_showcase_items
    FOR SELECT USING (true);

-- Starting rows (only if the table is empty).
INSERT INTO public.shop_showcase_sections (title, sort_order)
SELECT t.title, t.ord FROM (VALUES
    ('Набори', 10), ('Варення та джеми', 20), ('Соуси', 30), ('Лімітовані', 40),
    ('Спеції', 50), ('Солодощі', 60), ('Пастила', 70)
) AS t(title, ord)
WHERE NOT EXISTS (SELECT 1 FROM public.shop_showcase_sections);
