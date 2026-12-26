from datetime import datetime
from decimal import Decimal
from typing import Annotated, Generic, Literal, TypeVar
from uuid import UUID

from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    HttpUrl,
    StringConstraints,
    model_validator,
)


class Model(BaseModel):
    model_config = ConfigDict(extra="forbid", from_attributes=True, str_strip_whitespace=True)


Name = Annotated[str, StringConstraints(min_length=1, max_length=200)]
Body = Annotated[str, StringConstraints(min_length=1, max_length=50000)]
Money = Annotated[Decimal, Field(max_digits=20, decimal_places=4, allow_inf_nan=False)]
Role = Literal["owner", "admin", "member", "viewer"]
State = Literal["todo", "in_progress", "blocked", "done"]
T = TypeVar("T")


class Page(Model, Generic[T]):
    items: list[T]
    limit: int
    offset: int
    has_more: bool


class Patch(Model):
    @model_validator(mode="after")
    def valid_changes(self):
        if not self.model_fields_set or any(
            getattr(self, k) is None and k not in {"due_at", "assignee_id", "description"}
            for k in self.model_fields_set
        ):
            raise ValueError("Provide at least one valid change")
        return self


class Id(Model):
    id: UUID


class Record(Id):
    created_at: datetime
    updated_at: datetime


class ProfileIn(Model):
    display_name: Name


class Me(Id):
    display_name: str | None


class SpaceIn(Model):
    name: Name


class Space(Id, SpaceIn):
    role: Role


class Invite(Model):
    profile_id: UUID
    role: Literal["admin", "member", "viewer"]


class Member(Id, Invite):
    workspace_id: UUID


class Title(Model):
    title: Name


class ProjectOut(Record, Title):
    pass


class TaskIn(Title):
    project_id: UUID
    status: State = "todo"
    priority: int = Field(3, ge=1, le=5)
    assignee_id: UUID | None = None
    due_at: AwareDatetime | None = None


class TaskPatch(Patch):
    title: Name | None = None
    project_id: UUID | None = None
    status: State | None = None
    priority: int | None = Field(None, ge=1, le=5)
    assignee_id: UUID | None = None
    due_at: AwareDatetime | None = None


class TaskOut(Record, TaskIn):
    pass


CURRENCIES = "AED ARS AUD BDT BGN BHD BRL CAD CHF CLP CNY COP CZK DKK EGP EUR GBP HKD HUF IDR ILS INR JPY KES KRW KWD LKR MXN MYR NGN NOK NPR NZD OMR PHP PKR PLN QAR RON SAR SEK SGD THB TRY TWD UAH USD VND ZAR".split()


class AccountIn(Model):
    name: Name
    currency: str = Field(pattern="^[A-Z]{3}$")


class AccountOut(Record, AccountIn):
    pass


class EntryIn(Model):
    account_id: UUID
    amount: Money
    occurred_at: AwareDatetime
    description: Name | None = None
    external_ref: Name | None = None

    category: Name = "Uncategorized"
    notes: str | None = Field(None, max_length=2000)
    project_id: UUID | None = None
    product: Name | None = None


class EntryPatch(Model):
    amount: Money | None = None
    occurred_at: AwareDatetime | None = None
    description: Name | None = None

    category: Name | None = None
    external_ref: Name | None = None
    project_id: UUID | None = None
    product: Name | None = None
    notes: str | None = Field(None, max_length=2000)

    @model_validator(mode="after")
    def changed(self):
        if not self.model_fields_set or any(
            getattr(self, k) is None
            for k in self.model_fields_set & {"category", "amount", "occurred_at"}
        ):
            raise ValueError("Missing transaction changes")
        return self


class EntryOut(Record, EntryIn):
    origin: Literal["manual", "import"]


class Total(Model):
    currency: str
    revenue: Decimal
    expenses: Decimal
    net: Decimal


class Trend(Model):
    month: str
    currency: str
    amount: Decimal


class Counts(Model):
    projects: int
    tasks: int
    completed: int


class Overview(Counts):
    balances: list[Total]


class Section(Title):
    body: Body


class PlanIn(Title):
    business_id: UUID
    status: Literal["draft", "active", "finalized"] = "draft"
    sections: list[Section] = Field(default_factory=list, max_length=45)


class PlanPatch(Patch):
    title: Name | None = None
    revision: int | None = Field(None, ge=0)
    status: Literal["draft", "active", "finalized"] | None = None
    sections: list[Section] | None = Field(None, max_length=45)


class PlanOut(PlanIn, Record):
    revision: int


class Named(Id, SpaceIn):
    pass


class ContentIn(Title):
    campaign_id: UUID
    body: Body


class ContentOut(Record, ContentIn):
    pass


class ContentPatch(Patch):
    title: Name | None = None
    body: Body | None = None


class Campaign(SpaceIn):
    objective: Body


class ReportIn(Title):
    body: Body


class ReportOut(Record, ReportIn):
    pass


class Source(Title):
    url: HttpUrl
    excerpt: Annotated[str, StringConstraints(min_length=1, max_length=1800)]


class ResearchIn(Model):
    query: Name
    sources: list[Source] = Field(min_length=1, max_length=12)


class ResearchOut(ReportOut):
    session_id: UUID


class ChatFocus(Model):
    kind: Literal["project", "task"]
    id: UUID


class ChatIn(Model):
    conversation_id: UUID
    focus: ChatFocus | None = None
    message: Annotated[str, StringConstraints(min_length=1, max_length=4000)]


class ChatOut(Record):
    conversation_id: UUID
    role: str
    body: str


class Thread(ProjectOut):
    messages: Page[ChatOut]


class DocumentOut(Record):
    file_name: str
    media_type: str
    uploaded_by: UUID
    size_bytes: int
    upload_status: Literal["pending", "ready", "failed"]


class Analysis(Record):
    document_id: UUID
    status: str
    result: dict[str, int | str] | None


class ServiceStatus(Model):
    storage: bool
    assistant: str
    research: str
    redis: bool


class PlanStatus(Id):
    plan: str
    status: str


class Problem(Model):
    error: str
    code: str
    request_id: str
