"""
Seed ~20 demo shop products (published, no photos — cards fall back to the
category emoji). Idempotent: products are matched by title and skipped if present.
Requires migration 020_shop.sql (which also seeds the categories).

Run from backend/: python scripts/seed_shop.py [--dry-run]
"""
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
]


def main(dry_run: bool) -> None:
    sb = create_client(settings.supabase_url, settings.supabase_service_key)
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
    if dry_run or not rows:
        for r in rows:
            print(f"  + {r['title']} — {r['price']} ₴ / {r['unit']}")
        return
    sb.table("shop_products").insert(rows).execute()
    print("Done.")


if __name__ == "__main__":
    main("--dry-run" in sys.argv)
