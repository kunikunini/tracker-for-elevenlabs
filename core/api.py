"""ElevenLabs API access and the daily sync.

Only the public Voice Library endpoint (/v1/shared-voices) is used. It does not spend credits.
Revenue / credits / requests are NOT available from the API; they come from the CSV export
(see csv_import.py) or manual entry.
"""
import datetime as dt
import json
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request

from . import config, db


class ApiError(RuntimeError):
    pass


class RateLimited(ApiError):
    """HTTP 429 after all retries."""


def _ssl_context():
    # certifi avoids CERTIFICATE_VERIFY_FAILED on some macOS Python installs. Optional.
    try:
        import certifi  # type: ignore
        return ssl.create_default_context(cafile=certifi.where())
    except ImportError:
        return ssl.create_default_context()


def get_json(url, headers=None, retries=5):
    req = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": config.USER_AGENT, **(headers or {})})
    delay = 1.0
    for attempt in range(retries):
        try:
            with urllib.request.urlopen(req, timeout=30, context=_ssl_context()) as res:
                return json.loads(res.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8", errors="replace")
            if e.code == 429 and attempt < retries - 1:
                try:
                    wait = max(delay, min(120.0, float(e.headers.get("Retry-After") or 0)))
                except (TypeError, ValueError):
                    wait = delay
                time.sleep(wait)
                delay *= 2
                continue
            if e.code == 429:
                raise RateLimited("ElevenLabs rate limit (HTTP 429). Try again later.")
            if e.code == 401:
                raise ApiError("API key is invalid or missing a permission (Voices: Read).")
            if e.code == 403:
                raise ApiError("Request refused (API key permission or IP restriction).")
            raise ApiError(f"HTTP {e.code}: {body[:300]}")
        except urllib.error.URLError as e:
            if attempt < retries - 1:
                time.sleep(delay)
                delay *= 2
                continue
            raise ApiError(f"Network error: {e}")
    raise ApiError("Could not reach the API.")


def shared_voices(params):
    key = config.api_key()
    if not key:
        raise ApiError("ELEVENLABS_API_KEY is not set. Add it in Settings or in .env.")
    pairs = []
    for k, v in params.items():
        for item in (v if isinstance(v, list) else [v]):
            if item not in (None, ""):
                pairs.append((k, item))
    url = config.API_BASE + "/v1/shared-voices?" + urllib.parse.urlencode(pairs)
    return get_json(url, headers={"xi-api-key": key})


def find_voice(voice_id, voice_name=""):
    """Return the Voice Library entry for voice_id, or raise."""
    for term in [voice_id, voice_name]:
        if not term:
            continue
        result = shared_voices({"page_size": 100, "search": term, "sort": "trending"})
        for voice in result.get("voices") or []:
            if voice.get("voice_id") == voice_id:
                return voice
    raise ApiError("Voice not found in the Voice Library. Check the Voice ID and that the voice is shared publicly.")


def rank_in(filters, voice_id, max_pages=500, progress=None, label="rank"):
    """Trending rank of voice_id within a filtered Voice Library query. Returns (rank|None, total, requests)."""
    page_size = 100
    total = None
    for page in range(max_pages):
        result = shared_voices({**filters, "page_size": page_size, "page": page, "sort": "trending"})
        total = result.get("total_count")
        voices = result.get("voices") or []
        if progress:
            pages = max(1, (int(total or len(voices) or 1) + page_size - 1) // page_size)
            progress(label, page + 1, pages)
        for i, voice in enumerate(voices):
            if voice.get("voice_id") == voice_id:
                return page * page_size + i + 1, total, page + 1
        if not result.get("has_more"):
            return None, total, page + 1
    return None, total, max_pages


def total_count(filters=None):
    result = shared_voices({**(filters or {}), "page_size": 1, "page": 0, "sort": "created_date"})
    return int(result.get("total_count") or 0)


# --- voice creators (unique public owners) ---------------------------------------

LANGUAGE_CREATORS_MAX_VOICES = 5000   # daily sync counts creators only for languages up to this size


def count_creators(filters, max_voices=None, delay=0.0, progress=None, label="creators"):
    """Unique creators (public_owner_id) in a filtered Voice Library query, in one go (no resume).

    Returns (creators|None, voices, requests). creators is None when the pool is larger than max_voices.
    """
    owners, voices_seen, page = set(), 0, 0
    while True:
        result = shared_voices({**filters, "page_size": 100, "page": page, "sort": "created_date"})
        total = int(result.get("total_count") or 0)
        if page == 0 and max_voices is not None and total > max_voices:
            return None, total, 1
        voices = result.get("voices") or []
        for voice in voices:
            voices_seen += 1
            if voice.get("public_owner_id"):
                owners.add(voice["public_owner_id"])
        page += 1
        if progress:
            progress(label, page, max(page, (total + 99) // 100))
        if not result.get("has_more") or not voices:
            return len(owners), max(total, voices_seen), page
        if delay:
            time.sleep(delay)


def published_date(voice):
    raw = voice.get("date_unix")
    if raw in (None, ""):
        return None
    try:
        ts = float(raw)
        if ts > 10_000_000_000:
            ts /= 1000.0
        return dt.datetime.fromtimestamp(ts, tz=dt.timezone.utc).astimezone().date().isoformat()
    except (TypeError, ValueError, OverflowError):
        return None


def sync(conn, progress=None):
    """Fetch today's numbers and store them in snapshots. Returns the stored values."""
    s = db.get_settings(conn)
    voice_id = s["voice_id"].strip()
    if not voice_id:
        raise ApiError("Set your Voice ID in Settings first.")
    if progress:
        progress("voice", 0, 1)
    voice = find_voice(voice_id, s["voice_name"])

    language = (s["language"] or voice.get("language") or "").strip().lower()
    use_case = (s["use_case"] or voice.get("use_case") or "").strip()
    updates = {}
    if not s["language"] and language:
        updates["language"] = language
    if not s["use_case"] and use_case:
        updates["use_case"] = use_case
    if not s["voice_name"] and voice.get("name"):
        updates["voice_name"] = voice["name"]
    # The publish date is not filled in from the API: the date ElevenLabs keeps is not always the day you count from,
    # so you enter it yourself in Settings.
    if updates:
        db.set_settings(conn, updates)

    out = {
        "synced_at": db.now_iso(),
        "voice_name": voice.get("name"),
        "cloned_by_count": voice.get("cloned_by_count"),
        "usage_7d": voice.get("usage_character_count_7d"),
        "usage_1y": voice.get("usage_character_count_1y"),
        "library_category": voice.get("category"),
    }
    codes = []
    for item in voice.get("verified_languages") or []:
        code = str(item.get("language") or "").lower()
        if code and code not in codes:
            codes.append(code)
    out["verified_languages"] = codes

    requests = 1
    if language:
        out["language_rank"], out["language_total"], n = rank_in({"language": language}, voice_id, progress=progress, label="language")
        requests += n
    if language and use_case:
        out["language_category_rank"], out["language_category_total"], n = rank_in(
            {"language": language, "use_cases": [use_case]}, voice_id, progress=progress, label="language_category")
        requests += n
    if language:
        out["language_creators"], _, n = count_creators({"language": language}, max_voices=LANGUAGE_CREATORS_MAX_VOICES,
                                                        progress=progress, label="creators_language")
        requests += n
    if use_case:
        out["world_category_rank"], out["world_category_total"], n = rank_in(
            {"use_cases": [use_case]}, voice_id, progress=progress, label="world_category")
        requests += n
    out["world_total_voices"] = total_count()
    requests += 1

    db.upsert_snapshot(conn, db.today(), out)
    out["api_requests"] = requests
    return out


def fetch_usd_jpy(conn):
    """Reference USD/JPY rate from frankfurter.app (ECB data). Free, no key."""
    payload = get_json("https://api.frankfurter.app/latest?from=USD&to=JPY")
    rate = float(payload["rates"]["JPY"])
    date = payload.get("date") or db.today()
    db.set_settings(conn, {"usd_jpy_rate": rate, "usd_jpy_rate_date": date})
    return {"rate": rate, "date": date}
