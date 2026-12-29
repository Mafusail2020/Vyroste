"""
Seed Knowledge Base categories + sample articles.
Run from backend/: python scripts/seed_knowledge.py

Requires migrations 011, 012 and 027 applied. Categories are upserted every run
(by slug, missing subcategories are added); sample articles are inserted only when none exist yet.
"""
import sys
import os

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from supabase import create_client
from core.config import settings
from app.knowledge import _slugify, _reading_minutes

sb = create_client(settings.supabase_url, settings.supabase_service_key)


def h2(text: str) -> dict:
    return {"type": "heading", "attrs": {"level": 2}, "content": [{"type": "text", "text": text}]}


def p(text: str) -> dict:
    return {"type": "paragraph", "content": [{"type": "text", "text": text}]}


def doc(*nodes: dict) -> dict:
    return {"type": "doc", "content": list(nodes)}


CATEGORIES = [
    {"name": "Сад", "emoji": "🌳", "sort_order": 1,
     "description": "Усе про вирощування плодових дерев: прививки, обрізка, обробки.",
     "subcategories": ["Косточкові", "Семечкові", "Ягідні кущі", "Виноград", "Екзотика", "Добрива", "Хвороби та шкідники"]},
    {"name": "Город", "emoji": "🥕", "sort_order": 2,
     "description": "Овочеві культури: посів, догляд, збір та зберігання врожаю.",
     "subcategories": ["Пасльонові", "Капустяні", "Коренеплоди", "Зелень", "Бобові", "Гарбузові", "Добрива"]},
    {"name": "Теплиця", "emoji": "🏠", "sort_order": 3,
     "description": "Захищений ґрунт: облаштування, мікроклімат, ранній урожай.",
     "subcategories": ["Облаштування", "Опалення", "Полив", "Томати", "Огірки", "Розсада"]},
    {"name": "Хвороби, шкідники, добрива, препарати", "emoji": "🐛", "sort_order": 4,
     "description": "Діагностика, профілактика та лікування рослин органічними методами.",
     "subcategories": ["Грибкові", "Бактеріальні", "Комахи", "Профілактика", "Біопрепарати"]},
    {"name": "Органічне землеробство", "emoji": "♻️", "sort_order": 5,
     "description": "Природне землеробство: компост, сидерати, мульча, сівозміна.",
     "subcategories": ["Компост", "Сидерати", "Мульча", "Біопрепарати", "Сівозміна"]},
    {"name": "Загальні питання", "emoji": "💡", "sort_order": 6,
     "description": "Базові знання для початківців: ґрунт, інструменти, планування.",
     "subcategories": ["Початківцям", "Інструменти", "Ґрунт", "Місячний календар", "Погода"]},
    {"name": "Декоративні дерева та кущі", "emoji": "🌲", "sort_order": 7,
     "description": "Озеленення ділянки: хвойні, живоплоти, формування крони.",
     "subcategories": ["Хвойні", "Живоплоти", "Формування", "Топіарі", "Догляд"]},
    {"name": "Квіти", "emoji": "🌸", "sort_order": 8,
     "description": "Однорічні та багаторічні квіти: посадка, догляд, композиції.",
     "subcategories": ["Однорічні", "Багаторічні", "Цибулинні", "Троянди", "Догляд"]},
    {"name": "Ландшафтний дизайн", "emoji": "🏞️", "sort_order": 9,
     "description": "Планування простору: газон, доріжки, водойми, освітлення.",
     "subcategories": ["Планування", "Газон", "Доріжки", "Водойми", "Освітлення"]},
]

# (category name, title, excerpt, tags, content doc)
ARTICLES = [
    (
        "Город",
        "Як виростити міцну розсаду томатів удома",
        "Покроковий гід: від вибору насіння до загартовування перед висадкою у відкритий ґрунт.",
        ["томати", "розсада"],
        doc(
            p("Міцна розсада — половина успіху майбутнього врожаю. Розберемо ключові етапи."),
            h2("Підготовка насіння"),
            p("Перед посівом насіння замочують у теплій воді на 12 годин, потім протруюють у слабкому розчині марганцівки 20 хвилин. Це підвищує схожість і знищує збудників хвороб."),
            h2("Посів і температура"),
            p("Сійте за 55–65 днів до висадки. Оптимальна температура проростання — +23…+25 °C. Після появи сходів знижуйте до +18 °C на тиждень, щоб розсада не витягувалась."),
            h2("Пікірування"),
            p("У фазі 2 справжніх листків пересадіть сіянці в окремі стаканчики. Заглиблюйте до сім'ядольних листків — утворяться додаткові корені."),
            h2("Загартовування"),
            p("За 10–14 днів до висадки виносьте розсаду на свіже повітря, поступово збільшуючи час. Так рослини легше переживуть пересадку."),
        ),
    ),
    (
        "Хвороби, шкідники, добрива, препарати",
        "Фітофтороз: як розпізнати і зупинити вчасно",
        "Найнебезпечніша хвороба пасльонових. Ознаки, профілактика та органічні методи боротьби.",
        ["хвороби", "томати", "профілактика"],
        doc(
            p("Фітофтороз здатний знищити врожай за лічені дні у вологу погоду. Головне — профілактика."),
            h2("Ознаки"),
            p("Бурі плями на листі та стеблах, білий наліт із нижнього боку листка, тверді темні плями на плодах."),
            h2("Профілактика"),
            p("Не загущуйте посадки, поливайте під корінь зранку, мульчуйте ґрунт. Чергуйте культури — не садіть томати після картоплі."),
            h2("Боротьба"),
            p("За перших ознак обробіть рослини настоєм часнику або біопрепаратами. У запущених випадках застосовують мідьвмісні фунгіциди згідно з інструкцією."),
        ),
    ),
    (
        "Загальні питання",
        "Чому садівники орієнтуються на фази Місяця",
        "Розбираємо, що таке наземні та підземні дні та як це впливає на посів і збір урожаю.",
        ["місяць", "календар"],
        doc(
            p("Місячний календар — давня практика, що структурує роботи на городі за фазами Місяця."),
            h2("Зростаючий Місяць"),
            p("Соки рухаються вгору — сприятливий час для посіву надземних культур: томатів, перцю, зелені, квітів."),
            h2("Спадний Місяць"),
            p("Енергія спрямована до коренів — найкраще садити коренеплоди: моркву, буряк, картоплю, цибулю."),
            h2("Як це працює у Виросте"),
            p("Увімкніть шар «Місяць» у календарі — сприятливі дні підсвічуються автоматично залежно від культури."),
        ),
    ),
    (
        "Органічне землеробство",
        "Мульчування: простий прийом, що економить воду й час",
        "Який матеріал обрати, якої товщини шар та яких помилок уникати.",
        ["мульча", "догляд", "ґрунт"],
        doc(
            p("Мульча зберігає вологу, пригнічує бур'яни й живить ґрунт. Розглянемо практику."),
            h2("Які матеріали"),
            p("Скошена трава, солома, тріска, компост. Для ягід — солома, для дерев — тріска, для овочів — трава чи компост."),
            h2("Товщина шару"),
            p("Оптимально 5–8 см. Тонший шар не стримає бур'яни, товстіший — ускладнить аерацію."),
            h2("Помилки"),
            p("Не вкладайте мульчу впритул до стебла — залиште 5 см, щоб уникнути загнивання кореневої шийки."),
        ),
    ),
]


def main() -> None:
    # Categories — upsert every run so the landing always has the full set.
    cat_id: dict[str, str] = {}
    for c in CATEGORIES:
        row = sb.table("kb_categories").upsert({**c, "slug": _slugify(c["name"])}, on_conflict="slug").execute()
        cid = cat_id[c["name"]] = row.data[0]["id"]
        have = sb.table("kb_subcategories").select("name").eq("category_id", cid).execute().data or []
        names = {r["name"].casefold() for r in have}
        missing = [
            {"category_id": cid, "name": n, "sort_order": i}
            for i, n in enumerate(c["subcategories"]) if n.casefold() not in names
        ]
        if missing:
            sb.table("kb_subcategories").insert(missing).execute()
    print(f"Upserted {len(CATEGORIES)} categories.")

    existing = sb.table("kb_articles").select("id", count="exact").execute()
    if existing.count and existing.count > 0:
        print(f"kb_articles already has {existing.count} rows — skipping articles.")
        return

    payload = []
    for cat, title, excerpt, tags, content in ARTICLES:
        payload.append({
            "category_id": cat_id[cat],
            "category_ids": [cat_id[cat]],
            "title": title,
            "slug": _slugify(title),
            "excerpt": excerpt,
            "content": content,
            "tags": tags,
            "published": True,
            "reading_minutes": _reading_minutes(content),
        })
    res = sb.table("kb_articles").insert(payload).execute()
    print(f"Inserted {len(res.data)} articles:")
    for a in res.data:
        print(f"  /{a['slug']}")


if __name__ == "__main__":
    main()
