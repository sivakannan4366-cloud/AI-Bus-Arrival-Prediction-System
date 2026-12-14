"""Project configuration loaded from environment and the local .env file."""

import os
import secrets
from pathlib import Path
from dotenv import load_dotenv


BASE_DIR = Path(__file__).resolve().parent
ENV_FILE = BASE_DIR / ".env"


load_dotenv(dotenv_path=str(ENV_FILE), override=False)


def _as_bool(value):
    return str(value).strip().lower() in ("1", "true", "yes", "on")


class Config(object):
    BASE_DIR = BASE_DIR
    _secret = os.environ.get("APP_SECRET_KEY", "").strip()
    SECRET_KEY = _secret if len(_secret) >= 32 and "replace-with" not in _secret.lower() else secrets.token_urlsafe(48)
    DEBUG = _as_bool(os.environ.get("FLASK_DEBUG", "0"))
    SESSION_COOKIE_SECURE = _as_bool(os.environ.get("SESSION_COOKIE_SECURE", "0"))
    HOST = os.environ.get("FLASK_HOST", "127.0.0.1")
    PORT = int(os.environ.get("FLASK_PORT", "5000"))
    GOOGLE_MAPS_API_KEY = os.environ.get("GOOGLE_MAPS_API_KEY", "").strip()
    DB_HOST = os.environ.get("MYSQL_HOST", "localhost").strip()
    DB_PORT = int(os.environ.get("MYSQL_PORT", "3306"))
    DB_USER = os.environ.get("MYSQL_USER", "root").strip()
    DB_PASSWORD = os.environ.get("MYSQL_PASSWORD", "")
    DB_NAME = os.environ.get("MYSQL_DATABASE", "bus_project").strip()
    ADMIN_USERNAME = os.environ.get("ADMIN_USERNAME", "").strip().lower()
    ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "")
    ADMIN_EMAIL = os.environ.get("ADMIN_EMAIL", "admin@local.invalid").strip().lower()
    TWILIO_ACCOUNT_SID = os.environ.get("TWILIO_ACCOUNT_SID", "").strip()
    TWILIO_AUTH_TOKEN = os.environ.get("TWILIO_AUTH_TOKEN", "").strip()
    TWILIO_WHATSAPP_FROM = os.environ.get("TWILIO_WHATSAPP_FROM", "").strip()
    TWILIO_SMS_FROM = os.environ.get("TWILIO_SMS_FROM", "").strip()

