from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, Response

from bizdb.models.operations import Project, Task

from ..dependencies import Paging, Read, Write
from ..repository import change, collection, create, get
from ..schemas import Page, ProjectOut, TaskIn, TaskOut, TaskPatch, Title

router = APIRouter()
active = Project.archived_at.is_(None)


@router.get("/projects", tags=["projects"])
def projects(c: Read, p: Paging) -> Page[ProjectOut]:
    return collection(c, Project, p, active)


@router.post("/projects", tags=["projects"], status_code=201)
def add_project(c: Write, data: Title) -> ProjectOut:
    return create(c, Project, title=data.title)


@router.patch("/projects/{id}", tags=["projects"])
def edit_project(id: UUID, c: Write, data: Title) -> ProjectOut:
    return change(c, get(c, Project, id, active, lock=True), data)


@router.delete("/projects/{id}", tags=["projects"], status_code=204)
def archive(id: UUID, c: Write):
    get(c, Project, id, active, lock=True).archived_at = datetime.now(UTC)
    return Response(status_code=204)


@router.get("/tasks", tags=["tasks"])
def tasks(c: Read, p: Paging, project_id: UUID | None = None) -> Page[TaskOut]:
    return collection(
        c, Task, p, Task.project.has(active), Task.project_id == project_id if project_id else True
    )


@router.post("/tasks", tags=["tasks"], status_code=201)
def add_task(c: Write, data: TaskIn) -> TaskOut:
    get(c, Project, data.project_id, active, lock=True)
    return create(c, Task, **data.model_dump())


@router.patch("/tasks/{id}", tags=["tasks"])
def update_task(id: UUID, c: Write, data: TaskPatch) -> TaskOut:
    if data.project_id:
        get(c, Project, data.project_id, active, lock=True)
    return change(c, get(c, Task, id, Task.project.has(active), lock=True), data)


@router.delete("/tasks/{id}", tags=["tasks"], status_code=204)
def remove_task(id: UUID, c: Write):
    c.s.delete(get(c, Task, id, Task.project.has(active), lock=True))
    c.s.flush()
    return Response(status_code=204)
