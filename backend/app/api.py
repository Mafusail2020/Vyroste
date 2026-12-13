from fastapi import APIRouter
from app.deps import get_supabase
from app.users import router as users_router
from app.catalog import router as catalog_router
from app.calendar import router as calendar_router
from app.calendars import router as calendars_router
from app.nurseries import router as nurseries_router
from app.admin import router as admin_router
from app.gdd import router as gdd_router
from app.payments import router as payments_router
from app.blog import router as blog_router
from app.knowledge import router as knowledge_router
from app.reviews import router as reviews_router
from app.newsletter import router as newsletter_router
from app.diagnose import router as diagnose_router
from app.agronom_chat import router as agronom_chat_router
from app.shop import router as shop_router
from app.shop_admin import router as shop_admin_router
from app.jobs import router as jobs_router

router = APIRouter()
router.include_router(users_router)
router.include_router(catalog_router)
router.include_router(calendar_router)
router.include_router(calendars_router)
router.include_router(nurseries_router)
router.include_router(admin_router)
router.include_router(gdd_router)
router.include_router(payments_router)
router.include_router(blog_router)
router.include_router(knowledge_router)
router.include_router(reviews_router)
router.include_router(newsletter_router)
router.include_router(diagnose_router)
router.include_router(agronom_chat_router)
router.include_router(shop_admin_router)
router.include_router(shop_router)
router.include_router(jobs_router)


@router.get("/health")
async def health():
    try:
        result = get_supabase().table("climate_zones").select("id", count="exact").execute()
        return {"status": "ok", "climate_zones_count": result.count}
    except Exception:
        return {"status": "ok", "climate_zones_count": 0, "note": "Supabase not configured yet"}
