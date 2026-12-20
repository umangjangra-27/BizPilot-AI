"""Search only configured indexes. Never dereference result links or member URLs."""

import html
import os
import re
from datetime import date
from urllib.parse import quote, urlsplit

import httpx
from fastapi import HTTPException

from ..intelligence import Evidence, Filters, Options


def clean(text, limit=1800):
    if not isinstance(text, str):
        return ""
    text = html.unescape(text[:20000])
    text = re.sub(r"(?is)<(script|style)\b[^>]*>.*?</\1\s*>", " ", text)
    text = re.sub(r"<[^>]*>|[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]", " ", text)
    return " ".join(text.split())[:limit]


def options():
    providers = ["crossref"]
    if os.getenv("SEARXNG_URL"):
        providers.append("searxng")
    default = os.getenv("RESEARCH_PROVIDER", "crossref")
    return Options(
        providers=providers,
        default=default if default in providers else "crossref",
        local_ai=bool(os.getenv("LOCAL_CHAT_MODEL")),
    )


def plan(question, filters):
    base = " ".join(
        s for s in [question, filters.focus if filters.focus != "general" else "", filters.region] if s
    )
    angles = [
        "",
        "customer demand adoption",
        "market risks constraints",
        "competitors alternatives pricing",
        "growth opportunities emerging trends",
    ]
    if filters.focus in ("competitors", "pricing"):
        angles = [
            "",
            "product features target customers",
            "public pricing plans",
            "positioning alternatives",
            "market risks differentiation",
        ]
    return [
        (base + " " + a).strip()
        for a in angles[: {"quick": 1, "standard": 3, "deep": 5}[filters.depth]]
    ]


def published(parts):
    if not isinstance(parts, list) or not parts:
        return None
    try:
        date(*[int(p) for p in (parts + [1, 1])[:3]])
        return "-".join(str(int(n)).zfill(4 if i == 0 else 2) for i, n in enumerate(parts[:3]))
    except (ValueError, TypeError, OverflowError):
        return None


def publication(hit):
    doi = hit["DOI"]
    if not re.fullmatch(r"10\.\d{4,9}/\S+", doi, re.I):
        return None
    publisher = clean(hit.get("publisher"), 200)
    stamp = published(hit.get("published", {}).get("date-parts", [[]])[0])
    abstract = clean(hit.get("abstract"))
    return Evidence(
        title=clean(hit["title"][0], 200),
        url="https://doi.org/" + quote(doi, safe="/"),
        publisher=publisher or None,
        published=stamp,
        excerpt=abstract or f"Bibliographic metadata only. {publisher} {stamp or ''} DOI {doi}",
    )


def web_result(hit):
    stamp = str(hit.get("publishedDate", ""))[:10]
    return Evidence(
        title=clean(hit["title"], 200),
        url=hit["url"],
        excerpt=clean(hit.get("content")),
        published=published(stamp.split("-")) if re.fullmatch(r"\d{4}-\d{2}-\d{2}", stamp) else None,
        publisher=clean(hit.get("publisher"), 200) or None,
    )


def retrieve(query: str, filters: Filters, legacy=False):
    cross = filters.provider == "crossref"
    count = 3 if legacy or filters.depth == "quick" else 5
    if cross:
        url = "https://api.crossref.org/works"
        params = {
            "query.title" if legacy else "query.bibliographic": query,
            "rows": count,
            "select": "title,DOI,publisher,published" + ("" if legacy else ",abstract"),
        }
        if filters.since:
            params["filter"] = f"from-pub-date:{filters.since}-01-01"
    else:
        base = os.getenv("SEARXNG_URL", "").rstrip("/")
        origin = urlsplit(base)
        if (
            not origin.hostname
            or origin.username
            or origin.password
            or origin.query
            or origin.fragment
            or not (
                origin.scheme == "https"
                or (origin.scheme == "http" and origin.hostname in {"127.0.0.1", "localhost", "::1"})
            )
        ):
            raise HTTPException(503, "Web search is not configured")
        url = base + "/search"
        params = {"q": query, "format": "json", "categories": "general", "safesearch": 2}
    try:
        response = httpx.get(url, params=params, timeout=15, follow_redirects=False)
        response.raise_for_status()
        if len(response.content) > 3_000_000:
            raise ValueError()
        raw = response.json()
        items = raw["message"]["items"] if cross else raw["results"]
        if not isinstance(items, list):
            raise ValueError()
    except (httpx.HTTPError, KeyError, ValueError, TypeError):
        raise HTTPException(
            502, "Search provider unavailable. Retry or add a source manually."
        ) from None
    found = {}
    for hit in items[:40]:
        try:
            item = publication(hit) if cross else web_result(hit)
            if not item or (
                filters.since and (not item.published or int(item.published[:4]) < filters.since)
            ):
                continue
            found.setdefault(str(item.url).split("#")[0], item)
            if len(found) >= count:
                break
        except (KeyError, IndexError, TypeError, ValueError, AttributeError):
            continue
    return list(found.values())
