"""Expose the workspace API through the same origin as the React application."""

import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "database"))

if os.getenv("VERCEL") == "1":
    os.environ.setdefault("LOCAL_CHAT_MODEL", "embedded:qwen3")

from database.api.main import app

# Vercel forwards the /api/v1/:path* capture as an extra query parameter.
app.state.vercel_rewrite = True
