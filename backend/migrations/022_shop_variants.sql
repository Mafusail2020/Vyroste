-- ============================================================
-- Виросте — Slice 22: product variants (Rozetka-style linked products).
-- Run in Supabase SQL Editor.
--
-- A variant group links several products that differ by one attribute,
-- e.g. «Об'єм»: 0.5 л / 1 л. Each variant stays a normal product (own price,
-- stock, photos), so cart/orders are unchanged. The catalog shows one tile per
-- group; the product page shows the group's variants as buttons.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.shop_variant_groups (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    attribute   text NOT NULL DEFAULT 'Варіант',   -- label shown before the buttons
    created_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.shop_variant_groups ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "shop_variant_groups_public_read" ON public.shop_variant_groups;
CREATE POLICY "shop_variant_groups_public_read" ON public.shop_variant_groups
    FOR SELECT USING (true);

ALTER TABLE public.shop_products
    ADD COLUMN IF NOT EXISTS variant_group uuid REFERENCES public.shop_variant_groups(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS variant_label text NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS shop_products_variant_group_idx ON public.shop_products (variant_group);
