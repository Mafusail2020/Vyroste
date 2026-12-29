# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Structure

Monorepo with two separate apps:

- `frontend/` — React 19 + TypeScript + Vite + Tailwind v4 + React Router v7
- `backend/` — Python 3.12 (prod on Render; 3.10+ works locally) + FastAPI + Supabase client

## Frontend Commands

Run from `frontend/`:

```bash
npm run dev       # dev server with HMR on :5173
npm run build     # tsc type-check + Vite build
npm run lint      # ESLint
npm run preview   # preview production build
```

No test runner configured yet.

## Backend Commands

Run from `backend/`:

```bash
pip install -r requirements.txt
uvicorn main:app --reload   # dev server on :8000
```

## Frontend Architecture

- Entry: `src/main.tsx` → `src/App.tsx`
- Router: React Router v7 with `<BrowserRouter>` in main.tsx, `<Routes>` in App.tsx
- Layout shell: `src/components/Layout.tsx` wraps all pages via `<Outlet />`
- React Compiler enabled via `@rolldown/plugin-babel` + `reactCompilerPreset` — no manual `useMemo`/`useCallback`
- TypeScript strict: `noUnusedLocals`, `noUnusedParameters`, `erasableSyntaxOnly` all on — enums not allowed (use `as const` objects instead)
- Tailwind v4 via `@tailwindcss/vite` plugin — import with `@import "tailwindcss"` in CSS
- HTTP client: axios instance in `src/lib/api.ts` (not yet created)
- Supabase JS client: `src/lib/supabase.ts` (not yet created)
- Env vars: `VITE_API_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` in `.env.local`

## Backend Architecture

- `main.py` — FastAPI app + CORS middleware (allows `FRONTEND_ORIGIN`)
- `app/api.py` — router with all endpoints; Supabase client lazy-initialized via `lru_cache`
- `core/config.py` — Pydantic Settings reading `.env`
- Env vars: `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `SUPABASE_JWT_SECRET`, `FRONTEND_ORIGIN` in `.env`

## Commit Convention

Structured commits, one per slice/workstream:

```
feat(slice-N/scope): short description
fix(scope): short description
chore: short description
```

Scopes: `ui`, `db`, `api`, `auth`, `calendar`, `map`, `shop`, `infra`

## Feature Workflow

For every new feature or slice:

1. **Plan first** — write out everything that will be added (DB, API, UI, files) plus open
   questions/objections. Ask, don't guess. Write no code yet.
2. **Wait for explicit approval** of the plan (and answers to the questions).
3. **Separate branch** — only after approval, branch off `main` (`feat/slice-N-<name>`) and
   work there, one commit per workstream.
4. **Finish with a PR** into `main`; update the Slice Progress section below in the same PR.

## Slice Progress

- [x] Slice 0 — Foundation & Scaffolding
- [x] Slice 1 — Database Schema & Seed Data
  - Migration: `backend/migrations/001_initial.sql` — run manually in Supabase SQL Editor
  - Seeds: `python scripts/seed_climate_zones.py && python scripts/seed_crops.py`
  - Homepage UI matches design mockups
- [x] Slice 2 — Auth (Register / Login)
- [x] Slice 3 — Onboarding Quiz
- [x] Slice 4 — Planting Calendar (Algorithm Core)
- [x] Slice 5 — Moon Phases Overlay
- [x] Slice 6 — Nursery Map
  - Seed: `python scripts/seed_nurseries.py` (adds 3 verified test nurseries)
- [x] Slice 7 — B2B Registration + Admin
  - Migration: `backend/migrations/002_add_admin.sql` — run in Supabase SQL Editor
  - Set admin: `UPDATE user_profiles SET is_admin = true WHERE id = '<your-user-id>';`
- [x] Slice 8 — GDD Cron + Weather
  - Manual trigger (for testing): POST /api/gdd/run (requires auth)
- [x] Slice 9 — Freemium + WayForPay
  - Set WAYFORPAY_MERCHANT_ACCOUNT, WAYFORPAY_MERCHANT_KEY, WAYFORPAY_MERCHANT_DOMAIN in backend/.env
  - Set BACKEND_ORIGIN=https://your-api.domain in backend/.env (for webhook URL)
- [x] Slice 10 — Email Alerts (SendPulse)
  - Migration: `backend/migrations/003_gdd_alerts.sql` — run in Supabase SQL Editor
  - Set SENDPULSE_SMTP_USER, SENDPULSE_SMTP_PASS, FROM_EMAIL in backend/.env
- [x] Slice 11 — Polish
  - Deploy: `frontend/vercel.json` for SPA routing, `.env.example` files in both apps
  - ErrorBoundary wraps all Layout pages (`src/components/ErrorBoundary.tsx`)
  - Toast notifications via react-hot-toast (replaces inline error divs)
  - Loading skeletons on CalendarPage + MapPage
- [x] Slice 12 — Blog CMS
  - Migration: `backend/migrations/004_blog_posts.sql` — run in Supabase SQL Editor
  - Seed: `python scripts/seed_blog_posts.py`
  - Migration `016_blog_cover_image.sql`: adds `cover_image TEXT`. When set, the
    photo replaces the emoji+gradient cover on blog cards + post hero (else emoji
    fallback). Admin form uploads via `POST /api/blog/upload` → existing public
    `article-images` bucket (path `blog/<uuid>.<ext>`).
- [x] Slice 13 — Crop Categories + Varieties (frost-relative offsets)
  - Migration: `backend/migrations/005_crop_categories_varieties.sql`
  - Splits flat `crops` → `crop_categories` (Томат) 1─many `crop_varieties` (Сорт). Variety
    planting dates are stored as integer DAY offsets relative to the region's
    `avg_last_frost_date` — calendar computes real dates per region, no hardcoded months.
  - `growing_method` enum: `seedling` / `direct` / `both`; NULL offset = phase N/A.
  - Seed: `python scripts/seed_crop_varieties.py` (parses `*Календар*.csv`; `--dry-run` to preview).
    Offsets anchored on true agro-zone frost (constants in the script) to match climate_zones.
  - `lib/api.ts` calendar shape stays flat (`CropWindow`); `/api/categories` returns nested
    categories→varieties for the grouped picker. SQLAlchemy models in `app/models.py` are
    schema docs only — runtime stays on the Supabase client (RLS intact).
- [x] Slice 14 — Multiple Calendars + Types
  - Migrations: `006_calendars.sql` (calendars table, owner RLS), `007_drop_legacy_crops.sql`
    (drops `crops` + `user_profiles.selected_crops`; drops stale `gdd_alerts_sent` FK),
    `008_calendar_type.sql` (`calendar_type` horod/sad/mixed),
    `013_calendar_type_kviti.sql` (adds `kviti`; flowers split out of `sad`).
  - Each calendar owns its own `region_id` + `selected_varieties` + `calendar_type`.
    Type gates which crop kinds can be added: horod→vegetable/herb, sad→berry/tree,
    kviti→flower, mixed→all (enforced in `app/calendars.py` add-variety + frontend picker filter).
  - Endpoints: `GET/POST/PATCH/DELETE /api/calendars`, `.../varieties/{id}`,
    `GET .../windows` (flat CropWindow[]). `/api/gdd/me?calendar_id=` keyed by variety id.
  - UI: right-side calendar panel in `CalendarPage.tsx` (switch/create/inline-rename/region+type
    edit); grouped category→variety picker in Onboarding + AddCrop.
- [x] Slice 15 — Nursery Media + Tags (map detail panel)
  - Migration: `backend/migrations/009_nursery_media_tags.sql` (photos/videos/tags/admin_tags
    TEXT[] + GIN tag index)
  - Owner sets tags/photos/videos on create or PATCH; `admin_tags` are moderator-only
    (`PATCH /api/nurseries/{id}/admin-tags`, is_admin checked). List filter `?tag=`.
  - `MapPage.tsx`: left list + map + right detail panel that slides in on marker click
    (photos, videos, tags/admin badges, contacts, route); hidden until a marker is selected.
- [x] Slice 16 — Персональний кабінет
  - Migrations: `backend/migrations/010_saved_articles.sql` (saved_articles, owner RLS;
    article_id is a plain uuid — Knowledge Base ships later),
    `014_user_profile_avatar_name.sql` (`display_name` + `avatar_url` on user_profiles).
  - **Supabase Storage**: create a public bucket `avatars` (profile uploads land there).
  - `PATCH /api/users/me` (region/plot_type/display_name/avatar_url);
    `POST /api/users/me/avatar` (image → Storage); `GET/POST/DELETE /api/users/me/saved-articles`
  - `CabinetPage.tsx` at `/cabinet` (nav link «Кабінет»): Налаштування + Збережені статті tabs.
    Settings top «Профіль» card: avatar picker + Імʼя; «Зберегти зміни» → inline
    «Ви впевнені?» Так/Ні confirm, server update only on Так.
- [x] Slice 17 — Knowledge Base (База знань)
  - Migration: `backend/migrations/011_knowledge_base.sql` (kb_categories, kb_articles; article
    `content` is a TipTap doc in JSONB; public read where published).
  - **Supabase Storage**: create a public bucket `article-images` (admin image uploads land there).
  - Seed: `python scripts/seed_knowledge.py` (4 categories + sample articles, idempotent).
  - Backend `app/knowledge.py` (mirrors `blog.py`): public list/get/view + related; admin CRUD
    (`require_admin`) for articles + categories; `POST /api/knowledge/upload` (image → Storage);
    `reading_minutes` auto-computed from content; UA-transliterated slugs.
  - Frontend: TipTap v3 editor (`components/TipTapEditor.tsx`, `lib/tiptap.ts` shared
    extensions + `renderArticleHtml`/`extractToc`). Admin editor `AdminKnowledgePage.tsx`
    (`/admin/knowledge`). Reading UI: `KnowledgePage.tsx` (`/knowledge`, 2-col list + sidebar) +
    `ArticlePage.tsx` (`/knowledge/:slug`, content left; sidebar search/categories + auto TOC +
    related right; views, reading time, tags, bookmark).
  - Bookmarks: `BookmarkButton.tsx` → `saved-articles`; cabinet Saved tab resolves real
    titles/links (users.py merges kb_articles meta — no FK, Python join).
  - `.prose-article` CSS in `src/index.css` styles both the editor and the reading view.
  - Migration `012_kb_category_meta.sql`: kb_categories `description` + `subcategories[]`.
    `/knowledge` landing is a category grid (count badge + description + subtopic links per
    card); selecting a category/search switches to the article-list + sidebar view.
- [x] Slice 18 — Nursery Reviews (moderated) + helpful votes
  - Migration: `backend/migrations/015_nursery_reviews.sql` (nursery_reviews + nursery_review_votes,
    owner/admin RLS; one review per user per nursery; status pending/approved/rejected).
  - `app/reviews.py`: `GET/POST /api/nurseries/{id}/reviews` (approved + caller's vote; submit →
    pending, snapshots profile name+avatar), `POST /api/reviews/{id}/vote` (recomputes likes),
    admin `GET /api/admin/reviews` + `PATCH /api/admin/reviews/{id}` (approve/reject).
  - `/api/nurseries` list now includes `review_count` + `avg_rating` (approved). MapPage cards +
    `NurseryDetailOverlay` show real rating/count; overlay form posts from the account
    (avatar + display_name), votes hit the API. Admin moderation UI still TODO (approve via
    `/api/admin/reviews` or SQL for now).
- [x] Slice 19 — Weekly Newsletter (admin: schedule + rich content + send-now)
  - Migration: `backend/migrations/017_newsletter.sql` (singleton `newsletter` row id=1;
    RLS on, no anon policies — backend service key bypasses). `send_dow` 0=Mon..6=Sun,
    `send_hour` UTC; `blocks` JSONB (ordered heading/text/image/button).
  - `app/newsletter.py`: admin `GET/PUT /api/newsletter`, `POST /api/newsletter/send`
    (renders blocks → inline-styled HTML, sends to audience all|premium, returns count),
    `POST /api/newsletter/upload` (image → public `article-images` bucket, path `newsletter/`).
    `app/email.py` gains `send_html()`.
  - Scheduler: hourly `newsletter_weekly` job polls the row and sends when day/hour (UTC)
    match + not already sent that day (`last_sent_at` guard) — schedule is admin-editable.
  - UI: AdminPage «✉️ Розсилка» tab — enable toggle, day+hour selects, subject, audience,
    block composer (add/reorder/remove heading·text·image·button, photo upload), live
    preview, «Зберегти» + inline-confirm «Надіслати зараз».
- [x] Slice 20 — AI Агроном (photo plant diagnosis)
  - Migration: `backend/migrations/018_plant_scans.sql` (`plant_scans` table, owner RLS).
  - **Supabase Storage**: create a public bucket `plant-scans` (uploaded plant photos land there).
  - Env: `ANTHROPIC_API_KEY` + `ANTHROPIC_MODEL` (default `claude-sonnet-4-6`) in `backend/.env`;
    `requirements.txt` adds `anthropic`. Key-gated — `/api/diagnose` returns 503 if unset
    (same pattern as WayForPay).
  - `app/diagnose.py`: `POST /api/diagnose` (multipart photo + optional `calendar_id`/`crop`) →
    uploads to Storage, builds a UA garden-context block (region + last-frost days + season GDD +
    planted varieties via `_garden_context`, reusing `gdd._resolve_calendar`), calls Claude vision
    with a forced `report_diagnosis` tool → structured JSON, saves a `plant_scans` row.
    `GET /api/diagnose/history` + `DELETE /api/diagnose/{id}` (owner-scoped).
  - Frontend: `AgronomPage.tsx` at `/agronom` (nav «AI Агроном 🔬», auth-guarded; CTA button on
    CalendarPage toolbar). Uploader (camera capture) + calendar picker → result card (personalized
    region/GDD banner = the data moat made visible, confidence ring, severity badge, step timeline,
    timing kicker, prevention) + scan history. 503 → «AI скоро буде доступний» empty state.
  - `_garden_context` also injects a live 5-day forecast (`weather.fetch_forecast`, Open-Meteo) +
    a computed dry/rain spray-window; the prompt forces rain-aware treatment timing.
  - **Phase 2 — conversational agent**: Migration `019_agronom_chat.sql` (`agronom_chats` +
    `agronom_messages`, owner RLS). `app/agronom_chat.py` runs Claude's native tool-use loop (cap 5
    iters, no LangGraph) with 4 tools over the user's data: `get_garden_context` (reuses
    `_garden_context`), `search_knowledge` (KB ILIKE + `_collect_text` snippets), `find_nursery`
    (verified nurseries by region/tag), `get_calendar` (`compute_windows_for`). Endpoints (all
    key-gated 503, owner-scoped): `POST/GET /api/agronom/chats`, `GET/DELETE .../chats/{id}`,
    `POST .../chats/{id}/message`. Persisted history; chat can be seeded from a scan (`scan_id` →
    `_scan_context`). Frontend: `components/AgronomChat.tsx` floating widget on `/agronom` (chat +
    past-chats + tool-trace line); diagnosis card has «💬 Запитати про цей діагноз» (opens seeded).
- [x] Slice 21 — Bug fixes + SEO / premium-expiry / newsletter polish
  - Migration: `backend/migrations/019_newsletter_optout.sql` (`user_profiles.newsletter_opt_out`).
  - **Premium expiry**: nightly `expire_premium` scheduler job revokes `is_premium` once
    `premium_until` lapses (was never read before); Cabinet shows «Преміум · до DD.MM.YYYY».
  - **Mobile nav**: `Layout.tsx` hamburger + drawer (was `hidden md:flex`, no menu on phones).
  - **Public map**: `/map` moved out of `ProtectedRoute`; `reviews.list_reviews` now uses
    `get_current_user_optional` (guests read approved reviews; vote/submit prompt login).
  - **Newsletter polish**: background-thread send (non-blocking), paginated recipients,
    per-recipient HMAC unsubscribe link + public `GET /api/newsletter/unsubscribe` + `/unsubscribe`
    page, opt-out filter, `POST /api/newsletter/test` (+ admin «Тест собі» button).
  - **GDD season**: anchored to region `avg_last_frost_date` (was hard-coded April 1) in
    `gdd._season_start_for` + scheduler per-region map (reuses `calendar._parse_frost_date`).
  - **Login redirect**: `ProtectedRoute` passes `state.from`; `LoginPage` returns there post-login.
  - **SEO**: `index.html` lang=uk + default meta/OG; `components/Seo.tsx` (React 19 native head
    tags) on all public pages; `public/robots.txt`; build-time prerender of public + dynamic
    blog/KB routes via `scripts/prerender.mjs` (puppeteer devDep) → static HTML + `sitemap.xml`.
    `build` script now ends with `node scripts/prerender.mjs` (self-skips if puppeteer absent).
  - Manual: run migration `019`; `npm install` (puppeteer); set `VITE_SITE_URL` + `VITE_API_URL`
    at build; add a 1200×630 `frontend/public/og-default.png`.
- [x] Slice 22 — Магазин (single-seller shop: we are the only seller)
  - Migration: `backend/migrations/020_shop.sql` (shop_categories [seeded], shop_products,
    shop_orders, shop_order_items, shop_stock_alerts). Order `status` pending → shipping → done
    (or cancelled); `payment_status` unpaid|paid — unpaid = abandoned checkout.
  - **Supabase Storage**: create a public bucket `shop-images` (product photos).
  - Migration `021_shop_taste.sql`: optional `taste` JSONB on shop_products
    (sweet/salty/sour/spicy/bitter, each 1..5). Admin sets it in the product form; the product
    page shows a «Смак» section (emoji scales) only for the tastes that are set.
  - Migration `022_shop_variants.sql`: Rozetka-style variants = linked products.
    `shop_variant_groups` (attribute, e.g. «Обʼєм») + `shop_products.variant_group/variant_label`.
    Each variant is a normal product (own price/stock/photos), so cart/orders are unchanged
    (line titles become «Назва (1 л)»). Catalog collapses a group into one tile (cheapest
    in-stock variant, «від X ₴»; filters match single variants; collapse/sort/paging in Python).
    Product page: variant buttons linking to sibling pages. Admin: group/attribute/label
    fields + «Створити варіант» (hidden copy in the same group).
  - «Обране» (favourites): product ids in localStorage (`FavoritesContext`, works for guests,
    no DB). Heart toggle on tiles + product page (`FavoriteButton`), «Обране» header button and
    `/shop/favorites` page (fetches by ids in batches of 60, prunes deleted/unpublished ids).
  - Migration `023_shop_showcase.sql`: «Вітрина» — curated product rows above the shop search
    (`shop_showcase_sections` ordered/visible + `shop_showcase_items` ordered product ids; seeded
    with 7 rows). Public `GET /api/shop/showcase` (visible, non-empty, tiles collapsed by variant
    group; [] before the migration). Admin tab «🏷 Вітрина»: add/rename/hide/reorder/delete rows,
    search-and-add/reorder/remove products. Rows show only on the shop start view (no filters).
  - Search & filters (modelled on francis-miot.com): `GET /api/shop/suggest` live suggestions
    (`SearchBox`: 2+ chars, 8 results, keyboard nav); search matches title/description/variant
    label/tags. `/api/shop/products` filters in Python and returns `facets` (live per-option
    counts for categories/tags/units, each ignoring its own filter); `units` = «Фасування».
  - Seed: `python scripts/seed_shop.py` (~20 demo products + 4 demo orders on @example.com;
    `--dry-run` to preview, `--remove` to delete all demo data before launch).
  - Shared helpers `app/shop_common.py` (order fetch + order/shipping/back-in-stock emails;
    new-order alerts go to every `is_admin` user). Contract types: `frontend/src/lib/shopTypes.ts`.
  - Public `app/shop.py` (`/api/shop/...`): categories, facets, filtered/sorted/paged products,
    product detail (+related, views), back-in-stock subscribe, guest-friendly cart checkout
    (re-priced server-side) → WayForPay with orderReference `shop_<order_id>`, buyer orders.
    The shared `/api/payments/webhook` routes `shop_` refs to `handle_shop_payment` — never
    to the Premium branch. Card payment only; delivery Нова Пошта / Укрпошта at carrier rates;
    stock is an in/out toggle (no quantities).
  - Admin `app/shop_admin.py` (`/api/shop/admin/...`, router-level `require_admin`): product CRUD
    + photo upload, orders list (paid only / done hidden by default) + counts + status/ТТН/note
    update (moving to `shipping` emails the buyer; re-stocking emails subscribers).
  - UI started as Rozetka design (white page, `shop-*` palette tokens in `index.css`, collapsible
    filter sections); catalog layout restructured in Slice 24: `/shop` (URL-synced filters),
    `/shop/:id`, `/shop/cart` (localStorage `CartContext`, checkout form), `/shop/order/success`
    (polls status, clears cart once paid), cabinet «Мої замовлення» tab, nav «Магазин». Basket button (`ShopCartButton`) lives only on shop
    pages — never in the global header. Admin tabs «🛒 Товари» + «📦 Замовлення» (`components/admin/AdminShop*.tsx`).
- [x] Slice 23 — Admin panel UI overhaul (UI only — no API/feature changes)
  - Layout mirrors the shop page: `AdminShell` (`components/admin/ui.tsx`) = sticky left sidebar
    grouped Модерація / Контент / Магазин / Доступ (horizontal tab strip < lg) + content column.
    `/admin/knowledge` uses the same shell; its sidebar links back via `navigate('/admin', { state: { tab } })`.
  - Look follows Tenet's «paper» palette: `adm-*` colour tokens + `.adm-*` component classes
    (`@layer components` in `index.css`) — square corners, 1px rules, outline buttons with one hover
    colour, outline badges, hatched texture for hidden/draft/unpaid. Shared primitives in `ui.tsx`:
    PageHead, Section, Stat, Empty, Confirm, Toggle, SkeletonRows, Spinner, AdminGate.
  - Newsletter preview keeps the real email look (green brand), since it previews the sent email.
- [x] Slice 24 — Shop layout like francis-miot.com (structure only; our palette stays)
  - Migration: `backend/migrations/024_shop_category_meta.sql` (`shop_categories.description`;
    singleton `shop_settings` id=1 = title + text of the «Усі товари» start view). Only
    `shop_settings.title` is shown now — the texts above the grid were removed (columns unused).
    Seed: `python scripts/seed_shop.py` sets the start-view title «Магазин домашніх смаколиків».
  - API: public `GET /api/shop/intro`; admin `GET /api/shop/admin/categories` (+ intro),
    `PATCH .../categories/{id}`, `PUT .../intro`.
  - Shared shop chrome (`components/shop/`): `ShopHeader` (search always visible + Обране + Кошик,
    then shop categories as a menu) on catalog, product, cart and favourites; `BackToTop`;
    `shopLayout.ts` = `SHOP_WRAP` (centred `max-w-7xl`, aligned with the site header).
    No banner and no breadcrumb (both tried and removed): the page title is a plain bold heading
    under the shop header.
  - Catalog: title → «Вітрина» (start view only) → left sticky column «Фільтри» (counts in
    brackets) | right column (sort left + count right,
    3 large cards per row with gaps, «Показати ще»). No grid-size toggle.
  - `ProductCard` default = centred card (square photo on `shop-cream`, name, price + always-visible
    cart button; only НОВИНКА + «Немає в наявності» labels); `mini` = old flat tile for «Вітрина».
  - Admin tab «Категорії» (`components/admin/AdminShopCategories.tsx`): category names + the
    start-view title.
  - Category filters: categories are picked only in the shop header menu (no list in the left
    column). Migration `025_shop_product_properties.sql` adds `shop_products.properties text[]`
    (free list, e.g. «Чорниця», «Липовий»; admin product form «Вид» with suggestions from the same
    category; copied to variants). Inside a category the left column starts with «Вид» (that
    category's properties) and «Смак» (from `taste`, level ≥ `TASTE_FILTER_MIN` = 3), then the
    general filters. `/products?props=&taste=` (ANY within each); facets `properties` / `tastes`
    are returned only for a selected category. Seed sets demo properties.
- [x] Slice 25 — Hosting: frontend on HOSTiQ HQ20 + backend on Render free
  - Runbook: `docs/deploy.md` (one-time setup, cron lines, deploy flow, troubleshooting).
  - Backend: `render.yaml` Blueprint (Frankfurt, free, Python 3.12, root `backend/`, auto-deploy on
    push to `main`). Free instances sleep after 15 idle min → `RUN_SCHEDULER=false` there and HQ20
    cPanel cron calls `POST /api/jobs/{gdd|newsletter|expire_premium}` (`app/jobs.py`, header
    `X-Jobs-Secret` = `JOBS_SECRET`, 202 + background thread, no overlap per job). The 5-minute
    newsletter call doubles as the keep-awake ping. Locally the in-app APScheduler still runs.
  - Email: `app/email.py` sends via the SendPulse HTTPS API when `SENDPULSE_API_ID/SECRET` are set
    (Render free blocks SMTP ports); SMTP stays as the fallback for local dev.
  - `settings.site_url` (first `FRONTEND_ORIGIN` entry) is used for every link in emails/payments;
    `settings.frontend_origins` (full list) is only the CORS allow-list.
  - Frontend: `frontend/public/.htaccess` (HTTPS + www→bare redirect, prerendered `route/index.html`
    served without slash redirects, SPA fallback, immutable `/assets` cache).
    `.github/workflows/deploy-frontend.yml` builds + prerenders on push to `main` (wakes the API
    first) and uploads `dist/` to HQ20 over FTPS.
- [x] Fixes after content launch — knowledge base editor (`fix/kb-editor`)
  - `articleExtensions` (`lib/tiptap.ts`) is the single schema for the editor and the article page;
    it includes tables (`TableKit`). A node missing there is silently dropped on paste.
    Keep all `@tiptap/*` packages on the same version (peer deps are exact).
  - `lib/markdownPaste.ts`: plain-text clipboards with Markdown are converted (`marked`, lazy chunk).
  - Tags: `lib/tags.ts` `addTags` (comma / Enter; text left in the field is saved too). Tag links go
    to `/knowledge?tag=`. Search (`search_articles`) runs in Python over title/excerpt/tags;
    words = AND, comma = OR.
  - Article URL (slug) follows the title only while the article is a never-opened draft; after that
    it is frozen so links keep working. `PATCH` with null clears category/excerpt/cover.
- [x] Fixes after content launch — SEO / prerender (`fix/seo-prerender`)
  - `scripts/prerender.mjs`: page API calls go through Node (the live API's CORS rejects the build's
    localhost origin; before this every prerendered article said «Статтю не знайдено»). Only GET
    passes, so builds never count views; `X-Prerender` header skips the product view counter.
    `PRERENDER_STRICT=1` (CI) fails the deploy when pages come out empty. A route is written and
    listed in the sitemap only if its title and `<Seo>` tags are there → every public page needs `<Seo>`.
  - `dist/app.html` = empty SPA shell for URLs without a file (`.htaccess` fallback). Never fall back
    to `index.html`: it is the prerendered homepage with the homepage canonical.
  - Tags with `data-static-seo` (index.html defaults, prerendered ones) are dropped by `<Seo>` on mount.
    `<Seo noindex>` = missing content / cart; use it only for a real 404, not for API errors.
  - `deploy-frontend.yml` also runs nightly. Renamed-article redirects live in `public/.htaccess`.
- [x] Fixes after content launch — nursery form + database access (`fix/nursery-form`)
  - Migration: `backend/migrations/026_lock_down_writes.sql` — run in Supabase SQL Editor. Drops the
    write policies that let anyone with the public anon key set `is_admin` on their own profile, edit
    blog posts, or skip nursery/review moderation. **Never add INSERT/UPDATE/ALL policies for tables
    the site doesn't write to directly**: the backend's service key bypasses RLS.
  - `app/regions.py` + `app/data/ua_regions.json` (© OpenStreetMap contributors, ODbL): offline
    point → `climate_zones` region. Set on nursery create, and on verify when missing.
  - `app/html_clean.py` (`nh3`): nursery `description` is cleaned on write and on every read. New
    TipTap node types must be allowed there too, or they vanish from nursery pages.
- [x] Slice 26 — Knowledge base topics, all-articles list, editor pictures + links
  - Migration: `backend/migrations/027_kb_topics.sql` — run in Supabase SQL Editor **before** merging
    (it only adds things; the backend selects the new columns and fails without them).
  - Topics: `kb_subcategories` rows + `kb_articles.category_ids` / `subcategory_ids` (UUID arrays).
    `category_id` = the main category, always the first of `category_ids`; read an article's
    categories only through `knowledge._category_ids()`. `kb_categories.subcategories` (text list) is
    kept in step on save, because re-running 027 fills the table from it.
  - API: `GET /api/knowledge/categories` adds `subs` (id, name, slug, article_count); subcategory slugs
    come from the name (no column). `/articles?category=&sub=`. Admin: `PATCH /categories/{id}`
    (slug never changes; `subs` = full ordered list), `PUT /categories/order`,
    `DELETE /categories/{id}?move_to=`. `related` = shared subcategories > tags > categories.
  - Admin (`/admin/knowledge`): tabs Статті | Категорії (`components/admin/AdminKbCategories.tsx`);
    topic picker, tag field and quick topics/tags edit in the list (`components/admin/KbTopics.tsx`);
    list filter (no category / subcategories / tags); `seo_description` = text for Google, empty →
    excerpt. Shared types + `categoryLink()` in `lib/kb.ts`.
  - Site: subcategory pages `/knowledge?category=&sub=` (a subcategory without articles links to its
    whole category), «Усі статті» on the landing (`#usi-statti`).
  - Editor: pictures by Ctrl+V / drag (`lib/imageFiles.ts`), shrunk to 1600 px WebP in the browser
    (`lib/shrinkImage.ts`; covers become JPEG for link previews); link button (`LinkPanel.tsx`, shown only
    with `linkTargets`). Links to our own pages are rendered without `target`/`nofollow` (`ArticleLink`).
