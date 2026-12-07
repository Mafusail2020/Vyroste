-- ============================================================
-- Виросте — Slice 22: Магазин (single-seller shop — we are the only seller).
-- Run in Supabase SQL Editor.
--
-- Products are managed by admins only (backend service key). Orders are
-- created by the backend at checkout (guests allowed → user_id nullable)
-- and become payment_status='paid' via the WayForPay webhook
-- (orderReference prefix `shop_`).
--
-- Order lifecycle (status): pending → shipping → done   (or cancelled)
--   `pending` on an unpaid order = abandoned checkout; admin UI hides
--   unpaid orders by default.
--
-- Storage: create a PUBLIC bucket `shop-images` (product photos,
-- path `products/<uuid>.<ext>`).
-- ============================================================

CREATE TABLE IF NOT EXISTS public.shop_categories (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug        text UNIQUE NOT NULL,
    name        text NOT NULL,
    emoji       text NOT NULL DEFAULT '🧺',
    sort_order  int  NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.shop_products (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    category_id   uuid REFERENCES public.shop_categories(id) ON DELETE SET NULL,
    title         text NOT NULL,
    description   text NOT NULL DEFAULT '',
    price         numeric(10,2) NOT NULL CHECK (price >= 0),
    unit          text NOT NULL DEFAULT 'шт'
                  CHECK (unit IN ('шт','кг','л','банка 0.5 л','банка 1 л','упаковка')),
    photos        text[] NOT NULL DEFAULT '{}',
    tags          text[] NOT NULL DEFAULT '{}',
    in_stock      boolean NOT NULL DEFAULT true,
    is_published  boolean NOT NULL DEFAULT false,
    views         int NOT NULL DEFAULT 0,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS shop_products_category_idx ON public.shop_products (category_id);
CREATE INDEX IF NOT EXISTS shop_products_tags_idx     ON public.shop_products USING gin (tags);

CREATE TABLE IF NOT EXISTS public.shop_orders (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    number           bigint GENERATED ALWAYS AS IDENTITY (START WITH 1001) UNIQUE,
    user_id          uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    buyer_name       text NOT NULL,
    buyer_phone      text NOT NULL,
    buyer_email      text NOT NULL,
    delivery_method  text NOT NULL CHECK (delivery_method IN ('nova_poshta','ukrposhta')),
    city             text NOT NULL,
    branch           text NOT NULL DEFAULT '',   -- № відділення НП / поштовий індекс
    address          text NOT NULL,              -- вулиця, будинок, квартира
    comment          text NOT NULL DEFAULT '',
    total            numeric(10,2) NOT NULL CHECK (total >= 0),
    payment_status   text NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid','paid')),
    status           text NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending','shipping','done','cancelled')),
    ttn              text NOT NULL DEFAULT '',   -- tracking number (ТТН)
    admin_note       text NOT NULL DEFAULT '',
    paid_at          timestamptz,
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS shop_orders_user_idx   ON public.shop_orders (user_id);
CREATE INDEX IF NOT EXISTS shop_orders_status_idx ON public.shop_orders (status, payment_status);

CREATE TABLE IF NOT EXISTS public.shop_order_items (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id    uuid NOT NULL REFERENCES public.shop_orders(id) ON DELETE CASCADE,
    product_id  uuid REFERENCES public.shop_products(id) ON DELETE SET NULL,
    title       text NOT NULL,            -- snapshot at purchase time
    unit        text NOT NULL,
    price       numeric(10,2) NOT NULL,
    quantity    int NOT NULL CHECK (quantity > 0)
);
CREATE INDEX IF NOT EXISTS shop_order_items_order_idx ON public.shop_order_items (order_id);

-- «Повідомити, коли з'явиться»: emailed + deleted when a product flips back in stock.
CREATE TABLE IF NOT EXISTS public.shop_stock_alerts (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id  uuid NOT NULL REFERENCES public.shop_products(id) ON DELETE CASCADE,
    email       text NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    UNIQUE (product_id, email)
);

-- ── RLS ──────────────────────────────────────────────────────
ALTER TABLE public.shop_categories   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_products     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_orders       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_order_items  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_stock_alerts ENABLE ROW LEVEL SECURITY;   -- no anon policies

DROP POLICY IF EXISTS "shop_categories_public_read" ON public.shop_categories;
CREATE POLICY "shop_categories_public_read" ON public.shop_categories
    FOR SELECT USING (true);

DROP POLICY IF EXISTS "shop_products_public_read" ON public.shop_products;
CREATE POLICY "shop_products_public_read" ON public.shop_products
    FOR SELECT USING (is_published);

DROP POLICY IF EXISTS "shop_orders_owner_read" ON public.shop_orders;
CREATE POLICY "shop_orders_owner_read" ON public.shop_orders
    FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "shop_order_items_owner_read" ON public.shop_order_items;
CREATE POLICY "shop_order_items_owner_read" ON public.shop_order_items
    FOR SELECT USING (EXISTS (
        SELECT 1 FROM public.shop_orders o
        WHERE o.id = order_id AND o.user_id = auth.uid()
    ));

-- ── Seed categories ──────────────────────────────────────────
INSERT INTO public.shop_categories (slug, name, emoji, sort_order) VALUES
    ('varennia',  'Варення й джеми',        '🍓', 10),
    ('solodoshchi','Солодощі',              '🍬', 20),
    ('ovochi',    'Овочі',                  '🥕', 30),
    ('frukty',    'Фрукти та ягоди',        '🍎', 40),
    ('solinnia',  'Соління й консервація',  '🥒', 50),
    ('med',       'Мед',                    '🍯', 60),
    ('travy',     'Трави й чаї',            '🌿', 70),
    ('inshe',     'Інше',                   '🧺', 80)
ON CONFLICT (slug) DO NOTHING;
