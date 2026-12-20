import json
from contextlib import contextmanager
from uuid import uuid4

import psycopg
import pytest
import sqlalchemy as sa

from bizdb.access import (
    Principal,
    create_project,
    create_workspace,
    runtime_engine,
    similar_chunks,
    workspace_session,
)
from bizdb.models.ai import AiFeedback, Conversation, Document, DocumentChunk, Message
from bizdb.models.finance import FinancialAccount, SubscriptionRecord
from bizdb.models.identity import ActivityLog, Profile, Workspace, WorkspaceMember
from bizdb.models.operations import Project, Task


@pytest.fixture(scope="module")
def team(db):
    url, storage, _ = db
    engine = runtime_engine()
    owner, admin, member, viewer, other = [Principal(uuid4()) for _ in range(5)]
    if storage:
        with psycopg.connect(url) as c:
            for user in (owner, admin, member, viewer, other):
                c.execute("insert into auth.users values(%s)", (user.id,))
    w = create_workspace(engine, owner, "Owner", "Alpha")
    second = create_workspace(engine, owner, "Owner", "Bravo")
    for user, role in [(admin, "admin"), (member, "member"), (viewer, "viewer"), (other, "outsider")]:
        create_workspace(engine, user, role, "Personal")
        if user != other:
            with workspace_session(engine, owner, w, "owner") as s:
                s.add(WorkspaceMember(workspace_id=w, profile_id=user.id, role=role))
    try:
        yield engine, w, second, owner, admin, member, viewer, other
    finally:
        engine.dispose()


def test_membership_and_profiles(team):
    e, w, second, owner, admin, member, viewer, other = team
    for user, minimum in [(other, "viewer"), (viewer, "member"), (member, "admin"), (admin, "owner")]:
        with pytest.raises(PermissionError), workspace_session(e, user, w, minimum):
            pytest.fail("Admitted without access")
    with workspace_session(e, owner, w) as s:
        assert s.scalars(sa.select(Profile.id)).all() == [owner.id]
        assert s.scalars(sa.select(Workspace.id)).all() == [w]
        assert len(s.get(Workspace, w).members) == 4
        assert s.get(Workspace, second) is None
        assert s.scalar(sa.text("SELECT current_user")) == "bizpilot_app"
    with e.connect() as c:
        assert c.scalar(sa.text("SELECT current_user")) == "test_api"
        assert not c.scalar(sa.text("SELECT current_setting('request.jwt.claims',true)"))


def test_role_escalation_and_rls(team):
    e, w, second, owner, admin, member, viewer, other = team
    with workspace_session(e, admin, w) as s:
        assert (
            s.execute(
                sa.update(WorkspaceMember)
                .where(WorkspaceMember.profile_id == admin.id)
                .values(role="owner")
            ).rowcount
            == 0
        )
    with workspace_session(e, owner, w) as s:
        assert (
            s.execute(sa.delete(WorkspaceMember).where(WorkspaceMember.profile_id == owner.id)).rowcount
            == 0
        )
    for user, row in [
        (viewer, Project(workspace_id=w, title="blocked")),
        (admin, WorkspaceMember(workspace_id=w, profile_id=other.id, role="member")),
        (owner, WorkspaceMember(workspace_id=w, profile_id=other.id, role="owner")),
        (owner, ActivityLog(workspace_id=w, action="forge", entity_type="tasks", entity_id=uuid4())),
        (owner, Project(workspace_id=second, title="incorrect scope")),
    ]:
        with pytest.raises(sa.exc.DBAPIError), workspace_session(e, user, w) as s:
            s.add(row)
    with e.begin() as c:
        c.execute(sa.text("SET LOCAL ROLE bizpilot_app"))
        assert not c.scalar(sa.text("SELECT count(*) FROM bizpilot.projects"))
        assert not c.scalar(sa.text("SELECT count(*) FROM bizpilot.workspace_members"))


def test_crud_audit_and_relationships(team):
    e, w, _, owner, admin, member, viewer, other = team
    project = create_project(e, member, w, "Launch", ["Write brief"])
    with workspace_session(e, member, w) as s:
        task = s.get(Project, project).tasks[0]
        tid = task.id
        task.status = "done"
    with workspace_session(e, viewer, w) as s:
        assert s.get(Task, tid).status == "done"
        assert s.execute(sa.delete(Task).where(Task.id == tid)).rowcount == 0
    with workspace_session(e, member, w) as s:
        s.delete(s.get(Task, tid))
    with workspace_session(e, admin, w) as s:
        assert s.get(Task, tid) is None
        assert set(
            s.scalars(
                sa.select(ActivityLog.action).where(
                    ActivityLog.entity_id == tid, ActivityLog.actor_id == member.id
                )
            )
        ) == {"INSERT", "UPDATE", "DELETE"}


def test_rollback_and_foreign_keys(team):
    e, w, second, owner, admin, member, viewer, other = team
    pid = create_project(e, owner, second, "Separate", [])
    with pytest.raises(sa.exc.IntegrityError, match="foreign key"), workspace_session(e, owner, w) as s:
        s.add(Task(workspace_id=w, project_id=pid, title="Cross-tenant reference"))
    with pytest.raises(sa.exc.IntegrityError):
        create_project(e, member, w, "Rollback example", ["ok", "  "])
    with workspace_session(e, owner, w) as s:
        assert not s.scalar(sa.select(Project.id).where(Project.title == "Rollback example"))
    with pytest.raises(sa.exc.IntegrityError), workspace_session(e, owner, w) as s:
        s.add(FinancialAccount(workspace_id=w, name="Bad currency", currency="usd"))


def test_private_chat(team):
    e, w, _, owner, admin, member, viewer, other = team
    with workspace_session(e, member, w) as s:
        chat = Conversation(workspace_id=w, title="Private", profile_id=member.id)
        s.add(chat)
        s.flush()
        msg = Message(workspace_id=w, conversation_id=chat.id, role="user", body="Private question")
        s.add(msg)
        s.flush()
        s.add(AiFeedback(workspace_id=w, message_id=msg.id, rating=4))
    with workspace_session(e, owner, w) as s:
        assert s.get(Conversation, chat.id) is None and s.get(Message, msg.id) is None
        assert not s.scalar(sa.select(AiFeedback.id))
    with pytest.raises(sa.exc.DBAPIError), workspace_session(e, admin, w) as s:
        s.add(Message(workspace_id=w, conversation_id=chat.id, role="assistant", body="spoof"))


def test_finance_and_billing(team, db):
    e, w, _, owner, admin, member, viewer, other = team
    with workspace_session(e, admin, w) as s:
        s.add(FinancialAccount(workspace_id=w, name="Cash", currency="INR"))
    with psycopg.connect(db[0]) as c:
        c.execute(
            "insert into bizpilot.subscription_records(workspace_id,plan,provider_ref,status) values (%s,'Pro','test-ref','active')",
            (w,),
        )
    for user in (owner, admin, member, viewer):
        with workspace_session(e, user, w) as s:
            assert bool(s.scalar(sa.select(FinancialAccount.id))) == (user in (owner, admin))
            assert bool(s.scalar(sa.select(SubscriptionRecord.id))) == (user == owner)
    with pytest.raises(sa.exc.DBAPIError), workspace_session(e, owner, w) as s:
        s.add(SubscriptionRecord(workspace_id=w, plan="Fake", provider_ref="bad", status="active"))


def test_embeddings(team):
    e, w, _, owner, admin, member, viewer, other = team
    vector = [1.0] + [0.0] * 767
    with workspace_session(e, member, w) as s:
        doc = Document(
            workspace_id=w,
            file_name="notes.txt",
            media_type="text/plain",
            size_bytes=60,
            uploaded_by=member.id,
        )
        s.add(doc)
        s.flush()
        s.add(
            DocumentChunk(
                workspace_id=w, document_id=doc.id, position=0, embedding=vector, body="sample"
            )
        )
    with workspace_session(e, viewer, w) as s:
        if s.scalar(sa.text("select exists(select from pg_extension where extname='vector')")):
            assert similar_chunks(s, w, vector)[0].body == "sample"
        else:
            with pytest.raises(RuntimeError):
                similar_chunks(s, w, vector)
    with pytest.raises(sa.exc.IntegrityError), workspace_session(e, member, w) as s:
        s.add(
            DocumentChunk(workspace_id=w, document_id=doc.id, position=1, embedding=[1.0], body="bad")
        )


def test_storage(team, db):
    e, w, _, owner, admin, member, viewer, other = team
    if not db[1]:
        with psycopg.connect(db[0]) as c:
            assert c.execute("select to_regclass('storage.objects')").fetchone()[0] is None
        return
    with workspace_session(e, member, w) as s:
        doc = Document(
            workspace_id=w,
            file_name="internal.txt",
            media_type="text/plain",
            size_bytes=60,
            uploaded_by=member.id,
        )
        s.add(doc)

    @contextmanager
    def storage(user):
        with psycopg.connect(db[0]) as c:
            c.execute("SET LOCAL ROLE authenticated" if user else "SET LOCAL ROLE anon")
            c.execute(
                "SELECT set_config('request.jwt.claims',%s,true)",
                (json.dumps({"sub": str(user.id)}) if user else "{}",),
            )
            yield c

    insert = "INSERT INTO storage.objects VALUES('bizpilot-documents',%s)"
    with storage(member) as c:
        c.execute(insert, (doc.storage_key,))
    for user in (viewer, member, other, None):
        with storage(user) as c:
            assert bool(c.execute("SELECT * FROM storage.objects").fetchall()) == (
                user in (member, viewer)
            )
            assert c.execute("DELETE FROM storage.objects").rowcount == 0
        with pytest.raises(psycopg.errors.InsufficientPrivilege), storage(user) as c:
            c.execute(insert, (doc.storage_key + ("/bad" if user == member else ""),))
