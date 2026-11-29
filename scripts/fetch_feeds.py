#!/usr/bin/env python3
"""Download the feeds listed in feeds.config.json into public/feed.json.

No API keys. A feed that fails keeps its previous episodes so one bad
download does not wipe the list.
"""

from __future__ import annotations

import hashlib
import json
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from html import unescape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONFIG_PATH = ROOT / "feeds.config.json"
OUTPUT_PATH = ROOT / "public" / "feed.json"

UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)
TIMEOUT = 45
MAX_BYTES = 30_000_000


def local(tag: str) -> str:
    if not isinstance(tag, str):
        return ""
    return tag.rsplit("}", 1)[-1]


def text_of(elem: ET.Element) -> str:
    return unescape("".join(elem.itertext())).strip()


def strip_html(value: str) -> str:
    value = re.sub(r"(?is)<script.*?>.*?</script>", " ", value or "")
    value = re.sub(r"(?is)<style.*?>.*?</style>", " ", value)
    value = re.sub(r"(?s)<[^>]+>", " ", value)
    value = unescape(value)
    value = re.sub(r"\s+", " ", value).strip()
    if len(value) > 420:
        value = value[:417].rsplit(" ", 1)[0] + "…"
    return value


def parse_date(value: str | None) -> datetime | None:
    if not value:
        return None
    raw = value.strip()
    if not raw:
        return None
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        try:
            dt = parsedate_to_datetime(raw)
        except (TypeError, ValueError, IndexError):
            return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def parse_duration(value: str | None) -> int | None:
    if not value:
        return None
    raw = value.strip()
    if not raw:
        return None
    if re.fullmatch(r"\d+(\.\d+)?", raw):
        return int(float(raw))
    parts = raw.split(":")
    if not 2 <= len(parts) <= 3:
        return None
    try:
        nums = [int(float(part)) for part in parts]
    except ValueError:
        return None
    if len(nums) == 3:
        hours, minutes, seconds = nums
        return hours * 3600 + minutes * 60 + seconds
    minutes, seconds = nums
    return minutes * 60 + seconds


def download(url: str) -> bytes:
    request = urllib.request.Request(
        url,
        headers={
            "User-Agent": UA,
            "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml, text/html, */*",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
            data = response.read(MAX_BYTES + 1)
            final_url = response.geturl()
    except urllib.error.HTTPError as error:
        body = error.read(400).decode("utf-8", "replace").strip().replace("\n", " ")
        raise RuntimeError(f"HTTP {error.code} from {url}. {body[:180]}") from error
    except urllib.error.URLError as error:
        raise RuntimeError(f"Could not reach {url}. {error.reason}") from error
    if len(data) > MAX_BYTES:
        raise RuntimeError(f"{url} is larger than {MAX_BYTES} bytes.")
    if not data:
        raise RuntimeError(f"{url} returned an empty file.")
    if "Just a moment" in data[:800].decode("utf-8", "replace"):
        raise RuntimeError(
            f"Cloudflare blocked {final_url}. No usable feed could be downloaded."
        )
    return data


def descendants(elem: ET.Element, name: str) -> list[ET.Element]:
    return [child for child in elem.iter() if local(child.tag) == name]


def first_attr(elements: list[ET.Element], names: tuple[str, ...]) -> str | None:
    for elem in elements:
        for name in names:
            value = elem.attrib.get(name)
            if value:
                return value.strip()
    return None


def channel_image(data: bytes) -> str | None:
    head = data[:100_000].decode("utf-8", "replace")
    match = re.search(r"itunes:image[^>]*href=['\"]([^'\"]+)['\"]", head)
    if match:
        return unescape(match.group(1))
    match = re.search(r"<url>\s*(https?://[^<\s]+)\s*</url>", head)
    if match:
        return unescape(match.group(1))
    return None


def youtube_id(url: str) -> str | None:
    match = re.search(r"[?&]v=([\w-]{6,})", url)
    if match:
        return match.group(1)
    match = re.search(r"youtu\.be/([\w-]{6,})", url)
    if match:
        return match.group(1)
    return None


def rumble_embed(url: str) -> str | None:
    match = re.search(r"rumble\.com/(v[0-9a-z]+)", url, re.I)
    if not match:
        return None
    return f"https://rumble.com/embed/{match.group(1)}/"


def item_id(url: str) -> str:
    return hashlib.sha1(url.encode("utf-8")).hexdigest()[:16]


def useful_link(link: str | None) -> str | None:
    """Ignore a show homepage that is identical for every episode."""
    if not link:
        return None
    parsed = urllib.parse.urlparse(link.strip())
    if parsed.scheme not in ("http", "https"):
        return None
    if parsed.path in ("", "/"):
        return None
    return link.strip()


def extract_feed_item(elem: ET.Element, fallback_image: str | None) -> dict | None:
    titles = descendants(elem, "title")
    title = text_of(titles[0]) if titles else ""
    if not title:
        return None

    link = None
    for child in descendants(elem, "link"):
        rel = child.attrib.get("rel", "alternate")
        href = child.attrib.get("href")
        if href and rel in ("alternate", "self"):
            link = href.strip()
            if rel == "alternate":
                break
        elif not link and href:
            link = href.strip()
        elif not link and text_of(child).startswith("http"):
            link = text_of(child)
    if not link:
        guids = descendants(elem, "guid")
        if guids and (guids[0].attrib.get("isPermaLink", "true") != "false"):
            guid = text_of(guids[0])
            if guid.startswith("http"):
                link = guid

    published = None
    for name in ("pubDate", "published", "updated", "date"):
        found = descendants(elem, name)
        if found:
            published = parse_date(text_of(found[0]))
            if published:
                break
    if not published:
        return None

    image = first_attr(descendants(elem, "image"), ("href",))
    if not image:
        image = first_attr(descendants(elem, "thumbnail"), ("url", "href"))
    if not image:
        image = fallback_image

    audio_url = None
    video_file = None
    for child in descendants(elem, "enclosure") + descendants(elem, "content"):
        url = child.attrib.get("url")
        if not url:
            continue
        mime = (child.attrib.get("type") or "").lower()
        if mime.startswith("image"):
            image = image or url
            continue
        if mime.startswith("video"):
            video_file = video_file or url
            continue
        if mime.startswith("audio") or re.search(r"\.(mp3|m4a|aac|ogg)(\?|$)", url, re.I):
            audio_url = audio_url or url
            continue
        if local(child.tag) == "enclosure" and not audio_url and not video_file:
            audio_url = url

    # Some hosts publish no episode page, or the same homepage on every episode.
    link = useful_link(link) or audio_url or video_file
    if not link:
        return None

    video_key = youtube_id(link)
    if not image and video_key:
        image = f"https://i.ytimg.com/vi/{video_key}/hqdefault.jpg"

    summary = ""
    for name in ("summary", "description", "subtitle"):
        found = descendants(elem, name)
        if found:
            summary = strip_html(text_of(found[0]))
            if summary:
                break

    duration = None
    durations = descendants(elem, "duration")
    if durations:
        duration = parse_duration(text_of(durations[0]) or durations[0].attrib.get("seconds"))

    embed = None
    if video_key:
        embed = f"https://www.youtube.com/embed/{video_key}?playsinline=1"
    elif "rumble.com" in link:
        embed = rumble_embed(link)

    return {
        "title": title,
        "url": link,
        "audioUrl": audio_url,
        "videoFile": video_file,
        "embedUrl": embed,
        "thumbnail": image,
        "publishedAt": published.isoformat(),
        "durationSeconds": duration,
        "summary": summary or None,
    }


def parse_xml_feed(data: bytes, limit: int) -> list[dict]:
    image = channel_image(data)
    # Drop characters that make the XML parser abort.
    cleaned = re.sub(
        rb"[\x00-\x08\x0b\x0c\x0e-\x1f]",
        b"",
        data,
    )
    try:
        root = ET.fromstring(cleaned)
    except ET.ParseError as error:
        raise RuntimeError(f"The feed is not valid XML. {error}") from error

    entries = [elem for elem in root.iter() if local(elem.tag) in ("item", "entry")]
    if not entries:
        raise RuntimeError("The feed has no episodes or videos.")

    items: list[dict] = []
    for elem in entries:
        if len(items) >= max(limit * 2, limit):
            break
        parsed = extract_feed_item(elem, image)
        if parsed:
            items.append(parsed)
    items.sort(key=lambda item: item["publishedAt"], reverse=True)
    return items[:limit]


def parse_rumble(data: bytes, limit: int) -> list[dict]:
    html = data.decode("utf-8", "replace")
    if "Just a moment" in html[:1000] or "cf-browser-verification" in html[:2000]:
        raise RuntimeError("Cloudflare blocked the Rumble channel page.")
    scripts = re.findall(
        r'<script type="application/json">\s*(.*?)\s*</script>',
        html,
        flags=re.S,
    )
    found: list[dict] = []
    seen: set[str] = set()

    def walk(node: object) -> None:
        if isinstance(node, dict):
            url = node.get("url")
            title = node.get("title")
            uploaded = node.get("upload_date")
            if (
                isinstance(url, str)
                and isinstance(title, str)
                and isinstance(uploaded, str)
                and "rumble.com/" in url
                and re.search(r"/v[0-9a-z]+", url, re.I)
                and not node.get("is_short")
                and node.get("visibility", "public") == "public"
            ):
                clean = url.split("?", 1)[0]
                if clean not in seen:
                    seen.add(clean)
                    published = parse_date(uploaded)
                    if published:
                        duration = node.get("duration")
                        thumb = node.get("thumb") if isinstance(node.get("thumb"), str) else None
                        found.append(
                            {
                                "title": title.strip(),
                                "url": clean,
                                "audioUrl": None,
                                "videoFile": None,
                                "embedUrl": rumble_embed(clean),
                                "thumbnail": thumb,
                                "publishedAt": published.isoformat(),
                                "durationSeconds": int(duration) if isinstance(duration, (int, float)) else None,
                                "summary": None,
                            }
                        )
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    for raw in scripts:
        try:
            walk(json.loads(raw))
        except json.JSONDecodeError:
            continue
    if not found:
        raise RuntimeError("The Rumble page did not include a video list.")
    found.sort(key=lambda item: item["publishedAt"], reverse=True)
    return found[:limit]


def load_previous() -> dict:
    if not OUTPUT_PATH.exists():
        return {}
    try:
        return json.loads(OUTPUT_PATH.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return {}


def stamp(person: dict, feed: dict, item: dict, stale: bool) -> dict:
    stamped = {
        "id": item_id(f"{feed['id']}|{item['url']}"),
        "feedId": feed["id"],
        "personId": person["id"],
        "personName": person["name"],
        "showName": person["show"],
        "color": person["color"],
        "kind": feed["kind"],
        "source": feed["source"],
        "title": item["title"],
        "url": item["url"],
        "audioUrl": item.get("audioUrl"),
        "videoFile": item.get("videoFile"),
        "embedUrl": item.get("embedUrl"),
        "thumbnail": item.get("thumbnail"),
        "publishedAt": item["publishedAt"],
        "durationSeconds": item.get("durationSeconds"),
        "summary": item.get("summary"),
        "stale": stale,
    }
    return stamped


def main() -> int:
    config = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    previous = load_previous()
    old_items = previous.get("items") or []
    old_by_feed: dict[str, list[dict]] = {}
    for item in old_items:
        old_by_feed.setdefault(item.get("feedId"), []).append(item)

    items: list[dict] = []
    errors: list[dict] = []
    feed_reports: list[dict] = []
    people_out = []

    for person in config["people"]:
        people_out.append(
            {
                "id": person["id"],
                "name": person["name"],
                "show": person["show"],
                "color": person["color"],
                "home": person.get("home"),
                "note": person.get("note", ""),
            }
        )
        for feed in person["feeds"]:
            limit = int(feed.get("limit") or 8)
            try:
                data = download(feed["url"])
                parser = feed.get("parser") or "feed"
                skips = [str(value).lower() for value in feed.get("skipTitles") or []]
                fetch_limit = limit + (10 if skips else 0)
                if parser == "rumble-channel":
                    parsed = parse_rumble(data, fetch_limit)
                elif parser == "feed":
                    parsed = parse_xml_feed(data, fetch_limit)
                else:
                    raise RuntimeError(f"Unknown parser '{parser}'.")
                if skips:
                    parsed = [
                        item
                        for item in parsed
                        if not any(skip in item["title"].lower() for skip in skips)
                    ][:limit]
                else:
                    parsed = parsed[:limit]
                if not parsed:
                    raise RuntimeError("The feed parsed, but it had no usable episodes.")
                stamped = [stamp(person, feed, item, stale=False) for item in parsed]
                items.extend(stamped)
                feed_reports.append(
                    {
                        "id": feed["id"],
                        "personId": person["id"],
                        "personName": person["name"],
                        "source": feed["source"],
                        "kind": feed["kind"],
                        "url": feed["url"],
                        "parser": parser,
                        "ok": True,
                        "stale": False,
                        "itemCount": len(stamped),
                        "error": None,
                    }
                )
                print(f"OK  {person['name']} / {feed['source']}: {len(stamped)} items")
                print(f"    newest: {stamped[0]['publishedAt']}  {stamped[0]['title'][:90]}")
            except Exception as error:  # noqa: BLE001 - one bad feed should not stop the rest
                message = str(error)
                carried = old_by_feed.get(feed["id"]) or []
                if carried:
                    items.extend(carried)
                errors.append(
                    {
                        "feedId": feed["id"],
                        "personName": person["name"],
                        "source": feed["source"],
                        "message": message,
                        "keptPrevious": bool(carried),
                    }
                )
                feed_reports.append(
                    {
                        "id": feed["id"],
                        "personId": person["id"],
                        "personName": person["name"],
                        "source": feed["source"],
                        "kind": feed["kind"],
                        "url": feed["url"],
                        "parser": feed.get("parser") or "feed",
                        "ok": False,
                        "stale": bool(carried),
                        "itemCount": len(carried),
                        "error": message,
                    }
                )
                print(f"ERR {person['name']} / {feed['source']}: {message}", file=sys.stderr)

    items.sort(key=lambda item: item.get("publishedAt") or "", reverse=True)
    ids = [item["id"] for item in items]
    if len(ids) != len(set(ids)):
        print("Two episodes ended up with the same id. The list would repeat a card.", file=sys.stderr)
        return 1
    payload = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "people": people_out,
        "feeds": feed_reports,
        "errors": errors,
        "items": items,
    }

    if not items:
        print("No episodes were downloaded, and there was nothing saved to keep.", file=sys.stderr)
        return 1

    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_PATH.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {len(items)} items to {OUTPUT_PATH.relative_to(ROOT)}")
    missing = [
        person["name"]
        for person in people_out
        if not any(item["personId"] == person["id"] for item in items)
    ]
    if missing:
        print("MISSING: " + ", ".join(missing), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
