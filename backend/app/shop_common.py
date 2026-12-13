"""Shared shop helpers — used by both the public shop (`app/shop.py`) and the
admin shop (`app/shop_admin.py`). Keep this module free of routes.

Email helpers are synchronous and swallow SMTP errors (logged) so callers can
run them in a daemon thread (`send_async`) without blocking the request.
"""
import logging
import threading
from html import escape

from app.deps import get_supabase
from app.email import send_html
from core.config import settings

log = logging.getLogger(__name__)

IMAGE_BUCKET = "shop-images"

UNITS = ("шт", "кг", "л", "банка 0.5 л", "банка 1 л", "упаковка")
ORDER_STATUSES = ("pending", "shipping", "done", "cancelled")
PAYMENT_STATUSES = ("unpaid", "paid")
DELIVERY_METHODS = {"nova_poshta": "Нова Пошта", "ukrposhta": "Укрпошта"}
ORDER_STATUS_LABELS = {
    "pending":   "Очікує відправки",
    "shipping":  "Доставляється",
    "done":      "Виконано",
    "cancelled": "Скасовано",
}

# "*" so the API keeps working whether or not optional columns (e.g. `taste`,
# migration 021) exist yet; shop_products has no private columns.
PRODUCT_FIELDS = "*"

# Taste profile keys (migration 021); values 1..5, each optional.
TASTES = ("sweet", "salty", "sour", "spicy", "bitter")
# A product counts as having a taste (for the «Смак» filter) from this level (1..5).
TASTE_FILTER_MIN = 3


# ── Row normalisation ────────────────────────────────────────────────────────

def norm_product(p: dict) -> dict:
    """Postgres numeric may arrive as str/Decimal — always return float price."""
    p["price"] = float(p.get("price") or 0)
    p["photos"] = p.get("photos") or []
    p["tags"] = p.get("tags") or []
    p["properties"] = p.get("properties") or []
    p["taste"] = {k: v for k, v in (p.get("taste") or {}).items() if k in TASTES}
    p["variant_group"] = p.get("variant_group")
    p["variant_label"] = p.get("variant_label") or ""
    return p


def display_title(p: dict) -> str:
    """Title with the variant appended, e.g. «Мед липовий (1 л)» — for cart/order lines."""
    label = (p.get("variant_label") or "").strip()
    return f"{p['title']} ({label})" if label else p["title"]


def tile_key(p: dict) -> str:
    """Products sharing a variant group collapse into one catalog tile."""
    return p.get("variant_group") or p["id"]


def fetch_order(sb, order_id: str) -> dict | None:
    """Order row + `items` list (ShopOrder shape). None if missing."""
    res = sb.table("shop_orders").select("*").eq("id", order_id).maybe_single().execute()
    order = res.data if res else None
    if not order:
        return None
    items = sb.table("shop_order_items").select("*").eq("order_id", order_id).execute().data or []
    return attach_items_norm(order, items)


def attach_items(sb, orders: list[dict]) -> list[dict]:
    """Batch-attach `items` to many orders (one query)."""
    if not orders:
        return orders
    ids = [o["id"] for o in orders]
    rows = sb.table("shop_order_items").select("*").in_("order_id", ids).execute().data or []
    by_order: dict[str, list] = {}
    for r in rows:
        by_order.setdefault(r["order_id"], []).append(r)
    return [attach_items_norm(o, by_order.get(o["id"], [])) for o in orders]


def attach_items_norm(order: dict, items: list[dict]) -> dict:
    order["total"] = float(order.get("total") or 0)
    for it in items:
        it["price"] = float(it.get("price") or 0)
    order["items"] = items
    return order


# ── Email ────────────────────────────────────────────────────────────────────

def send_async(fn, *args) -> None:
    """Fire-and-forget in a daemon thread (same pattern as welcome email)."""
    threading.Thread(target=fn, args=args, daemon=True).start()


def admin_emails() -> list[str]:
    """Emails of every user with user_profiles.is_admin = true."""
    sb = get_supabase()
    ids = [r["id"] for r in (sb.table("user_profiles").select("id").eq("is_admin", True).execute().data or [])]
    emails = []
    for uid in ids:
        try:
            u = sb.auth.admin.get_user_by_id(uid).user
            if u and u.email:
                emails.append(u.email)
        except Exception:
            log.exception("admin_emails: lookup failed for %s", uid)
    return emails


def _fmt_uah(v: float) -> str:
    return f"{v:,.2f}".replace(",", " ").replace(".00", "") + " ₴"


def _wrap(heading: str, body_html: str) -> str:
    return f"""<!DOCTYPE html>
<html><head><meta charset="utf-8"></head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Helvetica Neue',sans-serif;max-width:560px;margin:0 auto;padding:32px 16px;color:#1a1a1a;">
  <div style="background:#2B6117;padding:24px;border-radius:12px 12px 0 0;text-align:center;">
    <h1 style="color:white;margin:0;font-size:22px;letter-spacing:2px;font-weight:900;">🌱 ВИРОСТЕ</h1>
  </div>
  <div style="background:#f9fafb;padding:32px;border-radius:0 0 12px 12px;border:1px solid #e5e7eb;border-top:none;">
    <h2 style="color:#2B6117;margin-top:0;font-size:20px;">{heading}</h2>
    {body_html}
    <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0;">
    <p style="color:#9ca3af;font-size:12px;text-align:center;margin:0;">Виросте — магазин домашніх смаколиків</p>
  </div>
</body></html>"""


def order_summary_html(order: dict) -> str:
    """Items table + delivery block — reused by every order email."""
    rows = "".join(
        f"<tr><td style='padding:6px 0;'>{escape(it['title'])} <span style='color:#6b7280;'>× {it['quantity']} ({escape(it['unit'])})</span></td>"
        f"<td style='padding:6px 0;text-align:right;white-space:nowrap;'>{_fmt_uah(it['price'] * it['quantity'])}</td></tr>"
        for it in order.get("items", [])
    )
    delivery = DELIVERY_METHODS.get(order["delivery_method"], order["delivery_method"])
    branch = f", {escape(order['branch'])}" if order.get("branch") else ""
    return f"""
    <table style="width:100%;font-size:15px;border-collapse:collapse;">{rows}
      <tr><td style="padding-top:10px;border-top:1px solid #e5e7eb;font-weight:900;">Разом</td>
          <td style="padding-top:10px;border-top:1px solid #e5e7eb;text-align:right;font-weight:900;">{_fmt_uah(order['total'])}</td></tr>
    </table>
    <p style="font-size:15px;line-height:1.7;margin-top:20px;">
      <strong>Отримувач:</strong> {escape(order['buyer_name'])}, {escape(order['buyer_phone'])}<br>
      <strong>Доставка:</strong> {escape(delivery)} — {escape(order['city'])}{branch}
      {f"<br><strong>Адреса:</strong> {escape(order['address'])}" if order.get('address') else ''}
      {f"<br><strong>Коментар:</strong> {escape(order['comment'])}" if order.get('comment') else ''}
    </p>"""


def _safe_send(to: str, subject: str, html: str) -> None:
    try:
        send_html(to, subject, html)
    except Exception:
        log.exception("shop email to %s failed", to)


def send_new_order_emails(order_id: str) -> None:
    """After payment: confirmation to buyer + alert to every admin."""
    order = fetch_order(get_supabase(), order_id)
    if not order:
        return
    n = order["number"]
    summary = order_summary_html(order)
    _safe_send(
        order["buyer_email"],
        f"🛒 Замовлення №{n} прийнято — Виросте",
        _wrap(f"Дякуємо! Замовлення №{n} оплачено",
              "<p style='font-size:15px;line-height:1.7;'>Ми вже пакуємо ваші смаколики. "
              "Коли відправимо — надішлемо номер ТТН для відстеження.</p>" + summary),
    )
    admin_html = _wrap(f"Нове замовлення №{n}", summary + (
        f"<p style='text-align:center;margin-top:24px;'><a href='{settings.frontend_origin}/admin' "
        "style='display:inline-block;padding:12px 28px;background:#2B6117;color:white;text-decoration:none;"
        "border-radius:8px;font-weight:900;'>Відкрити замовлення →</a></p>"))
    for email in admin_emails():
        _safe_send(email, f"🔔 Нове замовлення №{n} — {_fmt_uah(order['total'])}", admin_html)


def send_shipping_email(order_id: str) -> None:
    """Buyer email when an order moves to `shipping` (includes ТТН if set)."""
    order = fetch_order(get_supabase(), order_id)
    if not order:
        return
    n = order["number"]
    ttn = order.get("ttn") or ""
    ttn_html = (f"<p style='font-size:16px;'>Номер ТТН: <strong style='font-size:20px;letter-spacing:1px;'>{escape(ttn)}</strong></p>"
                if ttn else "")
    _safe_send(
        order["buyer_email"],
        f"🚚 Замовлення №{n} вже в дорозі — Виросте",
        _wrap(f"Замовлення №{n} відправлено!",
              "<p style='font-size:15px;line-height:1.7;'>Ваша посилка вже їде до вас.</p>" + ttn_html + order_summary_html(order)),
    )


def notify_back_in_stock(product_id: str) -> int:
    """Email every «Повідомити, коли з'явиться» subscriber, then delete them.
    Call when a published product flips in_stock false → true. Returns count."""
    sb = get_supabase()
    res = sb.table("shop_products").select("id,title,photos").eq("id", product_id).maybe_single().execute()
    product = res.data if res else None
    if not product:
        return 0
    alerts = sb.table("shop_stock_alerts").select("id,email").eq("product_id", product_id).execute().data or []
    link = f"{settings.frontend_origin}/shop/{product_id}"
    title = escape(product["title"])
    photo = (product.get("photos") or [None])[0]
    img = f"<img src='{escape(photo)}' alt='' style='width:100%;border-radius:10px;margin-bottom:16px;'>" if photo else ""
    html = _wrap(f"«{title}» знову в наявності!", img + (
        "<p style='font-size:15px;line-height:1.7;'>Ви просили повідомити — от і повідомляємо 🙂</p>"
        f"<p style='text-align:center;margin-top:24px;'><a href='{link}' style='display:inline-block;padding:12px 28px;"
        "background:#2B6117;color:white;text-decoration:none;border-radius:8px;font-weight:900;'>Купити →</a></p>"))
    for a in alerts:
        _safe_send(a["email"], f"🫙 «{product['title']}» знову в наявності — Виросте", html)
    if alerts:
        sb.table("shop_stock_alerts").delete().eq("product_id", product_id).execute()
    return len(alerts)
