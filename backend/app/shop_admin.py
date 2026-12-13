"""Admin shop — product management + order management (require_admin).
Public endpoints live in app/shop.py; shared helpers in app/shop_common.py.

Every route here is admin-only (router-level `require_admin` dependency).
Runtime uses the Supabase service key, so RLS is bypassed — admins see
unpublished products and every order.
"""
import re
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile
from pydantic import BaseModel, Field, field_validator

from app.admin import require_admin
from app.deps import get_supabase
from app.shop_common import (
    IMAGE_BUCKET,
    ORDER_STATUSES,
    PRODUCT_FIELDS,
    TASTES,
    UNITS,
    attach_items,
    fetch_order,
    norm_product,
    notify_back_in_stock,
    send_async,
    send_shipping_email,
)

router = APIRouter(
    prefix="/shop/admin",
    tags=["shop-admin"],
    dependencies=[Depends(require_admin)],
)

MAX_IMAGE_BYTES = 5 * 1024 * 1024  # 5 MB
MAX_PRICE = 99_999_999.99          # numeric(10,2)
MAX_TITLE = 200
MAX_DESCRIPTION = 5000
MAX_TAGS = 20
MAX_TAG_LEN = 40
MAX_PHOTOS = 12
MAX_TTN = 64
MAX_VARIANT_LABEL = 60
MAX_ATTRIBUTE = 40
MAX_NOTE = 2000
ORDERS_LIMIT = 500

_IMAGE_EXT_BY_TYPE = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/avif": "avif",
    "image/heic": "heic",
    "image/heif": "heif",
}


# ── Helpers ─────────────────────────────────────────────────────────────────

def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _valid_uuid(value: str) -> bool:
    try:
        uuid.UUID(str(value))
        return True
    except (ValueError, TypeError):
        return False


def _require_uuid(value: str, what: str) -> str:
    """Malformed ids would make Postgres error out (500) — treat as not found."""
    if not _valid_uuid(value):
        raise HTTPException(404, f"{what} not found")
    return value


def _search_term(q: str | None) -> str:
    """Strip characters with special meaning in PostgREST filters
    (`%`/`*` wildcards, `,()` in or= lists, quotes/backslash)."""
    term = re.sub(r'[%*,()"\\:]', " ", q or "")
    return " ".join(term.split())[:100]


def _clean_tags(tags: list[str]) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    for t in tags:
        t = " ".join(str(t).split())[:MAX_TAG_LEN]
        key = t.lower()
        if t and key not in seen:
            seen.add(key)
            out.append(t)
    return out[:MAX_TAGS]


def _clean_photos(photos: list[str]) -> list[str]:
    out: list[str] = []
    for p in photos:
        p = str(p).strip()
        if p and p not in out:
            out.append(p)
    return out[:MAX_PHOTOS]


def _ensure_category(sb, category_id: str | None) -> None:
    if category_id is None:
        return
    res = sb.table("shop_categories").select("id").eq("id", category_id).maybe_single().execute()
    if not (res and res.data):
        raise HTTPException(422, "Категорію не знайдено")


def _ensure_group(sb, group_id: str | None) -> None:
    if group_id is None:
        return
    res = sb.table("shop_variant_groups").select("id").eq("id", group_id).maybe_single().execute()
    if not (res and res.data):
        raise HTTPException(422, "Групу варіантів не знайдено")


# ── Schemas ─────────────────────────────────────────────────────────────────

class _ProductValidators(BaseModel):
    @field_validator("title", check_fields=False)
    @classmethod
    def _title(cls, v):
        if v is None:
            return v
        v = " ".join(v.split())
        if not v:
            raise ValueError("Назва не може бути порожньою")
        return v[:MAX_TITLE]

    @field_validator("description", check_fields=False)
    @classmethod
    def _description(cls, v):
        return v.strip()[:MAX_DESCRIPTION] if v is not None else v

    @field_validator("unit", check_fields=False)
    @classmethod
    def _unit(cls, v):
        if v is not None and v not in UNITS:
            raise ValueError(f"Одиниця має бути однією з: {', '.join(UNITS)}")
        return v

    @field_validator("category_id", check_fields=False, mode="before")
    @classmethod
    def _category(cls, v):
        if v is None or (isinstance(v, str) and not v.strip()):
            return None
        if not _valid_uuid(v):
            raise ValueError("Некоректна категорія")
        return str(v)

    @field_validator("price", check_fields=False)
    @classmethod
    def _price(cls, v):
        return round(v, 2) if v is not None else v

    @field_validator("tags", check_fields=False)
    @classmethod
    def _tags(cls, v):
        return _clean_tags(v) if v is not None else v

    @field_validator("variant_group", check_fields=False, mode="before")
    @classmethod
    def _variant_group(cls, v):
        if v is None or (isinstance(v, str) and not v.strip()):
            return None
        if not _valid_uuid(v):
            raise ValueError("Некоректна група варіантів")
        return str(v)

    @field_validator("variant_label", check_fields=False)
    @classmethod
    def _variant_label(cls, v):
        return " ".join(v.split())[:MAX_VARIANT_LABEL] if v is not None else v

    @field_validator("taste", check_fields=False)
    @classmethod
    def _taste(cls, v):
        """Keep known keys with values 1..5; 0/None means «not set» and is dropped."""
        if v is None:
            return v
        out = {}
        for k, val in v.items():
            if k not in TASTES:
                raise ValueError(f"Невідомий смак: {k}")
            if val in (None, 0):
                continue
            if not isinstance(val, int) or isinstance(val, bool) or not 1 <= val <= 5:
                raise ValueError("Смак оцінюється від 1 до 5")
            out[k] = val
        return out

    @field_validator("photos", check_fields=False)
    @classmethod
    def _photos(cls, v):
        return _clean_photos(v) if v is not None else v


class ProductCreate(_ProductValidators):
    title: str
    description: str = ""
    price: float = Field(ge=0, le=MAX_PRICE)
    unit: str = "шт"
    category_id: str | None = None
    photos: list[str] = []
    tags: list[str] = []
    in_stock: bool = True
    is_published: bool = False
    taste: dict[str, int | None] = {}
    variant_group: str | None = None
    variant_label: str = ""


class ProductUpdate(_ProductValidators):
    title: str | None = None
    description: str | None = None
    price: float | None = Field(default=None, ge=0, le=MAX_PRICE)
    unit: str | None = None
    category_id: str | None = None
    photos: list[str] | None = None
    tags: list[str] | None = None
    in_stock: bool | None = None
    is_published: bool | None = None
    taste: dict[str, int | None] | None = None
    variant_group: str | None = None
    variant_label: str | None = None


class OrderUpdate(BaseModel):
    status: str | None = None
    ttn: str | None = None
    admin_note: str | None = None

    @field_validator("status")
    @classmethod
    def _status(cls, v):
        if v is not None and v not in ORDER_STATUSES:
            raise ValueError(f"Статус має бути одним з: {', '.join(ORDER_STATUSES)}")
        return v

    @field_validator("ttn")
    @classmethod
    def _ttn(cls, v):
        return " ".join(v.split())[:MAX_TTN] if v is not None else v

    @field_validator("admin_note")
    @classmethod
    def _note(cls, v):
        return v.strip()[:MAX_NOTE] if v is not None else v


# ── Products ────────────────────────────────────────────────────────────────

@router.get("/products")
def list_products(q: str | None = None, category_id: str | None = None):
    """All products (incl. unpublished), newest first.
    `category_id=none` → products without a category."""
    sb = get_supabase()
    query = sb.table("shop_products").select(PRODUCT_FIELDS).order("created_at", desc=True)
    term = _search_term(q)
    if term:
        query = query.ilike("title", f"%{term}%")
    if category_id:
        if category_id == "none":
            query = query.is_("category_id", "null")
        elif _valid_uuid(category_id):
            query = query.eq("category_id", category_id)
        else:
            return []
    rows = query.execute().data or []
    return [norm_product(p) for p in rows]


@router.post("/products", status_code=201)
def create_product(body: ProductCreate):
    sb = get_supabase()
    _ensure_category(sb, body.category_id)
    _ensure_group(sb, body.variant_group)
    data = body.model_dump()
    # Optional columns (migrations 021/022) only when used, so creating
    # products keeps working before those migrations are applied.
    for k, empty in (("taste", {}), ("variant_group", None), ("variant_label", "")):
        if data.get(k) == empty:
            data.pop(k)
    r = sb.table("shop_products").insert(data).execute()
    if not r.data:
        raise HTTPException(500, "Не вдалося створити товар")
    return norm_product(r.data[0])


@router.patch("/products/{product_id}")
def update_product(product_id: str, body: ProductUpdate):
    _require_uuid(product_id, "Product")
    sb = get_supabase()

    # category_id: null is meaningful (clear category); for every other
    # (NOT NULL) column an explicit null just means "leave unchanged".
    data = {
        k: v for k, v in body.model_dump(exclude_unset=True).items()
        if v is not None or k in ("category_id", "variant_group")
    }
    if not data:
        raise HTTPException(400, "Nothing to update")
    if "category_id" in data:
        _ensure_category(sb, data["category_id"])
    if "variant_group" in data:
        _ensure_group(sb, data["variant_group"])

    old_res = (
        sb.table("shop_products").select("id,in_stock,is_published")
        .eq("id", product_id).maybe_single().execute()
    )
    old = old_res.data if old_res else None
    if not old:
        raise HTTPException(404, "Product not found")

    data["updated_at"] = _now()
    r = sb.table("shop_products").update(data).eq("id", product_id).execute()
    if not r.data:
        raise HTTPException(404, "Product not found")
    product = norm_product(r.data[0])

    # «Повідомити, коли з'явиться»: fire when the product becomes buyable
    # (in stock AND published) and it was not before — covers both
    # out-of-stock → in-stock and re-publishing an item restocked while hidden.
    was_available = bool(old.get("in_stock")) and bool(old.get("is_published"))
    if product["in_stock"] and product["is_published"] and not was_available:
        send_async(notify_back_in_stock, product_id)
    return product


@router.delete("/products/{product_id}", status_code=204)
def delete_product(product_id: str):
    _require_uuid(product_id, "Product")
    r = get_supabase().table("shop_products").delete().eq("id", product_id).execute()
    if not r.data:
        raise HTTPException(404, "Product not found")
    return Response(status_code=204)


UPLOAD_FOLDERS = {"products", "banners"}


@router.post("/upload")
async def upload_image(file: UploadFile = File(...), folder: str = Query("products")):
    if folder not in UPLOAD_FOLDERS:
        raise HTTPException(400, "Unknown folder")
    content_type = (file.content_type or "").lower()
    if not content_type.startswith("image/"):
        raise HTTPException(400, "Можна завантажувати лише зображення")
    blob = await file.read()
    if not blob:
        raise HTTPException(400, "Порожній файл")
    if len(blob) > MAX_IMAGE_BYTES:
        raise HTTPException(400, "Фото завелике (максимум 5 МБ)")

    ext = (file.filename or "").rsplit(".", 1)[-1].lower() if "." in (file.filename or "") else ""
    if not re.fullmatch(r"[a-z0-9]{2,5}", ext):
        ext = _IMAGE_EXT_BY_TYPE.get(content_type, "jpg")
    path = f"{folder}/{uuid.uuid4().hex}.{ext}"

    sb = get_supabase()
    try:
        sb.storage.from_(IMAGE_BUCKET).upload(
            path, blob, {"content-type": content_type, "upsert": "false"}
        )
    except Exception as e:
        raise HTTPException(500, f"Upload failed: {e}")
    return {"url": sb.storage.from_(IMAGE_BUCKET).get_public_url(path)}


# ── Categories + start-view intro (banner, description) ────────────────────

MAX_CATEGORY_NAME = 60
MAX_CATEGORY_DESCRIPTION = 1500


def _clean_banner(v):
    if v is None:
        return None
    v = v.strip()
    if not v:
        return None
    if not v.startswith("https://") or len(v) > 1000:
        raise ValueError("Некоректне посилання на фото")
    return v


def _clean_text(v, limit: int):
    if v is None:
        return v
    v = v.strip()
    if len(v) > limit:
        raise ValueError(f"Текст задовгий (максимум {limit} символів)")
    return v


class CategoryUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=MAX_CATEGORY_NAME)
    description: str | None = None
    banner_image: str | None = None

    @field_validator("name")
    @classmethod
    def _n(cls, v):
        if v is None:
            return v
        v = " ".join(v.split())
        if not v:
            raise ValueError("Вкажіть назву категорії")
        return v

    @field_validator("description")
    @classmethod
    def _d(cls, v):
        return _clean_text(v, MAX_CATEGORY_DESCRIPTION)

    @field_validator("banner_image")
    @classmethod
    def _b(cls, v):
        return _clean_banner(v)


class IntroUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=MAX_CATEGORY_NAME)
    description: str | None = None
    banner_image: str | None = None

    @field_validator("title")
    @classmethod
    def _t(cls, v):
        if v is None:
            return v
        v = " ".join(v.split())
        if not v:
            raise ValueError("Вкажіть заголовок")
        return v

    @field_validator("description")
    @classmethod
    def _d(cls, v):
        return _clean_text(v, MAX_CATEGORY_DESCRIPTION)

    @field_validator("banner_image")
    @classmethod
    def _b(cls, v):
        return _clean_banner(v)


@router.get("/categories")
def admin_categories():
    """Every category (with its product count, published or not) + the start-view intro."""
    sb = get_supabase()
    cats = sb.table("shop_categories").select("*").order("sort_order").execute().data or []
    rows = sb.table("shop_products").select("category_id").execute().data or []
    for c in cats:
        c.setdefault("banner_image", None)
        c.setdefault("description", "")
        c["product_count"] = sum(1 for r in rows if r["category_id"] == c["id"])
    try:
        res = sb.table("shop_settings").select("*").eq("id", 1).maybe_single().execute()
        intro = res.data if res and res.data else None
    except Exception:
        intro = None   # migration 024 not applied yet
    return {"categories": cats, "intro": intro}


@router.patch("/categories/{category_id}")
def update_category(category_id: str, body: CategoryUpdate):
    _require_uuid(category_id, "Category")
    data = body.model_dump(exclude_unset=True)
    if "name" in data and data["name"] is None:
        del data["name"]
    if "description" in data and data["description"] is None:
        data["description"] = ""
    if not data:
        raise HTTPException(400, "Nothing to update")
    r = get_supabase().table("shop_categories").update(data).eq("id", category_id).execute()
    if not r.data:
        raise HTTPException(404, "Category not found")
    return r.data[0]


@router.put("/intro")
def update_intro(body: IntroUpdate):
    data = body.model_dump(exclude_unset=True)
    if "title" in data and data["title"] is None:
        del data["title"]
    if "description" in data and data["description"] is None:
        data["description"] = ""
    r = get_supabase().table("shop_settings").upsert({"id": 1, **data, "updated_at": _now()}).execute()
    return r.data[0] if r.data else {"id": 1, **data}


# ── Variant groups ──────────────────────────────────────────────────────────

class GroupBody(BaseModel):
    attribute: str = Field(default="Варіант", min_length=1, max_length=MAX_ATTRIBUTE)

    @field_validator("attribute")
    @classmethod
    def _attr(cls, v: str) -> str:
        v = " ".join(v.split())
        if not v:
            raise ValueError("Вкажіть назву характеристики, напр. «Об'єм»")
        return v


@router.get("/variant-groups")
def list_variant_groups():
    """Groups that contain at least one product, with their members."""
    sb = get_supabase()
    groups = sb.table("shop_variant_groups").select("*").order("created_at").execute().data or []
    members = (
        sb.table("shop_products").select("id,title,variant_label,variant_group")
        .not_.is_("variant_group", "null").execute().data or []
    )
    by_group: dict[str, list] = {}
    for m in members:
        by_group.setdefault(m["variant_group"], []).append(
            {"id": m["id"], "title": m["title"], "variant_label": m.get("variant_label") or ""})
    return [{**g, "products": by_group[g["id"]]} for g in groups if g["id"] in by_group]


@router.post("/variant-groups", status_code=201)
def create_variant_group(body: GroupBody):
    r = get_supabase().table("shop_variant_groups").insert({"attribute": body.attribute}).execute()
    if not r.data:
        raise HTTPException(500, "Не вдалося створити групу")
    return r.data[0]


@router.patch("/variant-groups/{group_id}")
def rename_variant_group(group_id: str, body: GroupBody):
    _require_uuid(group_id, "Group")
    r = get_supabase().table("shop_variant_groups").update({"attribute": body.attribute}).eq("id", group_id).execute()
    if not r.data:
        raise HTTPException(404, "Group not found")
    return r.data[0]


class VariantCopyBody(BaseModel):
    """Used only when the source product is not in a group yet."""
    attribute: str = Field(default="Варіант", min_length=1, max_length=MAX_ATTRIBUTE)


@router.post("/products/{product_id}/variant", status_code=201)
def create_variant_copy(product_id: str, body: VariantCopyBody = VariantCopyBody()):
    """«Створити варіант»: put the product in a group (creating one if needed) and
    add a hidden copy to the same group for the admin to adjust (label, price, photos)."""
    _require_uuid(product_id, "Product")
    sb = get_supabase()
    res = sb.table("shop_products").select(PRODUCT_FIELDS).eq("id", product_id).maybe_single().execute()
    src = res.data if res else None
    if not src:
        raise HTTPException(404, "Product not found")

    group = src.get("variant_group")
    if not group:
        g = sb.table("shop_variant_groups").insert({"attribute": " ".join(body.attribute.split()) or "Варіант"}).execute()
        group = g.data[0]["id"]
        sb.table("shop_products").update({"variant_group": group, "updated_at": _now()}).eq("id", product_id).execute()

    copy = {k: src.get(k) for k in (
        "category_id", "title", "description", "price", "unit", "photos", "tags", "in_stock", "taste")}
    copy.update({"variant_group": group, "variant_label": "", "is_published": False})
    r = sb.table("shop_products").insert(copy).execute()
    if not r.data:
        raise HTTPException(500, "Не вдалося створити варіант")
    return norm_product(r.data[0])


# ── Showcase («Вітрина») ────────────────────────────────────────────────────

MAX_SECTION_TITLE = 60
MAX_SECTION_ITEMS = 40


class SectionCreate(BaseModel):
    title: str = Field(min_length=1, max_length=MAX_SECTION_TITLE)

    @field_validator("title")
    @classmethod
    def _t(cls, v: str) -> str:
        v = " ".join(v.split())
        if not v:
            raise ValueError("Вкажіть назву розділу")
        return v


class SectionUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=MAX_SECTION_TITLE)
    is_visible: bool | None = None

    @field_validator("title")
    @classmethod
    def _t(cls, v):
        if v is None:
            return v
        v = " ".join(v.split())
        if not v:
            raise ValueError("Вкажіть назву розділу")
        return v


class IdList(BaseModel):
    ids: list[str] = Field(max_length=500)


def _showcase_section(sb, section_id: str) -> dict:
    _require_uuid(section_id, "Section")
    res = sb.table("shop_showcase_sections").select("*").eq("id", section_id).maybe_single().execute()
    if not (res and res.data):
        raise HTTPException(404, "Section not found")
    return res.data


@router.get("/showcase")
def admin_showcase():
    """All sections (hidden too) in order, each with its items' product info."""
    sb = get_supabase()
    sections = sb.table("shop_showcase_sections").select("*").order("sort_order").order("created_at").execute().data or []
    items = sb.table("shop_showcase_items").select("*").order("sort_order").execute().data or []
    ids = list({i["product_id"] for i in items})
    prods = {}
    if ids:
        rows = sb.table("shop_products").select("id,title,variant_label,photos,price,is_published,in_stock").in_("id", ids).execute().data or []
        prods = {p["id"]: p for p in rows}
    for sec in sections:
        sec["items"] = [
            {**prods[i["product_id"]], "price": float(prods[i["product_id"]]["price"] or 0)}
            for i in items if i["section_id"] == sec["id"] and i["product_id"] in prods
        ]
    return sections


@router.post("/showcase", status_code=201)
def create_section(body: SectionCreate):
    sb = get_supabase()
    last = sb.table("shop_showcase_sections").select("sort_order").order("sort_order", desc=True).limit(1).execute().data
    order = (last[0]["sort_order"] + 10) if last else 10
    r = sb.table("shop_showcase_sections").insert({"title": body.title, "sort_order": order}).execute()
    if not r.data:
        raise HTTPException(500, "Не вдалося створити розділ")
    return {**r.data[0], "items": []}


@router.patch("/showcase/{section_id}")
def update_section(section_id: str, body: SectionUpdate):
    sb = get_supabase()
    _showcase_section(sb, section_id)
    data = body.model_dump(exclude_unset=True, exclude_none=True)
    if not data:
        raise HTTPException(400, "Nothing to update")
    r = sb.table("shop_showcase_sections").update(data).eq("id", section_id).execute()
    return r.data[0]


@router.delete("/showcase/{section_id}", status_code=204)
def delete_section(section_id: str):
    sb = get_supabase()
    _showcase_section(sb, section_id)
    sb.table("shop_showcase_sections").delete().eq("id", section_id).execute()
    return Response(status_code=204)


@router.put("/showcase/order")
def reorder_sections(body: IdList):
    """Set section order to the given id list."""
    sb = get_supabase()
    for n, sid in enumerate(body.ids):
        if _valid_uuid(sid):
            sb.table("shop_showcase_sections").update({"sort_order": (n + 1) * 10}).eq("id", sid).execute()
    return {"ok": True}


@router.put("/showcase/{section_id}/items")
def set_section_items(section_id: str, body: IdList):
    """Replace a section's products with the given ordered id list."""
    sb = get_supabase()
    _showcase_section(sb, section_id)
    ids = list(dict.fromkeys(i for i in body.ids if _valid_uuid(i)))[:MAX_SECTION_ITEMS]
    if ids:
        found = {r["id"] for r in sb.table("shop_products").select("id").in_("id", ids).execute().data or []}
        ids = [i for i in ids if i in found]
    sb.table("shop_showcase_items").delete().eq("section_id", section_id).execute()
    if ids:
        sb.table("shop_showcase_items").insert(
            [{"section_id": section_id, "product_id": pid, "sort_order": n} for n, pid in enumerate(ids)]
        ).execute()
    return {"ok": True, "count": len(ids)}


# ── Orders ──────────────────────────────────────────────────────────────────

@router.get("/orders/counts")
def order_counts():
    """Per-status counts over PAID orders (tab badges)."""
    sb = get_supabase()
    out: dict[str, int] = {}
    for s in ORDER_STATUSES:
        res = (
            sb.table("shop_orders").select("id", count="exact", head=True)
            .eq("payment_status", "paid").eq("status", s).execute()
        )
        out[s] = res.count or 0
    return out


@router.get("/orders")
def list_orders(
    status: str | None = None,
    include_done: bool = False,
    include_unpaid: bool = False,
    q: str | None = None,
    limit: int = Query(ORDERS_LIMIT, ge=1, le=1000),
):
    """Orders with items, newest first. Default: paid only, `done` hidden.
    An explicit `status` filter wins over `include_done` (status=done shows done)."""
    if status and status not in ORDER_STATUSES:
        raise HTTPException(422, f"Unknown status: {status}")
    sb = get_supabase()
    query = sb.table("shop_orders").select("*").order("created_at", desc=True).limit(limit)
    if not include_unpaid:
        query = query.eq("payment_status", "paid")
    if status:
        query = query.eq("status", status)
    elif not include_done:
        query = query.neq("status", "done")

    term = _search_term(q)
    if term:
        conds = [
            # values double-quoted: PostgREST or= treats `.`/`,` as syntax
            f'buyer_name.ilike."%{term}%"',
            f'buyer_phone.ilike."%{term}%"',
            f'buyer_email.ilike."%{term}%"',
        ]
        bare = term.lstrip("№#").strip()
        if bare.isdigit() and len(bare) <= 18:
            conds.append(f"number.eq.{int(bare)}")
        digits = re.sub(r"\D", "", term)
        if len(digits) >= 4 and digits != term:
            # "067 123 45" should still find "+380671234567"
            conds.append(f'buyer_phone.ilike."%{digits}%"')
        query = query.or_(",".join(conds))

    orders = query.execute().data or []
    return attach_items(sb, orders)


@router.patch("/orders/{order_id}")
def update_order(order_id: str, body: OrderUpdate):
    _require_uuid(order_id, "Order")
    sb = get_supabase()
    data = {k: v for k, v in body.model_dump(exclude_unset=True).items() if v is not None}
    if not data:
        raise HTTPException(400, "Nothing to update")

    old_res = sb.table("shop_orders").select("id,status").eq("id", order_id).maybe_single().execute()
    old = old_res.data if old_res else None
    if not old:
        raise HTTPException(404, "Order not found")

    data["updated_at"] = _now()
    r = sb.table("shop_orders").update(data).eq("id", order_id).execute()
    if not r.data:
        raise HTTPException(404, "Order not found")

    # Email the buyer once the order is saved as `shipping` (so the ТТН,
    # possibly sent in this same request, is included).
    if data.get("status") == "shipping" and old.get("status") != "shipping":
        send_async(send_shipping_email, order_id)

    order = fetch_order(sb, order_id)
    if not order:
        raise HTTPException(404, "Order not found")
    return order
