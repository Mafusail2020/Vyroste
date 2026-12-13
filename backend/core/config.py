from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")

    supabase_url: str
    supabase_service_key: str
    supabase_jwt_secret: str
    frontend_origin: str = "http://localhost:5173"
    backend_origin: str = "http://localhost:8000"

    # Scheduled jobs. Locally the in-app APScheduler runs them. On hosts where
    # the process can sleep (Render free) set RUN_SCHEDULER=false and let an
    # outside cron call POST /api/jobs/{name} with header X-Jobs-Secret.
    run_scheduler: bool = True
    jobs_secret: str = ""

    # WayForPay — optional; checkout returns 503 if not set
    wayforpay_merchant_account: str = ""
    wayforpay_merchant_key: str = ""
    wayforpay_merchant_domain: str = "vyroste.com.ua"

    # Anthropic (AI Агроном) — optional; /diagnose returns 503 if key unset
    anthropic_api_key: str = ""
    anthropic_model: str = "claude-sonnet-4-6"

    # SendPulse — optional; emails skipped silently if neither transport is set.
    # HTTPS API (preferred; works where SMTP ports are blocked, e.g. Render free):
    sendpulse_api_id: str = ""
    sendpulse_api_secret: str = ""
    # SMTP fallback (local dev):
    sendpulse_smtp_host: str = "smtp.sendpulse.com"
    sendpulse_smtp_port: int = 587
    sendpulse_smtp_user: str = ""
    sendpulse_smtp_pass: str = ""
    from_email: str = "hello@vyroste.com.ua"

    @field_validator("supabase_url")
    @classmethod
    def normalize_supabase_url(cls, v: str) -> str:
        for suffix in ("/rest/v1/", "/rest/v1"):
            if v.endswith(suffix):
                v = v[: -len(suffix)]
        return v.rstrip("/")

    @property
    def frontend_origins(self) -> list[str]:
        """FRONTEND_ORIGIN split into a list (CORS allow-list)."""
        return [o.strip().rstrip("/") for o in self.frontend_origin.split(",") if o.strip()]

    @property
    def site_url(self) -> str:
        """Canonical public site URL for links in emails/payments — the first
        FRONTEND_ORIGIN entry (the rest are only extra CORS origins)."""
        origins = self.frontend_origins
        return origins[0] if origins else "http://localhost:5173"


settings = Settings()
