"""
Knowledge Base (База знань) — admin-authored wiki.

Mirrors app/blog.py for article CRUD, adds categories, a frost-relative-free
reading-time estimate, related articles, and a Supabase Storage image upload.
Article body is a TipTap doc (JSONB); rendered to HTML on the client.

Topics: an article can be in several categories and subcategories
(`category_ids`, `subcategory_ids`). `category_id` is the main category and is
always the first of `category_ids`.
"""
import re
import uuid

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel

from app.admin import require_admin
from app.auth import get_current_user_optional
from app.deps import get_supabase

router = APIRouter(prefix="/knowledge")

IMAGE_BUCKET = "article-images"
MAX_IMAGE_BYTES = 5 * 1024 * 1024  # 5 MB

# Ukrainian → latin transliteration for slugs.
_UA_MAP = {
    "а": "a", "б": "b", "в": "v", "г": "h", "ґ": "g", "д": "d", "е": "e", "є": "ye",
    "ж": "zh", "з": "z", "и": "y", "і": "i", "ї": "yi", "й": "y", "к": "k", "л": "l",
    "м": "m", "н": "n", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u",
    "ф": "f", "х": "kh", "ц": "ts", "ч": "ch", "ш": "sh", "щ": "shch", "ь": "",
    "ю": "yu", "я": "ya", "'": "",
}


def _slugify(text: str, fallback: str | None = None) -> str:
    text = (text or "").strip().lower()
    out = "".join(_UA_MAP.get(ch, ch) for ch in text)
    out = re.sub(r"[^a-z0-9]+", "-", out).strip("-")
    return out or fallback or uuid.uuid4().hex[:8]


def _collect_text(node: object) -> str:
    """Recursively pull text out of a TipTap JSON node."""
    if isinstance(node, dict):
        parts = [node["text"]] if node.get("type") == "text" and node.get("text") else []
        parts += [_collect_text(c) for c in node.get("content", [])]
        return " ".join(p for p in parts if p)
    if isinstance(node, list):
        return " ".join(_collect_text(n) for n in node)
    return ""


def _reading_minutes(content: object) -> int:
    words = len(_collect_text(content).split())
    return max(1, round(words / 200))


def _unique_slug(sb, base: str, exclude_id: str | None = None, table: str = "kb_articles") -> str:
    """`base`, or `base-2`, `base-3`… when another row already uses it."""
    rows = sb.table(table).select("id,slug").like("slug", f"{base}%").execute().data or []
    taken = {r["slug"] for r in rows if r["id"] != exclude_id}
    slug, n = base, 2
    while slug in taken:
        slug, n = f"{base}-{n}", n + 1
    return slug


def search_articles(rows: list[dict], q: str) -> list[dict]:
    """Rows whose title, excerpt or tags contain every word of `q`. A comma means
    «or»: «томати, перець» finds articles about either.

    Done in Python rather than with a PostgREST or_() filter: commas and
    brackets typed by a visitor are syntax there and made the request fail.
    """
    options = [re.findall(r"\w+", part) for part in re.split(r"[,;]", q.casefold())]
    options = [words for words in options if words]

    def matches(a: dict) -> bool:
        parts = [a.get("title") or "", a.get("excerpt") or "", *(a.get("tags") or [])]
        haystack = "\n".join(parts).casefold()
        return any(all(w in haystack for w in words) for words in options)

    return [a for a in rows if matches(a)]


# ── Topics ──────────────────────────────────────────────────────────────────
def _category_ids(article: dict) -> list[str]:
    """Categories the article is in, main one first."""
    main, ids = article.get("category_id"), article.get("category_ids") or []
    if not main:
        return []
    # Rows saved before migration 027 (or by the code before it) have only the main one.
    return ids if main in ids else [main]


def _subcategories(sb) -> list[dict]:
    rows = (
        sb.table("kb_subcategories").select("id,category_id,name,sort_order")
        .order("sort_order").execute().data or []
    )
    for r in rows:
        r["slug"] = _slugify(r["name"], fallback=r["id"][:8])
    return rows


def _topics_to_save(sb, category_ids: list[str], subcategory_ids: list[str]) -> dict:
    """Article columns for the chosen topics. Unknown ids are dropped, and so are
    subcategories whose category isn't chosen."""
    known = {c["id"] for c in sb.table("kb_categories").select("id").execute().data or []}
    cats = [c for c in dict.fromkeys(category_ids) if c in known]
    parent = {s["id"]: s["category_id"] for s in _subcategories(sb)}
    subs = [s for s in dict.fromkeys(subcategory_ids) if parent.get(s) in cats]
    return {
        "category_id": cats[0] if cats else None,
        "category_ids": cats,
        "subcategory_ids": subs,
    }


def _related(article: dict, others: list[dict], limit: int = 4) -> list[dict]:
    """The closest articles: shared subcategories weigh most, then tags, then categories."""
    def topics(a: dict) -> tuple[set, set, set]:
        return (
            set(a.get("subcategory_ids") or []),
            {t.casefold() for t in a.get("tags") or []},
            set(_category_ids(a)),
        )

    subs, tags, cats = topics(article)

    def score(other: dict) -> int:
        o_subs, o_tags, o_cats = topics(other)
        return 3 * len(subs & o_subs) + 2 * len(tags & o_tags) + len(cats & o_cats)

    scored = [(score(o), o) for o in others if o["id"] != article["id"]]
    scored = sorted((x for x in scored if x[0]), key=lambda x: (-x[0], -(x[1].get("views") or 0)))
    fields = ("id", "title", "slug", "excerpt", "cover_image", "reading_minutes")
    return [{f: o.get(f) for f in fields} for _, o in scored[:limit]]


# ── Schemas ─────────────────────────────────────────────────────────────────
class CategoryCreate(BaseModel):
    name: str
    emoji: str | None = None
    description: str | None = None
    subcategories: list[str] = []


class SubcategoryIn(BaseModel):
    id: str | None = None         # none = a new one
    name: str


class CategoryUpdate(BaseModel):
    name: str | None = None
    emoji: str | None = None
    description: str | None = None
    subs: list[SubcategoryIn] | None = None   # the full list, in order; missing ones are deleted


class IdList(BaseModel):
    ids: list[str]


class ArticleCreate(BaseModel):
    category_id: str | None = None            # used only when category_ids isn't sent
    category_ids: list[str] | None = None
    subcategory_ids: list[str] = []
    title: str
    slug: str | None = None
    excerpt: str | None = None
    seo_description: str | None = None        # for Google; empty = the excerpt is used
    content: dict = {}            # TipTap doc JSON
    cover_image: str | None = None
    tags: list[str] = []
    author: str = "Виросте"
    published: bool = False


class ArticleUpdate(BaseModel):
    category_id: str | None = None
    category_ids: list[str] | None = None
    subcategory_ids: list[str] | None = None
    title: str | None = None
    slug: str | None = None
    excerpt: str | None = None
    seo_description: str | None = None
    content: dict | None = None
    cover_image: str | None = None
    tags: list[str] | None = None
    author: str | None = None
    published: bool | None = None


# Optional article fields the editor can empty by sending null.
CLEARABLE_FIELDS = {"excerpt", "seo_description", "cover_image"}
TOPIC_FIELDS = ("category_id", "category_ids", "subcategory_ids")

CARD_FIELDS = (
    "id,title,slug,excerpt,cover_image,tags,category_id,category_ids,subcategory_ids,"
    "views,reading_minutes,created_at"
)


# ── Public: categories ──────────────────────────────────────────────────────
@router.get("/categories")
def list_categories(current_user: dict | None = Depends(get_current_user_optional)):
    """Categories with their subcategories (`subs`) and published-article counts.

    When authenticated, also returns `read_count` per category (distinct
    published articles the caller has opened) so the card progress bar can fill.
    An article in several categories counts in each of them.
    """
    sb = get_supabase()
    cats = (
        sb.table("kb_categories").select("*")
        .order("sort_order").order("created_at").execute().data or []
    )
    subs = _subcategories(sb)
    arts = (
        sb.table("kb_articles").select("id,category_id,category_ids,subcategory_ids")
        .eq("published", True).execute().data or []
    )
    read_ids: set[str] = set()
    if current_user:
        reads = (
            sb.table("kb_article_reads").select("article_id")
            .eq("user_id", current_user["id"]).execute().data or []
        )
        read_ids = {r["article_id"] for r in reads}

    for c in cats:
        inside = [a for a in arts if c["id"] in _category_ids(a)]
        c["article_count"] = len(inside)
        c["read_count"] = sum(a["id"] in read_ids for a in inside)
        c["subs"] = [
            {
                "id": s["id"], "name": s["name"], "slug": s["slug"],
                "article_count": sum(s["id"] in (a.get("subcategory_ids") or []) for a in inside),
            }
            for s in subs if s["category_id"] == c["id"]
        ]
        c["subcategories"] = [s["name"] for s in c["subs"]]
    return cats


# ── Public: articles ────────────────────────────────────────────────────────
@router.get("/articles")
def list_articles(
    category: str | None = None,   # category slug
    sub: str | None = None,        # subcategory slug, unique only within its category
    q: str | None = None,
    tag: str | None = None,
    sort: str = "created_at",
):
    sb = get_supabase()
    rows = (
        sb.table("kb_articles").select(CARD_FIELDS).eq("published", True)
        .order("views" if sort == "views" else "created_at", desc=True)
        .execute().data or []
    )
    for a in rows:
        a["category_ids"] = _category_ids(a)
    cat_id = None
    if category:
        cat = sb.table("kb_categories").select("id").eq("slug", category).limit(1).execute().data
        if not cat:
            return []
        cat_id = cat[0]["id"]
        rows = [a for a in rows if cat_id in a["category_ids"]]
    if sub:
        wanted_subs = {
            s["id"] for s in _subcategories(sb)
            if s["slug"] == sub and cat_id in (None, s["category_id"])
        }
        rows = [a for a in rows if wanted_subs & set(a.get("subcategory_ids") or [])]
    if tag and tag.strip():
        wanted = tag.strip().casefold()
        rows = [a for a in rows if any(t.casefold() == wanted for t in a.get("tags") or [])]
    if q and q.strip():
        rows = search_articles(rows, q)
    return rows


@router.get("/articles/{slug_or_id}")
def get_article(slug_or_id: str):
    sb = get_supabase()
    col = "id" if re.fullmatch(r"[0-9a-fA-F-]{36}", slug_or_id) else "slug"
    r = (
        sb.table("kb_articles").select("*")
        .eq(col, slug_or_id).eq("published", True).limit(1).execute()
    )
    if not r.data:
        raise HTTPException(404, "Article not found")
    article = r.data[0]
    article["category_ids"] = _category_ids(article)
    others = sb.table("kb_articles").select(CARD_FIELDS).eq("published", True).execute().data or []
    article["related"] = _related(article, others)
    return article


@router.post("/articles/{article_id}/read")
def mark_read(
    article_id: str,
    current_user: dict | None = Depends(get_current_user_optional),
):
    """Record that the caller opened an article.

    For authenticated users this is idempotent: the global `views` counter is
    bumped only the first time a given user opens the article (no more
    double-counting on revisit or React StrictMode double-mount), and a row in
    kb_article_reads feeds the per-category progress bar. Anonymous callers just
    bump the global counter.
    """
    sb = get_supabase()
    r = sb.table("kb_articles").select("views").eq("id", article_id).limit(1).execute()
    if not r.data:
        raise HTTPException(404)

    first_time = True
    if current_user:
        existing = (
            sb.table("kb_article_reads")
            .select("id")
            .eq("user_id", current_user["id"])
            .eq("article_id", article_id)
            .limit(1)
            .execute()
        )
        if existing.data:
            first_time = False
        else:
            sb.table("kb_article_reads").insert(
                {"user_id": current_user["id"], "article_id": article_id}
            ).execute()

    views = r.data[0].get("views") or 0
    if first_time:
        views += 1
        sb.table("kb_articles").update({"views": views}).eq("id", article_id).execute()
    return {"views": views}


# ── Admin: categories ───────────────────────────────────────────────────────
def _save_subcategories(sb, category_id: str, wanted: list[SubcategoryIn]) -> list[str]:
    """Make the category's subcategories match `wanted` (names, order, deletions).
    Returns the saved names."""
    have = sb.table("kb_subcategories").select("id").eq("category_id", category_id).execute().data or []
    left = {r["id"] for r in have}
    rows: list[dict] = []
    seen: set[str] = set()
    for s in wanted:
        name = " ".join(s.name.split())
        if not name or name.casefold() in seen:
            continue
        seen.add(name.casefold())
        if s.id in left:
            left.remove(s.id)
            sub_id = s.id
        else:
            sub_id = str(uuid.uuid4())
        rows.append({"id": sub_id, "category_id": category_id, "name": name, "sort_order": len(rows)})
    if left:
        sb.table("kb_subcategories").delete().in_("id", list(left)).execute()
    if rows:
        sb.table("kb_subcategories").upsert(rows).execute()
    return [r["name"] for r in rows]


@router.post("/categories", dependencies=[Depends(require_admin)])
def create_category(body: CategoryCreate):
    sb = get_supabase()
    name = body.name.strip()
    if not name:
        raise HTTPException(400, "Name is required")
    last = sb.table("kb_categories").select("sort_order").order("sort_order", desc=True).limit(1).execute().data
    cat = sb.table("kb_categories").insert({
        "name": name,
        "slug": _unique_slug(sb, _slugify(name), table="kb_categories"),
        "emoji": body.emoji,
        "description": body.description,
        "sort_order": (last[0]["sort_order"] or 0) + 1 if last else 0,
    }).execute().data[0]
    names = _save_subcategories(sb, cat["id"], [SubcategoryIn(name=n) for n in body.subcategories])
    if names:
        sb.table("kb_categories").update({"subcategories": names}).eq("id", cat["id"]).execute()
    return {**cat, "subcategories": names}


@router.put("/categories/order", dependencies=[Depends(require_admin)])
def reorder_categories(body: IdList):
    """Set the category order to the given id list."""
    sb = get_supabase()
    cats = sb.table("kb_categories").select("id,sort_order").execute().data or []
    current = {c["id"]: c["sort_order"] for c in cats}
    for n, cid in enumerate(i for i in dict.fromkeys(body.ids) if i in current):
        if current[cid] != n:
            sb.table("kb_categories").update({"sort_order": n}).eq("id", cid).execute()
    return {"ok": True}


@router.patch("/categories/{category_id}", dependencies=[Depends(require_admin)])
def update_category(category_id: str, body: CategoryUpdate):
    """The slug stays when the name changes, so links to the category keep working."""
    sb = get_supabase()
    data = body.model_dump(exclude_unset=True, exclude={"subs"})
    if "name" in data:
        data["name"] = (data["name"] or "").strip()
        if not data["name"]:
            raise HTTPException(400, "Name is required")
    if not sb.table("kb_categories").select("id").eq("id", category_id).limit(1).execute().data:
        raise HTTPException(404)
    if body.subs is not None:
        # The old list of names is kept in step: migration 027 fills the table from it.
        data["subcategories"] = _save_subcategories(sb, category_id, body.subs)
    if not data:
        raise HTTPException(400, "Nothing to update")
    return sb.table("kb_categories").update(data).eq("id", category_id).execute().data[0]


@router.delete("/categories/{category_id}", dependencies=[Depends(require_admin)])
def delete_category(category_id: str, move_to: str | None = None):
    """Delete a category. Its articles go to `move_to` (into the subcategory of
    the same name, if there is one) and keep their other topics. Without
    `move_to` they only lose this category."""
    sb = get_supabase()
    if move_to:
        target = sb.table("kb_categories").select("id").eq("id", move_to).limit(1).execute().data
        if not target or move_to == category_id:
            raise HTTPException(400, "Choose another category for the articles")

    subs = _subcategories(sb)
    gone = {s["id"]: s["name"].casefold() for s in subs if s["category_id"] == category_id}
    same_name = {s["name"].casefold(): s["id"] for s in subs if s["category_id"] == move_to}

    # Articles that end up with the same topics are saved in one request.
    groups: dict[tuple, list[str]] = {}
    arts = sb.table("kb_articles").select("id,category_id,category_ids,subcategory_ids").execute().data or []
    for a in arts:
        cats = _category_ids(a)
        if category_id not in cats:
            continue
        new_cats = [move_to if c == category_id else c for c in cats]
        new_subs = [same_name.get(gone[s]) if s in gone else s for s in a.get("subcategory_ids") or []]
        key = tuple(tuple(dict.fromkeys(x for x in ids if x)) for ids in (new_cats, new_subs))
        groups.setdefault(key, []).append(a["id"])
    for (new_cats, new_subs), ids in groups.items():
        sb.table("kb_articles").update({
            "category_id": new_cats[0] if new_cats else None,
            "category_ids": list(new_cats),
            "subcategory_ids": list(new_subs),
        }).in_("id", ids).execute()

    sb.table("kb_categories").delete().eq("id", category_id).execute()
    return {"ok": True, "moved": sum(len(ids) for ids in groups.values())}


# ── Admin: articles ─────────────────────────────────────────────────────────
@router.get("/admin/articles", dependencies=[Depends(require_admin)])
def admin_list_articles():
    rows = (
        get_supabase().table("kb_articles").select("*")
        .order("created_at", desc=True).execute().data or []
    )
    for a in rows:
        a["category_ids"] = _category_ids(a)
    return rows


@router.post("/articles", dependencies=[Depends(require_admin)])
def create_article(body: ArticleCreate):
    sb = get_supabase()
    data = body.model_dump()
    cats = body.category_ids if body.category_ids is not None else [body.category_id]
    data.update(_topics_to_save(sb, cats, body.subcategory_ids))
    data["slug"] = _unique_slug(sb, _slugify(body.slug or body.title))
    data["reading_minutes"] = _reading_minutes(body.content)
    return sb.table("kb_articles").insert(data).execute().data[0]


@router.patch("/articles/{article_id}", dependencies=[Depends(require_admin)])
def update_article(article_id: str, body: ArticleUpdate):
    sb = get_supabase()
    sent = body.model_dump(exclude_unset=True)
    topics = {k: sent.pop(k) for k in TOPIC_FIELDS if k in sent}
    # null clears an optional field; for the rest it means «leave as is».
    data = {k: v for k, v in sent.items() if v is not None or k in CLEARABLE_FIELDS}
    if not data and not topics:
        raise HTTPException(400, "Nothing to update")
    found = (
        sb.table("kb_articles")
        .select("title,published,views,category_id,category_ids,subcategory_ids")
        .eq("id", article_id).limit(1).execute().data
    )
    if not found:
        raise HTTPException(404)
    cur = found[0]

    if topics:
        cats = _category_ids(cur)
        if topics.get("category_ids") is not None:
            cats = topics["category_ids"]
        elif "category_id" in topics and topics["category_id"] not in cats:
            # Admin tabs opened before articles could have several categories send just one.
            cats = [topics["category_id"]]
        subs = topics.get("subcategory_ids")
        if subs is None:
            subs = cur.get("subcategory_ids") or []
        data.update(_topics_to_save(sb, cats, subs))

    if data.get("slug"):
        data["slug"] = _unique_slug(sb, _slugify(data["slug"]), exclude_id=article_id)
    elif "title" in data:
        # The URL follows the title only while nobody could have opened or
        # linked the article. After that it is frozen, so links keep working.
        never_public = not cur["published"] and not cur["views"]
        if never_public and data["title"] != cur["title"]:
            data["slug"] = _unique_slug(sb, _slugify(data["title"]), exclude_id=article_id)
    if "content" in data:
        data["reading_minutes"] = _reading_minutes(data["content"])
    r = sb.table("kb_articles").update(data).eq("id", article_id).execute()
    if not r.data:
        raise HTTPException(404)
    return r.data[0]


@router.delete("/articles/{article_id}", dependencies=[Depends(require_admin)])
def delete_article(article_id: str):
    get_supabase().table("kb_articles").delete().eq("id", article_id).execute()
    return {"ok": True}


# ── Admin: image upload → Supabase Storage ──────────────────────────────────
@router.post("/upload", dependencies=[Depends(require_admin)])
async def upload_image(file: UploadFile = File(...)):
    if not (file.content_type or "").startswith("image/"):
        raise HTTPException(400, "Only image uploads are allowed")
    blob = await file.read()
    if len(blob) > MAX_IMAGE_BYTES:
        raise HTTPException(400, "Image too large (max 5 MB)")

    ext = (file.filename or "img").rsplit(".", 1)[-1].lower()
    path = f"{uuid.uuid4().hex}.{ext}"
    sb = get_supabase()
    try:
        sb.storage.from_(IMAGE_BUCKET).upload(
            path, blob, {"content-type": file.content_type, "upsert": "false"}
        )
    except Exception as e:
        raise HTTPException(500, f"Upload failed: {e}")
    return {"url": sb.storage.from_(IMAGE_BUCKET).get_public_url(path)}
