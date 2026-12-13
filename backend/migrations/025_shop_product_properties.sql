-- ============================================================
-- 025 — Product properties for category filters (Slice 24)
-- Run manually in the Supabase SQL Editor.
--
-- Each product gets a free list of properties (e.g. «Чорниця», «Яблуко»,
-- «Липовий»). Inside a category the catalog's «Вид» filter lists the
-- properties of that category's products, with counts.
-- ============================================================

ALTER TABLE public.shop_products
    ADD COLUMN IF NOT EXISTS properties text[] NOT NULL DEFAULT '{}';
