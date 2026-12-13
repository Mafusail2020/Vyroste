"""External triggers for the scheduled jobs.

On hosts where the process may sleep (Render free), the in-app APScheduler is
disabled (RUN_SCHEDULER=false) and an outside cron — HQ20 cPanel — calls
`POST /api/jobs/{name}` with the `X-Jobs-Secret` header. The newsletter trigger
runs every 5 min and doubles as the keep-awake ping.

Each job runs on a background thread and the request returns 202 at once, so
the cron's curl never times out. A job that is still running is not started
again (a newsletter send can outlast the 5-min cron interval, and its
`last_sent_at` guard is only written once the send finishes). All jobs are safe
to repeat: GDD upserts, the newsletter checks day/hour + last_sent_at, premium
expiry is idempotent.
"""
import hmac
import threading
import traceback

from fastapi import APIRouter, Header, HTTPException

from core.config import settings
from app.scheduler import run_expire_premium_job, run_gdd_job, run_newsletter_job

router = APIRouter(prefix="/jobs", tags=["jobs"])

_JOBS = {
    "gdd":            run_gdd_job,
    "newsletter":     run_newsletter_job,
    "expire_premium": run_expire_premium_job,
}
_running: set[str] = set()
_lock = threading.Lock()


def _run(name: str) -> None:
    try:
        _JOBS[name]()
    except Exception:
        print(f"[jobs] {name} failed:", flush=True)
        traceback.print_exc()
    finally:
        with _lock:
            _running.discard(name)


@router.post("/{name}", status_code=202)
def trigger_job(name: str, x_jobs_secret: str = Header(default="")):
    if not settings.jobs_secret:
        raise HTTPException(503, "Job triggers are not configured")
    if not hmac.compare_digest(x_jobs_secret.encode(), settings.jobs_secret.encode()):
        raise HTTPException(403, "Forbidden")
    if name not in _JOBS:
        raise HTTPException(404, "Unknown job")

    with _lock:
        if name in _running:
            return {"job": name, "status": "already_running"}
        _running.add(name)
    threading.Thread(target=_run, args=(name,), daemon=True).start()
    return {"job": name, "status": "started"}
