"""Render the same saved revision in plain text, PDF and Word without fetching content."""

import re
from html import escape
from io import BytesIO
from pathlib import Path

from docx import Document
from docx.shared import Pt, RGBColor
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph, SimpleDocTemplate

from ..planning import BLOCKS, HORIZONS, QUADRANTS


def blocks(plan):
    yield 1, plan.title
    state = {"draft": "Draft", "active": "In progress", "finalized": "Finalized"}[plan.status]
    yield 0, f"{state}    /    Version {plan.revision}    /    {plan.updated_at.date()}"
    yield (
        0,
        "Planning assumptions and suggestions require validation. Financial projections are estimates.",
    )
    yield 2, "Business overview"
    for key, value in plan.intake.model_dump().items():
        if value:
            yield 0, f"{key.capitalize()} · {value}"
    for section in plan.sections:
        yield 2, section.title
        yield 0, section.body
    if plan.swot:
        yield 2, "SWOT analysis"
        for key in QUADRANTS:
            for item in plan.swot:
                if item.quadrant == key:
                    yield 3, key.title()
                    yield 0, item.body
                    if item.reasoning:
                        yield 0, "Reasoning · " + item.reasoning
    if plan.canvas:
        yield 2, "Business model canvas"
        for key, label in BLOCKS.items():
            items = [e.body for e in plan.canvas if e.block == key]
            if items:
                yield 3, label
                yield 0, "\n".join(items)
    if plan.goals or plan.milestones:
        yield 2, "Strategy and roadmap"
        for g in plan.goals:
            yield 0, HORIZONS[g.horizon] + " · " + g.body + (" (done)" if g.done else "")
        for m in sorted(plan.milestones, key=lambda m: m.due):
            yield 0, f"{m.due} · {m.body}" + (" (done)" if m.done else "")


def render(plan, fmt):
    rows = [
        (level, re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]", "", value))
        for level, value in blocks(plan)
    ]
    if fmt == "txt":
        return "text/plain", "\n\n".join(value for _, value in rows).encode()
    output = BytesIO()
    if fmt == "docx":
        doc = Document()
        doc.core_properties.title = plan.title
        doc.sections[0].footer.paragraphs[0].text = f"BizPilot AI     /     Version {plan.revision}"
        doc.styles["Normal"].font.size = Pt(11)
        for level, value in rows:
            if level:
                h = doc.add_heading(value, level - 1)
                h.runs[0].font.color.rgb = RGBColor.from_string("373A83")
            else:
                doc.add_paragraph(value)
        doc.save(output)
        return (
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            output.getvalue(),
        )

    def footer(canvas, doc):
        canvas.setFont("Helvetica", 9)
        canvas.setFillColor(HexColor("#515B80"))
        canvas.drawString(48, 28, f"BizPilot AI   /   v{plan.revision}")
        canvas.drawRightString(A4[0] - 48, 28, str(doc.page))

    font = next(
        (
            p
            for p in ("C:/Windows/Fonts/arial.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")
            if Path(p).is_file()
        ),
        "Vera.ttf",
    )
    if "PlanText" not in pdfmetrics.getRegisteredFontNames():
        pdfmetrics.registerFont(TTFont("PlanText", font))
    styles = [
        ParagraphStyle(
            f"Plan{i}",
            fontName="PlanText",
            fontSize=size,
            leading=size * 1.42,
            spaceBefore=8 if i else 0,
            spaceAfter=8,
            textColor=HexColor("#393C91" if i else "#1B263F"),
        )
        for i, size in enumerate([10, 22, 15, 12])
    ]
    story = [Paragraph(escape(value).replace("\n", "<br/>"), styles[level]) for level, value in rows]
    SimpleDocTemplate(
        output,
        pagesize=A4,
        title=plan.title,
        leftMargin=48,
        rightMargin=48,
        topMargin=50,
        bottomMargin=54,
    ).build(story, onFirstPage=footer, onLaterPages=footer)
    return "application/pdf", output.getvalue()
