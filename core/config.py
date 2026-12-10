"""Paths, constants and the .env file.

Everything the user owns (database, API key) lives in the project folder and is git-ignored.
"""
import os
from pathlib import Path

APP_NAME = "Tracker for ElevenLabs"
APP_VERSION = "1.0.0"
USER_AGENT = f"TrackerForElevenLabs/{APP_VERSION}"

ROOT = Path(__file__).resolve().parent.parent
WEB_DIR = ROOT / "web"
DATA_DIR = Path(os.environ.get("TRACKER_DATA_DIR") or (ROOT / "data"))
DB_PATH = DATA_DIR / "tracker.db"
ENV_PATH = ROOT / ".env"

DEFAULT_PORT = 8775
API_BASE = "https://api.elevenlabs.io"

# Voice Library use cases (API value -> labels).
USE_CASES = {
    "conversational": {"en": "Conversational", "ja": "会話的"},
    "narrative_story": {"en": "Narration", "ja": "ナレーション"},
    "characters_animation": {"en": "Characters", "ja": "キャラクター"},
    "social_media": {"en": "Social media", "ja": "ソーシャルメディア"},
    "informative_educational": {"en": "Educational", "ja": "教育"},
    "advertisement": {"en": "Advertisement", "ja": "広告"},
    "entertainment_tv": {"en": "Entertainment", "ja": "エンターテインメント"},
}


def load_env():
    """Read KEY=VALUE lines from .env into os.environ (does not override real env vars)."""
    if not ENV_PATH.is_file():
        return
    for line in ENV_PATH.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


def save_env_value(key, value):
    """Write one key to .env (creates the file with owner-only permissions)."""
    lines = []
    if ENV_PATH.is_file():
        lines = ENV_PATH.read_text(encoding="utf-8").splitlines()
    out, found = [], False
    for line in lines:
        if line.split("=", 1)[0].strip() == key:
            out.append(f"{key}={value}")
            found = True
        else:
            out.append(line)
    if not found:
        out.append(f"{key}={value}")
    ENV_PATH.write_text("\n".join(out) + "\n", encoding="utf-8")
    try:
        os.chmod(ENV_PATH, 0o600)
    except OSError:
        pass
    os.environ[key] = value


def api_key():
    load_env()
    return os.environ.get("ELEVENLABS_API_KEY", "").strip()
