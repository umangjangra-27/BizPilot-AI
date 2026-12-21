"""Expose the workspace API through the same origin as the React application."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "database"))

from database.api.main import app as app  # noqa: E402
