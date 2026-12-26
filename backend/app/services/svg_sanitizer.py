"""SVG upload sanitizer to strip XSS, scripts, and external resource vectors."""

from __future__ import annotations

import re
import xml.etree.ElementTree as ET

from defusedxml import ElementTree as DefusedET
from fastapi import HTTPException

DISALLOWED_TAGS = {
    "script",
    "foreignobject",
    "iframe",
    "object",
    "embed",
    "audio",
    "video",
    "animate",
    "set",
}

URI_ATTRS = {"href", "{http://www.w3.org/1999/xlink}href", "src"}


def _local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1].lower()


def sanitize_svg(svg_text: str, max_bytes: int = 512 * 1024) -> str:
    """Validate and sanitize SVG XML markup, rejecting dangerous elements."""
    raw = svg_text.strip()
    if not raw or len(raw.encode("utf-8")) > max_bytes:
        raise HTTPException(status_code=400, detail="SVG is empty or exceeds 512 KB limit")

    try:
        root = DefusedET.fromstring(raw)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid SVG XML: {exc}") from exc

    if _local_name(root.tag) != "svg":
        raise HTTPException(status_code=400, detail="Root element must be <svg>")

    def _clean(el: ET.Element) -> None:
        # Remove disallowed child elements
        for child in list(el):
            if _local_name(child.tag) in DISALLOWED_TAGS:
                el.remove(child)
            else:
                _clean(child)

        # Strip event handlers and unsafe URIs
        for attr in list(el.attrib.keys()):
            lower_attr = attr.lower()
            if lower_attr.startswith("on"):
                del el.attrib[attr]
                continue
            val = el.attrib[attr].strip()
            if attr in URI_ATTRS or lower_attr.endswith("href"):
                if re.match(r"^(javascript:|data:text/html|http:|https:|//)", val, re.I):
                    del el.attrib[attr]
            if lower_attr == "style" and re.search(r"javascript:|expression\(|url\(", val, re.I):
                del el.attrib[attr]

    _clean(root)
    # Remove XML namespace prefixes noise cleanly
    return ET.tostring(root, encoding="unicode")
