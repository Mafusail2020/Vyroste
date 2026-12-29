"""Public shop — catalog, cart checkout (WayForPay), buyer orders, stock alerts.
Admin endpoints live in app/shop_admin.py; shared helpers in app/shop_common.py.

Payments: checkout creates an `unpaid` order and returns a WayForPay form whose
orderReference is `shop_<order_id>`. The shared webhook in app/payments.py hands
those references to `handle_shop_payment` (never to the Premium logic).
"""
import re
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from pydantic import BaseModel, Field, field_validator

from app.auth import get_current_user, get_current_user_optional
from app.deps import get_supabase
from app.payments import _CURRENCY, _WAYFORPAY_URL, _sign
from app.shop_common import (
    DELIVERY_METHODS,
    PRODUCT_FIELDS,
    TASTE_FILTER_MIN,
    TASTES,
    attach_items,
    display_title,
    norm_product,
    tile_key,
    send_async,
    send_new_order_emails,
)
from core.config import settings

router = APIRouter(prefix="/shop", tags=["shop"])

SHOP_REF_PREFIX = "shop_"
_PER_PAGE_MAX = 60
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _clean_q(q: str) -> str:
    """Strip PostgREST filter metacharacters from free-text search."""
    return re.sub(r"[%,()*\\]", " ", q).strip()


_SCAN_MAX = 2000   # small home shop: filter/collapse/sort in Python is fine


def _published_products(sb) -> list[dict]:
    return (
        sb.table("shop_products").select(PRODUCT_FIELDS)
        .eq("is_published", True).limit(_SCAN_MAX).execute().data
        or []
    )


def _collapse(rows: list[dict]) -> list[dict]:
    """One tile per variant group (or per standalone product).
    Tile = the cheapest in-stock variant, plus price range / stock / views over the group."""
    groups: dict[str, list[dict]] = {}
    for p in rows:
        groups.setdefault(tile_key(p), []).append(p)
    tiles = []
    for vs in groups.values():
        rep = min(vs, key=lambda v: (not v["in_stock"], v["price"]))
        prices = [v["price"] for v in vs]
        tiles.append({
            **rep,
            "price_min": min(prices),
            "price_max": max(prices),
            "variant_count": len(vs),
            "in_stock": any(v["in_stock"] for v in vs),
            "views": sum(v.get("views") or 0 for v in vs),
            "created_at": max(v["created_at"] for v in vs),
        })
    return tiles


def _sort_tiles(tiles: list[dict], sort: str) -> list[dict]:
    keyed = {
        "cheap":     (lambda t: t["price_min"], False),
        "expensive": (lambda t: t["price_max"], True),
        "popular":   (lambda t: t["views"], True),
        "new":       (lambda t: t["created_at"], True),
    }
    key, desc = keyed.get(sort, keyed["new"])
    tiles = sorted(tiles, key=lambda t: t["id"])
    tiles.sort(key=key, reverse=desc)
    tiles.sort(key=lambda t: not t["in_stock"])   # stable: out-of-stock sink to the bottom
    return tiles


def _tile_counts(rows: list[dict], field) -> dict:
    """Count distinct tiles per value of `field(row)` (list of values)."""
    seen: dict[str, set] = {}
    for p in rows:
        for v in field(p):
            seen.setdefault(v, set()).add(tile_key(p))
    return {v: len(keys) for v, keys in seen.items()}


# ── Catalog ──────────────────────────────────────────────────────────────────

@router.get("/categories")
async def list_categories():
    """All categories with `product_count` = catalog tiles (variant groups count once)."""
    sb = get_supabase()
    cats = sb.table("shop_categories").select("*").order("sort_order").execute().data or []
    rows = [norm_product(p) for p in _published_products(sb)]
    counts = _tile_counts(rows, lambda p: [p["category_id"]] if p.get("category_id") else [])
    for c in cats:
        c["product_count"] = counts.get(c["id"], 0)
    return cats


INTRO_DEFAULT = {"title": "Магазин", "description": ""}


@router.get("/intro")
async def intro():
    """Title + text for the «Усі товари» start view (defaults before migration 024)."""
    try:
        res = get_supabase().table("shop_settings").select("title,description").eq("id", 1).maybe_single().execute()
    except Exception:
        return INTRO_DEFAULT
    return {**INTRO_DEFAULT, **(res.data if res and res.data else {})}


@router.get("/facets")
async def facets():
    """Data for the filter sidebar: tag counts + overall price range."""
    rows = [norm_product(p) for p in _published_products(get_supabase())]
    tags = _tile_counts(rows, lambda p: p["tags"])
    prices = [p["price"] for p in rows]
    return {
        "tags": [{"tag": t, "count": n} for t, n in sorted(tags.items(), key=lambda kv: (-kv[1], kv[0]))],
        "price_min": min(prices) if prices else 0,
        "price_max": max(prices) if prices else 0,
    }


class _Filters:
    """Catalog filters, applied in Python to normalised product rows (one row = one
    variant). `skip` lets a facet count ignore its own filter (disjunctive faceting)."""

    def __init__(self, q: str, cat_id: str | None, price_min, price_max,
                 tags: list[str], in_stock: bool, units: list[str],
                 props: list[str] = (), tastes: list[str] = ()):
        self.words = [w for w in (q or "").lower().split() if w]
        self.cat_id, self.price_min, self.price_max = cat_id, price_min, price_max
        self.tags, self.in_stock, self.units = tags, in_stock, units
        self.props, self.tastes = list(props), [t for t in tastes if t in TASTES]

    def passes(self, p: dict, skip: str | None = None) -> bool:
        if self.words and not _matches_words(p, self.words):
            return False
        if self.cat_id and skip != "category" and p.get("category_id") != self.cat_id:
            return False
        if self.price_min is not None and p["price"] < self.price_min:
            return False
        if self.price_max is not None and p["price"] > self.price_max:
            return False
        if self.tags and skip != "tags" and not set(self.tags) <= set(p["tags"]):
            return False
        if self.in_stock and not p["in_stock"]:
            return False
        if self.units and skip != "units" and p["unit"] not in self.units:
            return False
        if self.props and skip != "props" and not set(self.props) & set(p["properties"]):
            return False
        if self.tastes and skip != "tastes" and not any(t in _tastes_of(p) for t in self.tastes):
            return False
        return True


def _tastes_of(p: dict) -> list[str]:
    """Tastes strong enough to count for the «Смак» filter."""
    return [t for t in TASTES if (p["taste"].get(t) or 0) >= TASTE_FILTER_MIN]


def _haystack(p: dict) -> str:
    return " ".join([p["title"], p.get("description") or "", p.get("variant_label") or "",
                     " ".join(p["tags"]), " ".join(p["properties"])]).lower()


def _matches_words(p: dict, words: list[str]) -> bool:
    """Every typed word must appear in the title, description, variant label, tags or properties."""
    hay = _haystack(p)
    return all(w in hay for w in words)


def _csv(v: str) -> list[str]:
    return [x.strip() for x in v.split(",") if x.strip()]


@router.get("/products")
async def list_products(
    q: str = "",
    category: str = "",                 # category slug
    price_min: float | None = None,
    price_max: float | None = None,
    tags: str = "",                     # comma-separated; product must have ALL
    units: str = "",                    # comma-separated «Фасування»; product must have ANY
    props: str = "",                    # comma-separated «Вид» properties; product must have ANY
    taste: str = "",                    # comma-separated taste keys; product must have ANY (level ≥ 3)
    in_stock: bool = False,
    sort: str = "new",
    page: int = Query(1, ge=1),
    per_page: int = Query(24, ge=1, le=_PER_PAGE_MAX),
    ids: str = "",                      # comma-separated ids (cart revalidation) — no collapsing
):
    """Catalog tiles (variant groups collapse into one tile; filters match single
    variants) plus live `facets`: for every category / tag / unit, how many tiles
    the shopper would get by picking it, given all their *other* filters.
    `properties` / `tastes` options come from the selected category's products only."""
    sb = get_supabase()

    if ids:
        id_list = _csv(ids)[:_PER_PAGE_MAX]
        rows = sb.table("shop_products").select(PRODUCT_FIELDS).eq("is_published", True).in_("id", id_list).execute().data or []
        rows = [norm_product(p) for p in rows]
        return {"items": rows, "total": len(rows), "page": 1, "per_page": len(rows)}

    cat_id = None
    if category:
        cat = sb.table("shop_categories").select("id").eq("slug", category).maybe_single().execute()
        cat_id = cat.data["id"] if cat and cat.data else "__none__"

    f = _Filters(_clean_q(q), cat_id, price_min, price_max, _csv(tags), in_stock, _csv(units),
                 _csv(props), _csv(taste))
    rows = [norm_product(p) for p in _published_products(sb)]

    matched = [p for p in rows if f.passes(p)]
    tiles = _sort_tiles(_collapse(matched), sort)

    # Facet counts (distinct tiles), each ignoring its own filter.
    by_cat = [p for p in rows if f.passes(p, skip="category")]
    by_tag = [p for p in rows if f.passes(p, skip="tags")]
    by_unit = [p for p in rows if f.passes(p, skip="units")]
    all_tags = sorted({t for p in rows for t in p["tags"]})
    all_units = sorted({p["unit"] for p in rows})
    # Category-specific facets: options = what this category's products have.
    in_cat = [p for p in rows if p.get("category_id") == cat_id] if cat_id else []
    by_prop = [p for p in rows if f.passes(p, skip="props")]
    by_taste = [p for p in rows if f.passes(p, skip="tastes")]
    cat_props = sorted({x for p in in_cat for x in p["properties"]}, key=str.lower)
    cat_tastes = [t for t in TASTES if any(t in _tastes_of(p) for p in in_cat)]
    facets = {
        "categories": _tile_counts(by_cat, lambda p: [p["category_id"]] if p.get("category_id") else []),
        # AND semantics: picking tag t means «current tags + t».
        "tags": {t: len({tile_key(p) for p in by_tag if set(f.tags) | {t} <= set(p["tags"])}) for t in all_tags},
        "units": {u: len({tile_key(p) for p in by_unit if p["unit"] == u}) for u in all_units},
        "properties": {x: len({tile_key(p) for p in by_prop if x in p["properties"]}) for x in cat_props},
        "tastes": {t: len({tile_key(p) for p in by_taste if t in _tastes_of(p)}) for t in cat_tastes},
    }

    start = (page - 1) * per_page
    return {
        "items": tiles[start:start + per_page],
        "total": len(tiles),
        "page": page,
        "per_page": per_page,
        "facets": facets,
    }


@router.get("/suggest")
async def suggest(q: str = "", limit: int = Query(8, ge=1, le=12)):
    """Live search suggestions: best-matching tiles for the typed text + total matches.
    Title-prefix matches rank first, then word-prefix in title, title contains, other."""
    words = [w for w in _clean_q(q).lower().split() if w]
    if not words or len(" ".join(words)) < 2:
        return {"items": [], "total": 0}
    rows = [norm_product(p) for p in _published_products(get_supabase())]
    tiles = _collapse([p for p in rows if _matches_words(p, words)])
    phrase = " ".join(words)

    def rank(t: dict):
        title = t["title"].lower()
        if title.startswith(phrase):
            r = 0
        elif any(w.startswith(words[0]) for w in title.split()):
            r = 1
        elif phrase in title:
            r = 2
        else:
            r = 3
        return (r, not t["in_stock"], -(t.get("views") or 0), title)

    tiles.sort(key=rank)
    return {"items": tiles[:limit], "total": len(tiles)}


@router.get("/products/{product_id}")
async def get_product(product_id: str, x_prerender: str | None = Header(default=None)):
    """One published product + `category` + its group's `variants` (+ `variant_attribute`)
    + up to 4 `related` tiles from its category (other groups only).
    The nightly site build sends `X-Prerender`, so it isn't counted as a view."""
    sb = get_supabase()
    try:
        res = (
            sb.table("shop_products").select(PRODUCT_FIELDS)
            .eq("id", product_id).eq("is_published", True).maybe_single().execute()
        )
    except Exception:
        res = None   # malformed uuid → treat as not found
    product = res.data if res else None
    if not product:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Товар не знайдено")

    if not x_prerender:
        try:
            sb.table("shop_products").update({"views": (product.get("views") or 0) + 1}).eq("id", product_id).execute()
        except Exception:
            pass   # view counter is best-effort

    product = norm_product(product)
    group = product["variant_group"]

    variants: list[dict] = []
    attribute = ""
    if group:
        sibs = (
            sb.table("shop_products").select(PRODUCT_FIELDS)
            .eq("is_published", True).eq("variant_group", group).execute().data or []
        )
        sibs = sorted((norm_product(v) for v in sibs), key=lambda v: (v["price"], v["variant_label"]))
        variants = [{"id": v["id"], "variant_label": v["variant_label"] or v["title"],
                     "price": v["price"], "in_stock": v["in_stock"]} for v in sibs]
        g = sb.table("shop_variant_groups").select("attribute").eq("id", group).maybe_single().execute()
        attribute = (g.data or {}).get("attribute", "") if g else ""

    category = None
    related: list[dict] = []
    if product.get("category_id"):
        c = sb.table("shop_categories").select("*").eq("id", product["category_id"]).maybe_single().execute()
        category = c.data if c else None
        rows = (
            sb.table("shop_products").select(PRODUCT_FIELDS)
            .eq("is_published", True).eq("category_id", product["category_id"])
            .limit(_SCAN_MAX).execute().data or []
        )
        rows = [norm_product(p) for p in rows if tile_key(norm_product(p)) != tile_key(product)]
        related = _sort_tiles(_collapse(rows), "popular")[:4]

    product["category"] = category
    product["variants"] = variants if len(variants) > 1 else []
    product["variant_attribute"] = attribute
    product["related"] = related
    return product


@router.get("/showcase")
async def showcase():
    """«Вітрина»: visible sections in order, each with its published products as
    catalog tiles (variant groups collapse to one tile). Empty sections are skipped.
    Returns [] if migration 023 is not applied yet."""
    sb = get_supabase()
    try:
        sections = (
            sb.table("shop_showcase_sections").select("id,title")
            .eq("is_visible", True).order("sort_order").order("created_at").execute().data or []
        )
        if not sections:
            return []
        items = (
            sb.table("shop_showcase_items").select("section_id,product_id,sort_order")
            .in_("section_id", [x["id"] for x in sections]).order("sort_order").execute().data or []
        )
    except Exception:
        return []
    ids = list({i["product_id"] for i in items})
    products = {}
    if ids:
        rows = sb.table("shop_products").select(PRODUCT_FIELDS).in_("id", ids).eq("is_published", True).execute().data or []
        products = {p["id"]: norm_product(p) for p in rows}

    # A picked variant stands for its whole group: build each tile from all published
    # siblings, so the card shows «від X ₴ · N варіанти» like the catalog does.
    groups = list({p["variant_group"] for p in products.values() if p["variant_group"]})
    siblings: dict[str, list[dict]] = {}
    if groups:
        rows = sb.table("shop_products").select(PRODUCT_FIELDS).in_("variant_group", groups).eq("is_published", True).execute().data or []
        for r in rows:
            r = norm_product(r)
            siblings.setdefault(r["variant_group"], []).append(r)
    tile_of = {pid: _collapse(siblings.get(p["variant_group"]) or [p])[0] for pid, p in products.items()}

    out = []
    for sec in sections:
        tiles, seen = [], set()
        for i in items:
            if i["section_id"] != sec["id"] or i["product_id"] not in tile_of:
                continue
            t = tile_of[i["product_id"]]
            if tile_key(t) not in seen:          # two variants of one group → one card
                seen.add(tile_key(t))
                tiles.append(t)
        if tiles:
            out.append({"id": sec["id"], "title": sec["title"], "items": tiles})
    return out


class NotifyBody(BaseModel):
    email: str

    @field_validator("email")
    @classmethod
    def _email(cls, v: str) -> str:
        v = v.strip().lower()
        if not _EMAIL_RE.match(v):
            raise ValueError("Невірний email")
        return v


@router.post("/products/{product_id}/notify", status_code=status.HTTP_204_NO_CONTENT)
async def subscribe_back_in_stock(product_id: str, body: NotifyBody):
    sb = get_supabase()
    res = sb.table("shop_products").select("id").eq("id", product_id).eq("is_published", True).maybe_single().execute()
    if not res or not res.data:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Товар не знайдено")
    sb.table("shop_stock_alerts").upsert(
        {"product_id": product_id, "email": body.email}, on_conflict="product_id,email"
    ).execute()


# ── Checkout ─────────────────────────────────────────────────────────────────

class CartLine(BaseModel):
    product_id: str
    quantity: int = Field(ge=1, le=99)


class CheckoutBody(BaseModel):
    items: list[CartLine] = Field(min_length=1, max_length=50)
    buyer_name: str = Field(min_length=2, max_length=120)
    buyer_phone: str
    buyer_email: str
    delivery_method: str
    city: str = Field(min_length=2, max_length=120)
    branch: str = Field(min_length=1, max_length=120)   # № відділення / поштомату / індекс
    comment: str = Field(default="", max_length=1000)

    @field_validator("buyer_name", "city", "branch", "comment")
    @classmethod
    def _strip(cls, v: str) -> str:
        return v.strip()

    @field_validator("buyer_phone")
    @classmethod
    def _phone(cls, v: str) -> str:
        v = v.strip()
        if len(re.sub(r"\D", "", v)) < 10:
            raise ValueError("Невірний номер телефону")
        return v

    @field_validator("buyer_email")
    @classmethod
    def _email(cls, v: str) -> str:
        v = v.strip().lower()
        if not _EMAIL_RE.match(v):
            raise ValueError("Невірний email")
        return v

    @field_validator("delivery_method")
    @classmethod
    def _delivery(cls, v: str) -> str:
        if v not in DELIVERY_METHODS:
            raise ValueError("Невідомий спосіб доставки")
        return v


def _money(v: float) -> str:
    """Canonical amount string — identical in the form fields and the signature."""
    return f"{v:.2f}"


@router.post("/checkout")
async def checkout(body: CheckoutBody, current_user: dict | None = Depends(get_current_user_optional)):
    if not settings.wayforpay_merchant_account or not settings.wayforpay_merchant_key:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Оплата тимчасово недоступна")

    sb = get_supabase()

    # Merge duplicate lines, then price everything server-side.
    qty: dict[str, int] = {}
    for line in body.items:
        qty[line.product_id] = min(99, qty.get(line.product_id, 0) + line.quantity)
    rows = (
        sb.table("shop_products").select(PRODUCT_FIELDS)
        .in_("id", list(qty)).execute().data or []
    )
    by_id = {r["id"]: r for r in rows}
    missing = [pid for pid in qty if pid not in by_id or not by_id[pid]["is_published"]]
    if missing:
        raise HTTPException(status.HTTP_409_CONFLICT, "Деякі товари більше не продаються — оновіть кошик")
    sold_out = [display_title(by_id[pid]) for pid in qty if not by_id[pid]["in_stock"]]
    if sold_out:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Немає в наявності: {', '.join(sold_out)}")

    lines = [
        {"product_id": pid, "title": display_title(by_id[pid]), "unit": by_id[pid]["unit"],
         "price": round(float(by_id[pid]["price"]), 2), "quantity": n}
        for pid, n in qty.items()
    ]
    total = round(sum(l["price"] * l["quantity"] for l in lines), 2)
    if total <= 0:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Сума замовлення має бути більшою за 0")

    order = sb.table("shop_orders").insert({
        "user_id":         current_user["id"] if current_user else None,
        "buyer_name":      body.buyer_name,
        "buyer_phone":     body.buyer_phone,
        "buyer_email":     body.buyer_email,
        "delivery_method": body.delivery_method,
        "city":            body.city,
        "branch":          body.branch,
        "address":         "",   # column kept for old orders; checkout asks for the branch only
        "comment":         body.comment,
        "total":           total,
    }).execute().data[0]
    sb.table("shop_order_items").insert([{**l, "order_id": order["id"]} for l in lines]).execute()

    order_ref = f"{SHOP_REF_PREFIX}{order['id']}"
    order_date = int(datetime.now(timezone.utc).timestamp())
    names = [l["title"] for l in lines]
    counts = [str(l["quantity"]) for l in lines]
    prices = [_money(l["price"]) for l in lines]
    amount = _money(total)

    signature = _sign([
        settings.wayforpay_merchant_account,
        settings.wayforpay_merchant_domain,
        order_ref,
        order_date,
        amount,
        _CURRENCY,
        *names,
        *counts,
        *prices,
    ])

    # Ordered [name, value] pairs: WayForPay needs repeated productName[] keys.
    fields: list[list[str]] = [
        ["merchantAccount", settings.wayforpay_merchant_account],
        ["merchantDomainName", settings.wayforpay_merchant_domain],
        ["merchantTransactionSecureType", "AUTO"],
        ["language", "UA"],
        ["returnUrl", f"{settings.site_url}/shop/order/success?order={order['id']}"],
        ["serviceUrl", f"{settings.backend_origin}/api/payments/webhook"],
        ["orderReference", order_ref],
        ["orderDate", str(order_date)],
        ["amount", amount],
        ["currency", _CURRENCY],
        *[["productName[]", n] for n in names],
        *[["productCount[]", c] for c in counts],
        *[["productPrice[]", p] for p in prices],
        ["clientFirstName", body.buyer_name],
        ["clientEmail", body.buyer_email],
        ["clientPhone", body.buyer_phone],
        ["merchantSignature", signature],
    ]
    return {"form_url": _WAYFORPAY_URL, "fields": fields, "order_id": order["id"], "number": order["number"]}


def handle_shop_payment(order_ref: str, amount) -> None:
    """Called by the WayForPay webhook for an Approved `shop_` payment.
    Idempotent: only the first approval flips the order to paid + sends emails."""
    order_id = order_ref[len(SHOP_REF_PREFIX):]
    sb = get_supabase()
    res = sb.table("shop_orders").select("id,total,payment_status").eq("id", order_id).maybe_single().execute()
    order = res.data if res else None
    if not order or order["payment_status"] == "paid":
        return
    try:
        paid = float(amount or 0)
    except (TypeError, ValueError):
        paid = 0
    if paid + 0.01 < float(order["total"]):
        return   # underpaid — leave unpaid for manual review
    now = datetime.now(timezone.utc).isoformat()
    sb.table("shop_orders").update(
        {"payment_status": "paid", "paid_at": now, "updated_at": now}
    ).eq("id", order_id).eq("payment_status", "unpaid").execute()
    send_async(send_new_order_emails, order_id)


# ── Buyer orders ─────────────────────────────────────────────────────────────

@router.get("/orders/me")
async def my_orders(current_user: dict = Depends(get_current_user)):
    """Paid orders of the logged-in buyer, newest first."""
    sb = get_supabase()
    rows = (
        sb.table("shop_orders").select("*")
        .eq("user_id", current_user["id"]).eq("payment_status", "paid")
        .order("created_at", desc=True).execute().data or []
    )
    return attach_items(sb, rows)


@router.get("/orders/{order_id}/status")
async def order_status(order_id: str):
    """Minimal, PII-free status for the post-payment success page."""
    sb = get_supabase()
    try:
        res = (
            sb.table("shop_orders").select("number,payment_status,status,total")
            .eq("id", order_id).maybe_single().execute()
        )
    except Exception:
        res = None
    if not res or not res.data:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Замовлення не знайдено")
    d = res.data
    d["total"] = float(d["total"])
    return d
