from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, Request, Response
from sqlalchemy import select

from bizdb.models.ai import Conversation as Chat
from bizdb.models.ai import Message

from ..dependencies import Paging, Read, Throttle, Write
from ..repository import collection, create, get, page
from ..schemas import ChatIn, ChatOut, Page, ProjectOut, Thread, Title
from ..services.assistant import answer

router = APIRouter(prefix="/assistant", tags=["assistant"])
active = Chat.archived_at.is_(None)


@router.post("/conversations", status_code=201)
def start(c: Write, data: Title) -> ProjectOut:
    return create(c, Chat, profile_id=c.user.id, title=data.title)


@router.get("/conversations")
def conversations(c: Read, p: Paging) -> Page[ProjectOut]:
    return collection(c, Chat, p, active)


@router.get("/conversations/{id}")
def detail(id: UUID, c: Read, p: Paging) -> Thread:
    row = get(c, Chat, id, active)
    query = (
        select(Message)
        .where(Message.workspace_id == c.wid, Message.conversation_id == id)
        .order_by(Message.updated_at, Message.role.desc(), Message.id)
    )
    return Thread(**ProjectOut.model_validate(row).model_dump(), messages=page(c.s, query, p))


@router.delete("/conversations/{id}", status_code=204)
def archive(id: UUID, c: Write):
    get(c, Chat, id, active, lock=True).archived_at = datetime.now(UTC)
    return Response(status_code=204)


@router.post("/chat", status_code=201, dependencies=[Throttle])
def reply(data: ChatIn, c: Write, request: Request) -> ChatOut:
    chat = get(c, Chat, data.conversation_id, active, lock=True)
    create(c, Message, conversation_id=chat.id, role="user", body=data.message)
    result = answer(c, data.message, request.app.state.transport)
    chat.updated_at = datetime.now(UTC)
    return create(c, Message, conversation_id=chat.id, role="assistant", body=result)
