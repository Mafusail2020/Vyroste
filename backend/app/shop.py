"""Public shop — catalog, cart checkout (WayForPay), buyer orders, stock alerts.
Admin endpoints live in app/shop_admin.py; shared helpers in app/shop_common.py."""
from fastapi import APIRouter

router = APIRouter(prefix="/shop", tags=["shop"])
