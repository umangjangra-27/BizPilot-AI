import logging
from datetime import UTC, datetime, timedelta
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request, Response, UploadFile
from sqlalchemy import select, text

from bizdb.access import workspace_session
from bizdb.models.ai import Document, DocumentAnalysisJob

from ..dependencies import Paging, Read, Throttle, Write, engine
from ..repository import collection, create, get
from ..schemas import Analysis, DocumentOut, Page
from ..services.documents import inspect_upload, validate
from ..services.integrations import supabase

router = APIRouter(prefix="/documents", tags=["documents"])
active = Document.archived_at.is_(None)
bucket = "/storage/v1/object/bizpilot-documents/"


@router.post("/upload", status_code=201)
def upload(request: Request, c: Write, file: UploadFile) -> DocumentOut:
    name, mime, body = inspect_upload(file)
    # Storage's RLS check runs on a different database connection. Commit the reservation first.
    with workspace_session(engine(request), c.user, c.wid, "member") as reservation:
        doc = Document(
            workspace_id=c.wid,
            uploaded_by=c.user.id,
            file_name=name,
            media_type=mime,
            size_bytes=len(body),
            upload_status="pending",
        )
        reservation.add(doc)
        reservation.flush()
    try:
        supabase(
            request,
            "POST",
            bucket + doc.storage_key,
            content=body,
            headers={"Content-Type": mime, "x-upsert": "false"},
        )
    except HTTPException:
        with workspace_session(engine(request), c.user, c.wid, "member") as failed:
            failed.get(Document, doc.id).upload_status = "failed"
        raise
    row = get(c, Document, doc.id, active, lock=True)
    row.upload_status = "ready"
    c.s.flush()
    return row


@router.get("")
def documents(c: Read, p: Paging) -> Page[DocumentOut]:
    return collection(c, Document, p, active)


@router.get("/{id}")
def metadata(id: UUID, c: Read) -> DocumentOut:
    return get(c, Document, id, active)


@router.delete("/{id}", status_code=204)
def archive(id: UUID, c: Write):
    row = get(c, Document, id, active)
    if row.uploaded_by != c.user.id and c.role == "member":
        raise HTTPException(403, "Only the uploader or an administrator can archive this file")
    get(c, Document, id, active, lock=True).archived_at = datetime.now(UTC)
    return Response(status_code=204)


def statistics(content):
    return {
        "characters": len(content),
        "words": len(content.split()),
        "lines": len(content.splitlines()),
    }


def complete_job(db, user, wid, job_id, content):
    try:
        result = statistics(content)
        with workspace_session(db, user, wid, "member") as s:
            job = s.get(DocumentAnalysisJob, job_id, with_for_update=True)
            if job is None or job.status != "pending":
                return
            doc = s.get(Document, job.document_id)
            if doc.archived_at is not None:
                job.status = "failed"
                return
            job.result = result
            job.status = "completed"
    except Exception as exc:
        logging.getLogger("uvicorn.error").error("Analysis %s failed: %s", job_id, type(exc).__name__)
        try:
            with workspace_session(db, user, wid, "member") as s:
                job = s.get(DocumentAnalysisJob, job_id, with_for_update=True)
                if job and job.status == "pending":
                    job.status = "failed"
        except Exception:
            logging.getLogger("uvicorn.error").error("Could not persist job status for %s", job_id)


@router.get("/{id}/analysis")
def analysis_state(id: UUID, c: Read) -> Analysis:
    get(c, Document, id, active)
    latest = c.s.scalar(
        select(DocumentAnalysisJob)
        .where(DocumentAnalysisJob.workspace_id == c.wid, DocumentAnalysisJob.document_id == id)
        .order_by(DocumentAnalysisJob.created_at.desc())
        .limit(1)
    )
    if not latest:
        raise HTTPException(404, "No analysis submitted")
    return latest


@router.post("/{id}/analyse", dependencies=[Throttle], responses={202: {"model": Analysis}})
def analyse(
    id: UUID,
    c: Write,
    request: Request,
    response: Response,
    jobs: BackgroundTasks,
    background: bool = False,
) -> Analysis:
    c.s.execute(text("SELECT pg_advisory_xact_lock(hashtextextended(:object, 0))"), {"object": str(id)})
    row = get(c, Document, id, active)
    if row.upload_status != "ready":
        raise HTTPException(409, "Upload is not ready")
    previous = c.s.scalar(
        select(DocumentAnalysisJob)
        .where(
            DocumentAnalysisJob.workspace_id == c.wid,
            DocumentAnalysisJob.document_id == id,
            DocumentAnalysisJob.status.in_(["completed", "pending"]),
        )
        .order_by(DocumentAnalysisJob.created_at.desc())
        .limit(1)
    )
    if previous and previous.status == "completed":
        return previous
    if previous:
        if previous.created_at > datetime.now(UTC) - timedelta(minutes=5):
            response.status_code = 202
            return previous
        previous.status = "failed"
    raw = supabase(
        request, "GET", "/storage/v1/object/authenticated/bizpilot-documents/" + row.storage_key
    )
    if len(raw) != row.size_bytes:
        raise HTTPException(502, "Object metadata mismatch")
    content = validate(raw, row.media_type)
    if background:
        job = create(c, DocumentAnalysisJob, document_id=id, status="pending")
        response.status_code = 202
        jobs.add_task(complete_job, engine(request), c.user, c.wid, job.id, content)
        return job
    return create(
        c, DocumentAnalysisJob, document_id=id, status="completed", result=statistics(content)
    )
