"""Which climate zone (oblast) a point on the map belongs to.

Works offline from bundled outlines, so it also suits importing many points at
once, where a geocoding service would throttle us.
"""
import json
import math
from functools import lru_cache
from pathlib import Path

_DATA = Path(__file__).parent / "data" / "ua_regions.json"

# Outlines are simplified, so a point by the sea or a border may fall just
# outside every region. Within this distance the nearest region still counts.
_MAX_GAP_KM = 5.0


@lru_cache(maxsize=1)
def _regions() -> dict[str, list]:
    return json.loads(_DATA.read_text(encoding="utf-8"))["regions"]


def _inside(lat: float, lon: float, rings: list) -> bool:
    """Even-odd rule over all rings, which also handles holes and islands."""
    inside = False
    for ring in rings:
        for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
            if (y1 > lat) != (y2 > lat) and lon < (x2 - x1) * (lat - y1) / (y2 - y1) + x1:
                inside = not inside
    return inside


def _distance_km(lat: float, lon: float, rings: list) -> float:
    """Distance to the nearest edge (flat approximation, fine at this scale)."""
    kx, ky = 111.32 * math.cos(math.radians(lat)), 110.57
    best = math.inf
    for ring in rings:
        for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
            ax, ay = (x1 - lon) * kx, (y1 - lat) * ky
            dx, dy = (x2 - x1) * kx, (y2 - y1) * ky
            length2 = dx * dx + dy * dy
            t = max(0.0, min(1.0, -(ax * dx + ay * dy) / length2)) if length2 else 0.0
            best = min(best, math.hypot(ax + t * dx, ay + t * dy))
    return best


def region_name_for(lat: float, lon: float) -> str | None:
    """`climate_zones.region` for a point, or None outside the covered regions."""
    for name, rings in _regions().items():
        if _inside(lat, lon, rings):
            return name
    gap, name = min((_distance_km(lat, lon, rings), name) for name, rings in _regions().items())
    return name if gap <= _MAX_GAP_KM else None


def region_id_for(sb, lat: float, lon: float) -> str | None:
    name = region_name_for(lat, lon)
    if not name:
        return None
    rows = sb.table("climate_zones").select("id").eq("region", name).limit(1).execute().data
    return rows[0]["id"] if rows else None
