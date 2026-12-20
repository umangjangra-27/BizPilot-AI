"""One-time operator task. Never expose the storage secret to the browser."""

import os

import httpx

BUCKET = "bizpilot-documents"


def provision(transport=None):
    base = httpx.URL(os.environ["SUPABASE_URL"])
    if base.scheme != "https" or not base.host or base.userinfo or base.query or base.fragment:
        raise ValueError("An HTTPS Supabase project URL is required")
    secret = os.environ["SUPABASE_SECRET_KEY"]
    headers = {"apikey": secret}
    if not secret.startswith("sb_secret_"):
        headers["Authorization"] = "Bearer " + secret
    with httpx.Client(
        base_url=base.join("/storage/v1/"),
        headers=headers,
        transport=transport,
        timeout=15,
        follow_redirects=False,
    ) as client:
        path = "bucket/" + BUCKET
        response = client.get(path)
        if response.status_code == 404 or (
            response.status_code == 400 and response.json().get("message") == "Bucket not found"
        ):
            client.post(
                "bucket", json={"id": BUCKET, "name": BUCKET, "public": False}
            ).raise_for_status()
            response = client.get(path)
        response.raise_for_status()
        data = response.json()
        if data.get("public") is not False or data.get("id") != BUCKET or data.get("name") != BUCKET:
            raise RuntimeError("Unexpected bucket settings. No existing bucket was modified.")


if __name__ == "__main__":
    provision()
    print("Private document bucket verified.")
