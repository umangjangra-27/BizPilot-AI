"""Local task queries, or an operator-hosted Ollama model selected by environment."""

import os

import httpx
from fastapi import HTTPException
from sqlalchemy import select

from bizdb.models.operations import Project, Task

from . import embedded, inference
from .analytics import counts


def answer(c, message, transport):
    metrics = counts(c)
    summary = (
        f"{metrics.projects} active projects, {metrics.tasks} tasks, {metrics.completed} completed."
    )
    prompt = message.lower()
    model = os.getenv("LOCAL_CHAT_MODEL")
    if model == embedded.NAME:
        return inference.generate(
            "You are BizPilot, a business assistant. Give a concise practical answer. "
            "Do not invent records. Workspace counts: " + summary,
            message,
        )
    if model:
        try:
            with httpx.Client(timeout=20, transport=transport) as client:
                response = client.post(
                    "http://127.0.0.1:11434/api/chat",
                    json={
                        "model": model,
                        "stream": False,
                        "options": {"num_predict": 512},
                        "messages": [
                            {
                                "role": "system",
                                "content": "Answer using these workspace counts. " + summary,
                            },
                            {"role": "user", "content": message},
                        ],
                    },
                )
                response.raise_for_status()
                text = response.json()["message"]["content"]
                if not isinstance(text, str) or not text.strip():
                    raise ValueError()
                return text[:50000]
        except (httpx.HTTPError, ValueError, TypeError, KeyError):
            raise HTTPException(502, "Local assistant unavailable") from None
    if "task" in prompt or "priorit" in prompt:
        tasks = c.s.scalars(
            select(Task)
            .where(
                Task.workspace_id == c.wid,
                Task.status != "done",
                Task.project.has(Project.archived_at.is_(None)),
            )
            .order_by(Task.priority, Task.due_at.nullslast(), Task.id)
            .limit(8)
        ).all()
        return (
            summary
            + "\n"
            + (
                "Open tasks by priority and due date\n" + "\n".join("- " + t.title for t in tasks)
                if tasks
                else "No open tasks."
            )
        )
    if "project" in prompt:
        titles = c.s.scalars(
            select(Project.title)
            .where(Project.workspace_id == c.wid, Project.archived_at.is_(None))
            .order_by(Project.created_at.desc())
            .limit(10)
        )
        return summary + "\n" + "\n".join("- " + x for x in titles)
    return summary + " I can list active projects or prioritize open tasks. General chat is offline."
