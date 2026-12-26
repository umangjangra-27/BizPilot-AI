"""Shared bounded local inference for connected workspace tools."""

import os

import httpx
from fastapi import HTTPException

from . import embedded


def model():
    name = os.getenv("LOCAL_CHAT_MODEL")
    if not name:
        raise HTTPException(503, "No local model is configured")
    return name


def generate(system, content, *, schema=None, max_tokens=360):
    payload = {
        "model": model(),
        "stream": False,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": content}],
        "options": {"num_predict": max_tokens, "temperature": 0.2},
    }
    if payload["model"] == embedded.NAME:
        body = "".join(
            embedded.stream(payload["messages"], max_tokens=max_tokens, schema=schema)
        ).strip()
        if not body or len(body) > 50000:
            raise HTTPException(502, "The model returned no usable draft. Please retry.")
        return body
    if max_tokens > 360:
        payload["options"].update(temperature=0, num_thread=4)
    if schema is not None:
        payload["format"] = schema
    try:
        r = httpx.post(
            "http://127.0.0.1:11434/api/chat",
            json=payload,
            timeout=160 if max_tokens > 360 else 85,
            trust_env=False,
        )
        r.raise_for_status()
        result = r.json()
        if not result.get("done") or result.get("done_reason") == "length":
            raise ValueError()
        body = result["message"]["content"].strip()
        if not body or len(body) > 50000:
            raise ValueError()
        return body
    except (httpx.HTTPError, KeyError, ValueError, TypeError, AttributeError):
        raise HTTPException(502, "The local model did not return a complete draft") from None
