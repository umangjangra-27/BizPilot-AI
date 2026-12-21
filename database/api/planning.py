"""Typed strategy documents. Sections with no text are virtual until filled."""

from datetime import date
from typing import Annotated, Literal
from uuid import UUID, uuid4

from pydantic import Field, StringConstraints, model_validator

from .schemas import Model, Name, Record, Section

TOPICS = (
    "Executive Summary",
    "Problem and Proposed Solution",
    "Product or Service",
    "Target Market",
    "Customer Personas",
    "Market Research",
    "Competitor Analysis",
    "Unique Value Proposition",
    "Business Model",
    "Marketing and Sales Strategy",
    "Operations Plan",
    "Team and Resources",
    "Financial Plan",
    "Risks and Mitigation",
    "Milestones and Roadmap",
)
BLOCKS = dict(
    segments="Customer Segments",
    value="Value Propositions",
    channels="Channels",
    relationships="Customer Relationships",
    revenue="Revenue Streams",
    resources="Key Resources",
    activities="Key Activities",
    partners="Key Partnerships",
    costs="Cost Structure",
)
HORIZONS = dict(
    objective="Objective",
    short="Short-term goal",
    long="Long-term goal",
    action="Next step",
    risk="Risk and mitigation",
)
QUADRANTS = ("strengths", "weaknesses", "opportunities", "threats")
Note = Annotated[str, StringConstraints(max_length=2000)]
Stage = Literal["", "Idea", "Planning", "Launch", "Growth"]
Status = Literal["draft", "active", "finalized"]


class Intake(Model):
    name: str = Field(default="", max_length=200)
    idea: Note = ""
    industry: Note = ""
    category: Note = ""
    customers: Note = ""
    geography: Note = ""
    stage: Stage = ""
    revenue: Note = ""
    budget: Note = ""
    goals: Note = ""


class Entry(Model):
    id: UUID = Field(default_factory=uuid4)
    body: str = Field(min_length=1, max_length=1200)


class Finding(Entry):
    quadrant: Literal["strengths", "weaknesses", "opportunities", "threats"]
    reasoning: Note = ""


class Block(Entry):
    block: Literal[
        "segments",
        "value",
        "channels",
        "relationships",
        "revenue",
        "resources",
        "activities",
        "partners",
        "costs",
    ]


class Goal(Entry):
    horizon: Literal["objective", "short", "long", "action", "risk"]
    done: bool = False


class Milestone(Entry):
    due: date
    done: bool = False


class Start(Model):
    title: Name = "Untitled plan"
    business_id: UUID | None = None
    intake: Intake = Field(default_factory=Intake)


class Document(Model):
    title: Name
    status: Status
    intake: Intake
    sections: list[Section] = Field(max_length=45)
    swot: list[Finding] = Field(max_length=80)
    canvas: list[Block] = Field(max_length=150)
    goals: list[Goal] = Field(max_length=80)
    milestones: list[Milestone] = Field(max_length=80)

    @model_validator(mode="after")
    def check_ids(self):
        for items in (self.swot, self.canvas, self.goals, self.milestones):
            if len({item.id for item in items}) != len(items):
                raise ValueError("Duplicate entry")
        return self


class Summary(Record):
    title: str
    status: Status
    revision: int


class Strategy(Document, Record):
    business_id: UUID
    revision: int


class Revision(Model):
    revision: int = Field(ge=0)


class Edit(Revision):
    title: Name | None = None
    status: Status | None = None
    intake: Intake | None = None
    sections: list[Section] | None = None
    swot: list[Finding] | None = None
    canvas: list[Block] | None = None
    goals: list[Goal] | None = None
    milestones: list[Milestone] | None = None

    @model_validator(mode="after")
    def fields(self):
        if len(self.model_fields_set) < 2 or any(
            getattr(self, k) is None for k in self.model_fields_set
        ):
            raise ValueError("Choose a field to edit")
        return self


Area = Literal["swot", "canvas", "goals", "milestones"]


class EntryChange(Revision):
    item: Finding | Block | Goal | Milestone
    position: int | None = Field(None, ge=0)


class Action(Revision):
    title: Name
    project_id: UUID | None = None


class Version(Record):
    revision: int


class Generation(Revision):
    kind: Literal["plan", "section", "swot"]
    section: Name | None = None
    batch: int | None = Field(None, ge=0, le=2)


class Suggestions(Model):
    sections: list[Section] = Field(default_factory=list)
    swot: list[Finding] = Field(default_factory=list)


class Catalog(Model):
    sections: list[str]
    blocks: dict[str, str]
    horizons: dict[str, str]
    quadrants: list[str]
    local_ai: bool
