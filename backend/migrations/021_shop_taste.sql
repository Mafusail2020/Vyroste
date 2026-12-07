-- ============================================================
-- Виросте — Slice 22: optional taste profile for shop products.
-- Run in Supabase SQL Editor.
--
-- taste: JSON object, each key optional, values 1..5 (validated by the API):
--   {"sweet": 4, "salty": 1, "sour": 2, "spicy": 0..5, "bitter": ...}
-- Empty object = no «Смак» section on the product page.
-- ============================================================

ALTER TABLE public.shop_products
    ADD COLUMN IF NOT EXISTS taste jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.shop_products DROP CONSTRAINT IF EXISTS shop_products_taste_object;
ALTER TABLE public.shop_products
    ADD CONSTRAINT shop_products_taste_object CHECK (jsonb_typeof(taste) = 'object');
