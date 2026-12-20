import os

import httpx
from fastapi import HTTPException


def supabase(request, method, path, **kwargs):
    headers = {
        "apikey": os.environ["SUPABASE_PUBLISHABLE_KEY"],
        "Authorization": "Bearer " + request.state.token,
        **kwargs.pop("headers", {}),
    }
    try:
        with httpx.Client(
            transport=request.app.state.transport,
            timeout=httpx.Timeout(12, connect=4),
            follow_redirects=False,
        ) as client:
            with client.stream(
                method, os.environ["SUPABASE_URL"].rstrip("/") + path, headers=headers, **kwargs
            ) as response:
                response.raise_for_status()
                if method == "GET":
                    data = bytearray()
                    for chunk in response.iter_bytes(65536):
                        if len(data) + len(chunk) > 5_000_000:
                            raise HTTPException(502, "Storage object exceeds the allowed size")
                        data.extend(chunk)
                    return bytes(data)
    except httpx.TimeoutException:
        raise HTTPException(504, "Supabase timed out") from None
    except httpx.HTTPError:
        raise HTTPException(502, "Supabase request failed") from None
