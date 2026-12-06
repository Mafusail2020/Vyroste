"""Admin shop — product management + order management (require_admin).
Public endpoints live in app/shop.py; shared helpers in app/shop_common.py."""
from fastapi import APIRouter

router = APIRouter(prefix="/shop/admin", tags=["shop-admin"])
