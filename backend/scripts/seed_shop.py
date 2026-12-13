"""
Seed demo shop data: ~20 published products (no photos — cards fall back to the
category emoji) and 4 demo orders in different states for the admin «Замовлення»
tab. Idempotent: products are matched by title, demo orders by their
@example.com buyer email. Requires migration 020_shop.sql (seeds categories).

Run from backend/:
  python scripts/seed_shop.py            # products + demo orders
  python scripts/seed_shop.py --dry-run  # preview only
  python scripts/seed_shop.py --remove   # delete demo products, orders and demo-*.jpg photos
"""
from datetime import datetime, timedelta, timezone
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from supabase import create_client
from core.config import settings

# (category slug, title, price, unit, tags, in_stock, description)
PRODUCTS = [
    ("varennia", "Полуничне варення «Бабусине»", 165, "банка 0.5 л", ["домашнє"], True,
     "Варимо з садової полуниці невеликими партіями, ягоди залишаються цілими. Без загусників і консервантів."),
    ("varennia", "Вишневе варення без кісточок", 175, "банка 0.5 л", ["домашнє"], True,
     "Кожну вишню чистимо вручну. Густий сироп, насичений смак — ідеально до млинців і сирників."),
    ("varennia", "Абрикосовий джем з мигдалем", 189, "банка 0.5 л", ["домашнє", "новинка"], True,
     "Ніжний джем зі стиглих абрикос та підсмаженим мигдалем."),
    ("varennia", "Чорносмородиновий джем без цукру", 210, "банка 0.5 л", ["без цукру", "органічне"], True,
     "Підсолоджено стевією. Підходить для тих, хто стежить за цукром."),
    ("varennia", "Айвове варення скибочками", 199, "банка 0.5 л", ["домашнє", "сезонне"], False,
     "Прозорі бурштинові скибочки айви. Скоро нова партія!"),
    ("varennia", "Малинове варення «Лісове»", 180, "банка 0.5 л", ["домашнє", "сезонне"], True,
     "Ароматна садова малина, зварена «п'ятихвилинкою» — ягоди майже цілі. Найкраще до чаю взимку."),
    ("varennia", "Чорничне варення", 210, "банка 0.5 л", ["домашнє", "органічне"], True,
     "Чорниця з карпатських схилів, мінімум цукру. Густе, темне, з легкою кислинкою."),
    ("solodoshchi", "Пастила яблучна натуральна", 95, "упаковка", ["без цукру"], True,
     "Тільки яблука, висушені за низької температури. 100 г в упаковці."),
    ("solodoshchi", "Горіхи в меду", 230, "банка 0.5 л", ["домашнє"], True,
     "Волоський горіх, мигдаль і фундук у квітковому меду."),
    ("solodoshchi", "Цукати з апельсинової кірки", 120, "упаковка", ["новинка"], True,
     "Ароматні цукати для випічки чи до чаю. 150 г."),
    ("ovochi", "Картопля «Синеглазка»", 28, "кг", ["органічне", "сезонне"], True,
     "Розсипчаста, ідеальна для пюре. Вирощена без хімії."),
    ("ovochi", "Морква солодка", 25, "кг", ["органічне"], True,
     "Соковита морква з власного городу."),
    ("ovochi", "Часник озимий", 180, "кг", ["домашнє"], True,
     "Великі головки, гострий смак. Добре зберігається."),
    ("frukty", "Яблука «Симиренко»", 35, "кг", ["сезонне"], True,
     "Кислосолодкі, хрусткі, з власного саду."),
    ("frukty", "Сушені груші", 140, "упаковка", ["без цукру"], True,
     "Для узвару та перекусу. 250 г."),
    ("solinnia", "Огірки мариновані хрусткі", 120, "банка 1 л", ["домашнє"], True,
     "Дрібні огірочки з кропом, часником і листям хріну. Хрумтять!"),
    ("solinnia", "Помідори в желе", 135, "банка 1 л", ["домашнє"], True,
     "Ті самі, як у бабусі на святковому столі."),
    ("solinnia", "Аджика гостра домашня", 95, "банка 0.5 л", ["гостре", "домашнє"], True,
     "Перець, часник, томати й трохи вогню. Для сміливих."),
    ("solinnia", "Капуста квашена з журавлиною", 85, "банка 1 л", ["домашнє"], True,
     "Квасимо в дубових діжках. Багато вітаміну С."),
    ("med", "Мед липовий", 260, "банка 0.5 л", ["органічне"], True,
     "З власної пасіки на Полтавщині. Світлий, ароматний."),
    ("med", "Мед гречаний", 240, "банка 0.5 л", ["органічне"], False,
     "Темний, насичений, з легкою гірчинкою."),
    ("travy", "Чай трав'яний «Карпатський збір»", 110, "упаковка", ["органічне"], True,
     "Чебрець, м'ята, звіробій, липа. 80 г."),
    ("travy", "Сушена м'ята", 60, "упаковка", ["органічне"], True,
     "Для чаю та випічки. 50 г."),
    ("inshe", "Набір «Бабусина комора»", 520, "упаковка", ["домашнє", "новинка"], True,
     "Подарунковий набір із трьох банок по 0.5 л: полуничне варення, мариновані огірки й липовий мед. "
     "Упаковано в крафтову коробку — гарний подарунок рідним."),
]


# Demo taste profiles (migration 021): sweet / salty / sour / spicy / bitter, 1..5.
DEMO_TASTE = {
    "Полуничне варення «Бабусине»":     {"sweet": 5, "sour": 1},
    "Вишневе варення без кісточок":     {"sweet": 4, "sour": 2},
    "Абрикосовий джем з мигдалем":      {"sweet": 4, "sour": 1, "bitter": 1},
    "Чорносмородиновий джем без цукру": {"sweet": 2, "sour": 4},
    "Айвове варення скибочками":        {"sweet": 4, "sour": 2},
    "Малинове варення «Лісове»":        {"sweet": 5, "sour": 2},
    "Чорничне варення":                 {"sweet": 4, "sour": 2, "bitter": 1},
    "Пастила яблучна натуральна":       {"sweet": 3, "sour": 2},
    "Горіхи в меду":                    {"sweet": 4, "bitter": 1},
    "Цукати з апельсинової кірки":      {"sweet": 4, "sour": 1, "bitter": 2},
    "Огірки мариновані хрусткі":        {"salty": 4, "sour": 3, "spicy": 1},
    "Помідори в желе":                  {"salty": 3, "sour": 2, "sweet": 2},
    "Аджика гостра домашня":            {"spicy": 5, "salty": 3, "sour": 1},
    "Капуста квашена з журавлиною":     {"sour": 4, "salty": 3},
    "Мед липовий":                      {"sweet": 5},
    "Мед гречаний":                     {"sweet": 4, "bitter": 2},
    "Чай трав'яний «Карпатський збір»": {"bitter": 2},
}

# Demo variant groups (migration 022): base product title → (attribute, its label,
# [(extra label, price, unit, in_stock)]). Extra variants copy the base product.
DEMO_VARIANTS = {
    "Полуничне варення «Бабусине»": ("Обʼєм", "0.5 л", [("1 л", 290, "банка 1 л", True)]),
    "Вишневе варення без кісточок": ("Обʼєм", "0.5 л", [("1 л", 310, "банка 1 л", True)]),
    "Абрикосовий джем з мигдалем": ("Обʼєм", "0.5 л", [("1 л", 340, "банка 1 л", True)]),
    "Чорносмородиновий джем без цукру": ("Обʼєм", "0.5 л", [("1 л", 380, "банка 1 л", False)]),
    "Айвове варення скибочками": ("Обʼєм", "0.5 л", [("1 л", 360, "банка 1 л", False)]),
    "Малинове варення «Лісове»": ("Обʼєм", "0.5 л", [("1 л", 320, "банка 1 л", True)]),
    "Чорничне варення": ("Обʼєм", "0.5 л", [("1 л", 370, "банка 1 л", True)]),
    "Мед липовий": ("Обʼєм", "0.5 л", [("1 л", 480, "банка 1 л", True), ("3 л", 1350, "упаковка", False)]),
}

# Demo «Вітрина» rows (migration 023): section title → product titles (base variant used).
DEMO_SHOWCASE = {
    "Набори": ["Набір «Бабусина комора»"],
    "Варення та джеми": ["Полуничне варення «Бабусине»", "Малинове варення «Лісове»", "Чорничне варення",
                         "Вишневе варення без кісточок", "Абрикосовий джем з мигдалем",
                         "Чорносмородиновий джем без цукру", "Айвове варення скибочками"],
    "Соуси": ["Аджика гостра домашня", "Помідори в желе"],
    "Лімітовані": ["Чорничне варення", "Горіхи в меду", "Мед гречаний"],
    "Спеції": ["Сушена м'ята", "Чай трав'яний «Карпатський збір»", "Часник озимий"],
    "Солодощі": ["Горіхи в меду", "Цукати з апельсинової кірки", "Пастила яблучна натуральна"],
    "Пастила": ["Пастила яблучна натуральна", "Сушені груші"],
}

DEMO_EMAIL_DOMAIN = "@example.com"   # reserved domain — order emails go nowhere

# (buyer, phone, email, delivery, city, branch, address, comment, status, paid, ttn, days_ago, [(title, qty)])
ORDERS = [
    ("Олена Петренко", "+380 67 123 45 67", "olena" + DEMO_EMAIL_DOMAIN, "nova_poshta", "Київ", "Відділення №12",
     "вул. Садова, 5, кв. 12", "Зателефонуйте перед відправкою, будь ласка", "pending", True, "", 0,
     [("Полуничне варення «Бабусине»", 2), ("Мед липовий", 1)]),
    ("Микола Коваль", "+380 50 765 43 21", "mykola" + DEMO_EMAIL_DOMAIN, "ukrposhta", "Полтава", "36000",
     "вул. Соборності, 21", "", "shipping", True, "20450123456789", 2,
     [("Огірки мариновані хрусткі", 3), ("Аджика гостра домашня", 2)]),
    ("Галина Шевчук", "+380 93 111 22 33", "halyna" + DEMO_EMAIL_DOMAIN, "nova_poshta", "Львів", "Поштомат №5521",
     "просп. Свободи, 1", "", "done", True, "20450987654321", 9,
     [("Чай трав'яний «Карпатський збір»", 2), ("Горіхи в меду", 1)]),
    ("Іван Бондар", "+380 66 000 11 22", "ivan" + DEMO_EMAIL_DOMAIN, "nova_poshta", "Одеса", "Відділення №3",
     "вул. Дерибасівська, 10", "", "pending", False, "", 1,
     [("Вишневе варення без кісточок", 1)]),   # unpaid = abandoned checkout
]


def seed_orders(sb, dry_run: bool) -> None:
    existing = sb.table("shop_orders").select("id").like("buyer_email", f"%{DEMO_EMAIL_DOMAIN}").execute().data or []
    if existing:
        print(f"{len(existing)} demo order(s) already present — skipping orders.")
        return
    products = {p["title"]: p for p in sb.table("shop_products").select("id,title,unit,price").execute().data or []}
    now = datetime.now(timezone.utc)
    for (name, phone, email, delivery, city, branch, address, comment,
         status, paid, ttn, days_ago, lines) in ORDERS:
        items = [(products[t], q) for t, q in lines if t in products]
        if not items:
            continue
        total = round(sum(float(p["price"]) * q for p, q in items), 2)
        created = (now - timedelta(days=days_ago, hours=3)).isoformat()
        print(f"  + order {name} — {status}{'' if paid else ' (unpaid)'} — {total} ₴")
        if dry_run:
            continue
        order = sb.table("shop_orders").insert({
            "buyer_name": name, "buyer_phone": phone, "buyer_email": email,
            "delivery_method": delivery, "city": city, "branch": branch, "address": address,
            "comment": comment, "total": total, "status": status, "ttn": ttn,
            "payment_status": "paid" if paid else "unpaid",
            "paid_at": created if paid else None, "created_at": created, "updated_at": created,
        }).execute().data[0]
        sb.table("shop_order_items").insert([
            {"order_id": order["id"], "product_id": p["id"], "title": p["title"], "unit": p["unit"],
             "price": float(p["price"]), "quantity": q}
            for p, q in items
        ]).execute()


def seed_tastes(sb) -> None:
    """Fill taste only where it is still empty (needs migration 021)."""
    try:
        rows = sb.table("shop_products").select("id,title,taste").in_("title", list(DEMO_TASTE)).execute().data or []
    except Exception:
        print("Skipping tastes — run migrations/021_shop_taste.sql first.")
        return
    n = 0
    for r in rows:
        if not r.get("taste"):
            sb.table("shop_products").update({"taste": DEMO_TASTE[r["title"]]}).eq("id", r["id"]).execute()
            n += 1
    print(f"Set taste on {n} demo product(s).")


def seed_variants(sb) -> None:
    """Group demo products into variants (needs migration 022). Skips groups already made."""
    try:
        sb.table("shop_variant_groups").select("id").limit(1).execute()
    except Exception:
        print("Skipping variants — run migrations/022_shop_variants.sql first.")
        return
    made = 0
    for title, (attribute, label, extras) in DEMO_VARIANTS.items():
        res = sb.table("shop_products").select("*").eq("title", title).execute().data or []
        base = next((r for r in res if not r.get("variant_label")), None) if res else None
        if not base or base.get("variant_group"):
            continue
        group = sb.table("shop_variant_groups").insert({"attribute": attribute}).execute().data[0]["id"]
        sb.table("shop_products").update({"variant_group": group, "variant_label": label}).eq("id", base["id"]).execute()
        for x_label, price, unit, in_stock in extras:
            sb.table("shop_products").insert({
                k: base.get(k) for k in ("category_id", "title", "description", "photos", "tags", "taste", "is_published")
            } | {"variant_group": group, "variant_label": x_label, "price": price, "unit": unit, "in_stock": in_stock}).execute()
        made += 1
    print(f"Created {made} demo variant group(s).")


def seed_showcase(sb) -> None:
    """Fill «Вітрина» sections that are still empty (needs migration 023)."""
    try:
        sections = sb.table("shop_showcase_sections").select("id,title").execute().data or []
        filled = {r["section_id"] for r in sb.table("shop_showcase_items").select("section_id").execute().data or []}
    except Exception:
        print("Skipping showcase — run migrations/023_shop_showcase.sql first.")
        return
    titles = sorted({t for ts in DEMO_SHOWCASE.values() for t in ts})
    rows = sb.table("shop_products").select("id,title,price").in_("title", titles).execute().data or []
    base: dict[str, dict] = {}
    for r in rows:   # cheapest variant represents the title
        if r["title"] not in base or float(r["price"]) < float(base[r["title"]]["price"]):
            base[r["title"]] = r
    n = 0
    for sec in sections:
        wanted = DEMO_SHOWCASE.get(sec["title"])
        if not wanted or sec["id"] in filled:
            continue
        items = [{"section_id": sec["id"], "product_id": base[t]["id"], "sort_order": i}
                 for i, t in enumerate(wanted) if t in base]
        if items:
            sb.table("shop_showcase_items").insert(items).execute()
            n += 1
    print(f"Filled {n} showcase section(s).")


# Category banner (first photo of the named product) + text above the grid (migration 024).
DEMO_CATEGORY_META = {
    "varennia": ("Абрикосовий джем", "Варимо невеликими партіями з садових ягід і фруктів — без загусників і консервантів. "
                 "Ягоди залишаються цілими, а сироп густим. Більшість варення є у двох обʼємах: 0,5 і 1 л."),
    "solodoshchi": ("Цукати", "Домашні солодощі до чаю: горіхи в меду, цукати, пастила. "
                    "Тільки натуральні фрукти, мед і трохи цукру."),
    "ovochi": ("Часник", "Овочі з наших грядок — вирощені без хімічних добрив. Збираємо під замовлення, тож вони завжди свіжі."),
    "frukty": ("Яблука", "Сезонні фрукти та ягоди з власного саду, а також сушені — на зиму."),
    "solinnia": ("Огірки", "Соління й консервація за бабусиними рецептами: хрусткі огірки, квашена капуста, аджика. "
                 "Закриваємо в скляні банки, без оцтової есенції."),
    "med": ("Мед гречаний", "Мед з нашої пасіки: липовий, гречаний, різнотравʼя. Не нагріваємо і не розбавляємо."),
    "travy": ("Сушена м", "Трави й чаї, зібрані в Карпатах і висушені в тіні, щоб зберегти аромат."),
    "inshe": ("Набір", "Подарункові набори та все, що не влізло в інші розділи."),
}
DEMO_INTRO = ("Полуничне варення", "Магазин домашніх смаколиків",
              "Варення, соління, мед і солодощі, зроблені вдома невеликими партіями — так, як робили наші бабусі. "
              "Доставляємо Новою Поштою та Укрпоштою по всій Україні.")


def _demo_photo(prods: list[dict], title_prefix: str) -> str | None:
    for p in prods:
        if p["title"].startswith(title_prefix) and p.get("photos"):
            return p["photos"][0]
    return None


def seed_category_meta(sb) -> None:
    """Fill empty category banners/descriptions and the start-view intro (needs migration 024)."""
    try:
        cats = sb.table("shop_categories").select("id,slug,banner_image,description").execute().data or []
        intro = sb.table("shop_settings").select("*").eq("id", 1).maybe_single().execute()
    except Exception:
        print("Skipping category banners — run migrations/024_shop_category_meta.sql first.")
        return
    prods = sb.table("shop_products").select("title,photos").execute().data or []
    n = 0
    for c in cats:
        meta = DEMO_CATEGORY_META.get(c["slug"])
        if not meta:
            continue
        patch = {}
        if not c.get("banner_image") and (url := _demo_photo(prods, meta[0])):
            patch["banner_image"] = url
        if not c.get("description"):
            patch["description"] = meta[1]
        if patch:
            sb.table("shop_categories").update(patch).eq("id", c["id"]).execute()
            n += 1
    row = intro.data if intro and intro.data else {}
    patch = {}
    if not row.get("banner_image") and (url := _demo_photo(prods, DEMO_INTRO[0])):
        patch["banner_image"] = url
    if not row.get("description"):
        patch["title"] = DEMO_INTRO[1]
        patch["description"] = DEMO_INTRO[2]
    if patch:
        sb.table("shop_settings").upsert({"id": 1, **patch}).execute()
    print(f"Filled banner/text for {n} categor(ies){' + start view' if patch else ''}.")


def remove_demo(sb) -> None:
    orders = sb.table("shop_orders").delete().like("buyer_email", f"%{DEMO_EMAIL_DOMAIN}").execute().data or []
    titles = [p[1] for p in PRODUCTS]
    products = sb.table("shop_products").delete().in_("title", titles).execute().data or []
    groups = {p.get("variant_group") for p in products if p.get("variant_group")}
    if groups:
        sb.table("shop_variant_groups").delete().in_("id", list(groups)).execute()
    # Demo photos were uploaded as shop-images/products/demo-<uuid>.jpg
    files = []
    try:
        listed = sb.storage.from_("shop-images").list("products", {"limit": 1000}) or []
        files = [f"products/{f['name']}" for f in listed if f.get("name", "").startswith("demo-")]
        if files:
            sb.storage.from_("shop-images").remove(files)
    except Exception as e:
        print(f"(could not clean demo photos: {e})")
    # Demo banners reuse demo product photos — clear them so no banner points at a deleted file.
    try:
        sb.table("shop_categories").update({"banner_image": None}).like("banner_image", "%/products/demo-%").execute()
        sb.table("shop_settings").update({"banner_image": None}).like("banner_image", "%/products/demo-%").execute()
    except Exception:
        pass   # migration 024 not applied
    print(f"Removed {len(orders)} demo order(s), {len(products)} demo product(s), {len(files)} demo photo(s).")


def main(dry_run: bool) -> None:
    sb = create_client(settings.supabase_url, settings.supabase_service_key)
    if "--remove" in sys.argv:
        remove_demo(sb)
        return
    cats = {c["slug"]: c["id"] for c in sb.table("shop_categories").select("id,slug").execute().data or []}
    if not cats:
        sys.exit("No shop_categories found — run migrations/020_shop.sql first.")
    existing = {p["title"] for p in sb.table("shop_products").select("title").execute().data or []}

    rows = []
    for slug, title, price, unit, tags, in_stock, desc in PRODUCTS:
        if title in existing:
            continue
        rows.append({
            "category_id": cats.get(slug), "title": title, "price": price, "unit": unit,
            "tags": tags, "in_stock": in_stock, "is_published": True, "description": desc,
        })

    print(f"{len(rows)} new product(s), {len(PRODUCTS) - len(rows)} already present.")
    for r in rows:
        print(f"  + {r['title']} — {r['price']} ₴ / {r['unit']}")
    if rows and not dry_run:
        sb.table("shop_products").insert(rows).execute()
    seed_orders(sb, dry_run)
    if not dry_run:
        seed_tastes(sb)
        seed_variants(sb)
        seed_showcase(sb)
        seed_category_meta(sb)
    print("Dry run — nothing written." if dry_run else "Done.")


if __name__ == "__main__":
    main("--dry-run" in sys.argv)
