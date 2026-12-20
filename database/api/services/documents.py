import csv
import io
import re
import unicodedata
from pathlib import PurePosixPath

from fastapi import HTTPException

LIMIT = 5_000_000
MIMES = {".txt": "text/plain", ".csv": "text/csv"}


def inspect_upload(file):
    name = unicodedata.normalize("NFKC", file.filename or "").replace(chr(92), "/").split("/")[-1]
    name = re.sub(r"[^\w .()-]", "_", name).strip(" .")
    extension = PurePosixPath(name).suffix.lower()
    mime = MIMES.get(extension)
    if not name or len(name) > 180 or not mime or file.content_type != mime:
        raise HTTPException(415, "Use a UTF-8 .txt or .csv with its matching content type")
    data = file.file.read(LIMIT + 1)
    validate(data, mime)
    return name, mime, data


def validate(data, mime):
    if len(data) > LIMIT:
        raise HTTPException(413, "File exceeds 5 MB")
    try:
        text = data.decode("utf-8-sig")
        if not text.strip() or re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", text):
            raise ValueError()
        if mime == "text/csv":
            rows = csv.reader(io.StringIO(text), strict=True)
            width = len(next(rows))
            if width < 1 or width > 256 or any(len(r) != width for r in rows if r):
                raise ValueError()
        return text
    except (ValueError, csv.Error, StopIteration):
        raise HTTPException(422, "Invalid UTF-8 text or inconsistent CSV rows") from None
