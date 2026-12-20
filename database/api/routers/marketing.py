from uuid import UUID

from fastapi import APIRouter

from bizdb.models.operations import MarketingCampaign as Campaign
from bizdb.models.operations import MarketingContent as Content

from ..dependencies import Paging, Read, Write
from ..repository import change, collection, create, get
from ..schemas import Campaign as CampaignIn
from ..schemas import ContentIn, ContentOut, ContentPatch, Named, Page

router = APIRouter(prefix="/marketing", tags=["marketing"])


@router.post("/campaigns", status_code=201)
def campaign(c: Write, data: CampaignIn) -> Named:
    return create(c, Campaign, **data.model_dump())


@router.get("/campaigns")
def campaigns(c: Read, p: Paging) -> Page[Named]:
    return collection(c, Campaign, p)


@router.post("/content", status_code=201)
def add(c: Write, data: ContentIn) -> ContentOut:
    get(c, Campaign, data.campaign_id)
    return create(c, Content, **data.model_dump())


@router.get("/content")
def content(c: Read, p: Paging) -> Page[ContentOut]:
    return collection(c, Content, p)


@router.patch("/content/{id}")
def update(id: UUID, c: Write, data: ContentPatch) -> ContentOut:
    return change(c, get(c, Content, id, lock=True), data)
