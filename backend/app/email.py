"""Outgoing email via SendPulse.

Two transports, picked by config:
  * HTTPS API (SENDPULSE_API_ID + SENDPULSE_API_SECRET) — production. Hosts like
    Render free block outbound SMTP ports, but HTTPS (443) always works.
  * SMTP (SENDPULSE_SMTP_USER + SENDPULSE_SMTP_PASS) — fallback / local dev.
Neither configured → every send is a silent no-op. A configured transport that
fails raises, so callers can log/skip as before.
"""
import base64
import html as html_lib
import re
import smtplib
import threading
import time
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText

import httpx

from core.config import settings

_SP_API = "https://api.sendpulse.com"
_token_lock = threading.Lock()
_token: dict = {"value": "", "expires": 0.0}


def _api_enabled() -> bool:
    return bool(settings.sendpulse_api_id and settings.sendpulse_api_secret)


def _smtp_enabled() -> bool:
    return bool(settings.sendpulse_smtp_user and settings.sendpulse_smtp_pass)


def email_configured() -> bool:
    return _api_enabled() or _smtp_enabled()


def _api_token(force: bool = False) -> str:
    """OAuth client-credentials token, cached until shortly before it expires (1 h)."""
    with _token_lock:
        if not force and _token["value"] and time.time() < _token["expires"]:
            return _token["value"]
        r = httpx.post(
            f"{_SP_API}/oauth/access_token",
            json={
                "grant_type":    "client_credentials",
                "client_id":     settings.sendpulse_api_id,
                "client_secret": settings.sendpulse_api_secret,
            },
            timeout=15,
        )
        if r.status_code >= 400:
            raise RuntimeError(f"SendPulse auth failed ({r.status_code}): {r.text[:300]}")
        data = r.json()
        _token["value"] = data["access_token"]
        _token["expires"] = time.time() + int(data.get("expires_in", 3600)) - 60
        return _token["value"]


def _html_to_text(html: str) -> str:
    """Rough plain-text alternative (the API requires one alongside html)."""
    text = re.sub(r"(?is)<(style|script|head)[^>]*>.*?</\1>", " ", html)
    text = re.sub(r"(?i)<br\s*/?>|</(p|div|h[1-6]|li|tr)>", "\n", text)
    text = re.sub(r"<[^>]+>", " ", text)
    text = html_lib.unescape(text)
    text = re.sub(r"[ \t]+", " ", text)
    return re.sub(r"\s*\n\s*", "\n", text).strip()


def _send_api(to_email: str, subject: str, html: str) -> None:
    payload = {
        "email": {
            "subject": subject,
            "html":    base64.b64encode(html.encode("utf-8")).decode("ascii"),
            "text":    _html_to_text(html),
            "from":    {"name": "Виросте", "email": settings.from_email},
            "to":      [{"email": to_email}],
        }
    }
    for attempt in range(2):
        r = httpx.post(
            f"{_SP_API}/smtp/emails",
            json=payload,
            headers={"Authorization": f"Bearer {_api_token(force=attempt > 0)}"},
            timeout=20,
        )
        if r.status_code == 401 and attempt == 0:
            continue  # token revoked/expired early — refresh once and retry
        if r.status_code >= 400:
            raise RuntimeError(f"SendPulse send failed ({r.status_code}): {r.text[:300]}")
        return


def _send_smtp(to_email: str, subject: str, html: str) -> None:
    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"]    = f"Виросте <{settings.from_email}>"
    msg["To"]      = to_email
    msg.attach(MIMEText(html, "html", "utf-8"))
    with smtplib.SMTP(settings.sendpulse_smtp_host, settings.sendpulse_smtp_port) as smtp:
        smtp.ehlo()
        smtp.starttls()
        smtp.login(settings.sendpulse_smtp_user, settings.sendpulse_smtp_pass)
        smtp.sendmail(settings.from_email, to_email, msg.as_string())


def _send(to_email: str, subject: str, html: str) -> None:
    """Shared send: HTTPS API if configured, else SMTP, else silent no-op."""
    if _api_enabled():
        _send_api(to_email, subject, html)
    elif _smtp_enabled():
        _send_smtp(to_email, subject, html)


def send_html(to_email: str, subject: str, html: str) -> None:
    """Public wrapper around the shared send (used by the newsletter + shop)."""
    _send(to_email, subject, html)


def send_welcome_email(to_email: str) -> None:
    """Welcome email sent right after registration."""
    html = f"""<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Helvetica Neue',sans-serif;max-width:560px;margin:0 auto;padding:32px 16px;color:#1a1a1a;">
  <div style="background:#2B6117;padding:24px;border-radius:12px 12px 0 0;text-align:center;">
    <h1 style="color:white;margin:0;font-size:22px;letter-spacing:2px;font-weight:900;">🌱 ВИРОСТЕ</h1>
  </div>
  <div style="background:#f9fafb;padding:32px;border-radius:0 0 12px 12px;border:1px solid #e5e7eb;border-top:none;">
    <h2 style="color:#2B6117;margin-top:0;font-size:20px;">Ласкаво просимо!</h2>
    <p style="font-size:16px;line-height:1.7;">
      Дякуємо за реєстрацію у <strong>Виросте</strong> — вашому персональному садовому помічнику.
      Завершіть налаштування, щоб отримати календар посіву, адаптований під погоду вашого регіону.
    </p>
    <ul style="font-size:15px;line-height:1.8;color:#374151;padding-left:18px;">
      <li>📅 Регіональний календар посіву (овочі, квіти + місячний)</li>
      <li>🗺️ Мапа перевірених розсадників поруч</li>
      <li>📚 База знань — гіди та поради агрономів</li>
    </ul>
    <div style="text-align:center;margin:32px 0;">
      <a href="{settings.site_url}/onboarding"
         style="display:inline-block;padding:14px 32px;background:#2B6117;color:white;text-decoration:none;border-radius:8px;font-weight:900;font-size:15px;">
        Налаштувати календар →
      </a>
    </div>
    <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0;">
    <p style="color:#9ca3af;font-size:12px;text-align:center;margin:0;line-height:1.6;">
      Виросте — ваш персональний садовий помічник
    </p>
  </div>
</body>
</html>"""
    _send(to_email, "🌱 Ласкаво просимо до Виросте!", html)


def send_gdd_alert(to_email: str, crop_name: str, gdd_pct: float) -> None:
    """Send harvest-approaching email. No-ops silently if email isn't configured."""
    if not email_configured():
        return

    pct_int = round(gdd_pct * 100)
    subject = f"🌱 {crop_name} — час готуватись до збору врожаю!"

    html = f"""<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Helvetica Neue',sans-serif;max-width:560px;margin:0 auto;padding:32px 16px;color:#1a1a1a;">
  <div style="background:#2B6117;padding:24px;border-radius:12px 12px 0 0;text-align:center;">
    <h1 style="color:white;margin:0;font-size:22px;letter-spacing:2px;font-weight:900;">🌱 ВИРОСТЕ</h1>
  </div>
  <div style="background:#f9fafb;padding:32px;border-radius:0 0 12px 12px;border:1px solid #e5e7eb;border-top:none;">
    <h2 style="color:#2B6117;margin-top:0;font-size:20px;">Час готуватись до збору врожаю!</h2>
    <p style="font-size:16px;line-height:1.7;margin-bottom:8px;">
      Ваша культура <strong>{crop_name}</strong> накопичила
      <strong style="color:#2B6117;font-size:19px;">{pct_int}%</strong>
      від цільового показника GDD.
    </p>
    <p style="color:#6b7280;line-height:1.6;font-size:14px;">
      Рекомендуємо заздалегідь підготуватись до збору: перевірте стан рослин, підготуйте тару та інструменти.
    </p>
    <div style="text-align:center;margin:32px 0;">
      <a href="{settings.site_url}/calendar"
         style="display:inline-block;padding:14px 32px;background:#2B6117;color:white;text-decoration:none;border-radius:8px;font-weight:900;font-size:15px;">
        Відкрити календар →
      </a>
    </div>
    <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0;">
    <p style="color:#9ca3af;font-size:12px;text-align:center;margin:0;line-height:1.6;">
      Виросте — ваш персональний садовий помічник<br>
      Ви отримали цей лист як власник Преміум-акаунту
    </p>
  </div>
</body>
</html>"""

    _send(to_email, subject, html)
