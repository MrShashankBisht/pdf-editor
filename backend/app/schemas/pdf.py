"""Typed Pydantic v2 schemas for the PDF Editor API."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, EmailStr, Field

# ---------------------------------------------------------------------------
# Auth & User Schemas
# ---------------------------------------------------------------------------

class UserOut(BaseModel):
    id: str
    email: Optional[str] = None
    display_name: str
    is_guest: bool
    created_at: datetime


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    display_name: str = Field(default="User", min_length=1, max_length=120)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


# ---------------------------------------------------------------------------
# Document & Version Schemas
# ---------------------------------------------------------------------------

class DocumentOut(BaseModel):
    id: str
    title: str
    original_filename: str
    file_size: int
    page_count: int
    is_encrypted: bool
    current_version: int
    metadata_json: Dict[str, Any] = Field(default_factory=dict)
    created_at: datetime
    updated_at: datetime


class DocumentDetailOut(DocumentOut):
    editor_state_json: Dict[str, Any] = Field(default_factory=dict)


class DocumentRenameRequest(BaseModel):
    title: str = Field(min_length=1, max_length=255)


class SaveSessionRequest(BaseModel):
    editor_state_json: Dict[str, Any]
    create_version: bool = False
    version_label: Optional[str] = Field(default=None, max_length=255)


class VersionOut(BaseModel):
    id: str
    document_id: str
    version_number: int
    label: str
    file_size: int
    created_at: datetime


# ---------------------------------------------------------------------------
# PDF Inspection Schemas (PDF points, top-left origin matching PDF.js/PyMuPDF)
# ---------------------------------------------------------------------------

class TextSpanInfo(BaseModel):
    text: str
    bbox: List[float]  # [x0, y0, x1, y1]
    origin: List[float]  # [x, y]
    font_name: str
    font_family: str
    font_size: float
    color_hex: str
    is_bold: bool
    is_italic: bool
    is_monospaced: bool
    flags: int


class TextBlockInfo(BaseModel):
    id: str
    page_index: int
    text: str
    bbox: List[float]  # [x0, y0, x1, y1]
    font_name: str
    font_family: str
    font_size: float
    color_hex: str
    is_bold: bool
    is_italic: bool
    line_height: float
    spans: List[TextSpanInfo] = Field(default_factory=list)


class ImageInfo(BaseModel):
    id: str
    xref: int
    page_index: int
    bbox: List[float]  # [x0, y0, x1, y1]
    width: int
    height: int
    colorspace: str


class PageInspection(BaseModel):
    page_index: int
    width: float
    height: float
    rotation: int
    mediabox: List[float]
    cropbox: List[float]
    label: Optional[str] = None
    text_blocks: List[TextBlockInfo] = Field(default_factory=list)
    images: List[ImageInfo] = Field(default_factory=list)


class DocumentInspectionOut(BaseModel):
    document_id: str
    page_count: int
    metadata: Dict[str, Any]
    pages: List[PageInspection]


class SearchHit(BaseModel):
    page_index: int
    bbox: List[float]
    snippet: str


class SearchResponse(BaseModel):
    query: str
    total_hits: int
    hits: List[SearchHit]


# ---------------------------------------------------------------------------
# Export / Commit Operation Schemas
# ---------------------------------------------------------------------------

class TextReplacementOp(BaseModel):
    page_index: int = Field(ge=0)
    orig_bbox: List[float] = Field(min_length=4, max_length=4)
    new_text: str
    font_family: str = "Helvetica"
    font_size: float = Field(default=12.0, gt=0, le=500)
    color_hex: str = "#000000"
    background_color: Optional[str] = None
    bold: bool = False
    italic: bool = False
    underline: bool = False
    strikethrough: bool = False
    align: Literal["left", "center", "right", "justify"] = "left"
    line_height: float = Field(default=1.2, gt=0.5, le=5.0)
    char_spacing: float = Field(default=0.0, ge=-10.0, le=50.0)
    opacity: float = Field(default=1.0, ge=0.0, le=1.0)
    rotation: float = 0.0
    mode: Literal["native", "overlay"] = "native"
    target_bbox: Optional[List[float]] = None


class OverlayLayerOp(BaseModel):
    id: str
    type: Literal[
        "text",
        "image",
        "shape",
        "icon",
        "freehand",
        "whiteout",
        "highlight",
        "underline",
        "strikethrough",
        "sticky_note",
        "comment",
        "stamp",
        "signature",
        "measurement",
    ]
    page_index: int = Field(ge=0)
    x: float
    y: float
    width: float = Field(ge=0)
    height: float = Field(ge=0)
    rotation: float = 0.0
    opacity: float = Field(default=1.0, ge=0.0, le=1.0)
    visible: bool = True
    z_index: int = 0

    # Text fields
    text: Optional[str] = None
    font_family: str = "Helvetica"
    font_size: float = 14.0
    color: str = "#111827"
    background_color: Optional[str] = None
    border_color: Optional[str] = None
    border_width: float = 0.0
    padding: float = 4.0
    bold: bool = False
    italic: bool = False
    underline: bool = False
    strikethrough: bool = False
    align: Literal["left", "center", "right", "justify"] = "left"
    line_height: float = 1.25
    char_spacing: float = 0.0

    # Shape / SVG / Path fields
    shape_kind: Optional[
        Literal[
            "rect",
            "rounded_rect",
            "circle",
            "ellipse",
            "line",
            "arrow",
            "triangle",
            "polygon",
            "star",
        ]
    ] = None
    fill_color: Optional[str] = None
    stroke_color: Optional[str] = "#111827"
    stroke_width: float = 2.0
    corner_radius: float = 8.0
    sides: int = 5
    points: Optional[List[List[float]]] = None  # [[x, y], ...] relative or page coords
    svg_markup: Optional[str] = None

    # Image fields (base64 data URI or uploaded asset key)
    image_data_url: Optional[str] = None
    flip_x: bool = False
    flip_y: bool = False
    crop: Optional[Dict[str, float]] = None  # {x, y, width, height} normalized 0..1

    # Annotation / stamp fields
    stamp_label: Optional[str] = None
    author: Optional[str] = None
    save_as_native_annotation: bool = True


class ImageReplacementOp(BaseModel):
    page_index: int = Field(ge=0)
    orig_bbox: List[float] = Field(min_length=4, max_length=4)
    image_data_url: Optional[str] = None
    remove_only: bool = False
    keep_aspect_ratio: bool = True
    opacity: float = Field(default=1.0, ge=0.0, le=1.0)
    rotation: float = 0.0
    flip_x: bool = False
    flip_y: bool = False
    border_color: Optional[str] = None
    border_width: float = 0.0


class RedactionAreaOp(BaseModel):
    page_index: int = Field(ge=0)
    bbox: List[float] = Field(min_length=4, max_length=4)
    fill_color: str = "#000000"
    overlay_text: Optional[str] = None


class WatermarkOp(BaseModel):
    text: str = Field(min_length=1, max_length=200)
    font_size: float = Field(default=48.0, gt=4, le=300)
    color: str = "#9CA3AF"
    opacity: float = Field(default=0.25, ge=0.02, le=1.0)
    rotation: float = 45.0
    pages: Optional[List[int]] = None


class HeaderFooterOp(BaseModel):
    header_left: Optional[str] = None
    header_center: Optional[str] = None
    header_right: Optional[str] = None
    footer_left: Optional[str] = None
    footer_center: Optional[str] = None
    footer_right: Optional[str] = None
    font_size: float = 10.0
    color: str = "#374151"
    margin_y: float = 24.0


class PageNumberOp(BaseModel):
    position: Literal[
        "bottom-center",
        "bottom-right",
        "bottom-left",
        "top-center",
        "top-right",
        "top-left",
    ] = "bottom-center"
    format_template: str = "Page {page} of {total}"
    start_number: int = 1
    font_size: float = 10.0
    color: str = "#374151"


class SecurityExportOptions(BaseModel):
    encrypt_password: Optional[str] = Field(default=None, min_length=1, max_length=128)
    owner_password: Optional[str] = Field(default=None, min_length=1, max_length=128)
    flatten_annotations: bool = False
    compress: bool = False
    scrub_metadata: bool = False


class ExportRequest(BaseModel):
    text_replacements: List[TextReplacementOp] = Field(default_factory=list)
    image_replacements: List[ImageReplacementOp] = Field(default_factory=list)
    overlays: List[OverlayLayerOp] = Field(default_factory=list)
    redactions: List[RedactionAreaOp] = Field(default_factory=list)
    watermark: Optional[WatermarkOp] = None
    header_footer: Optional[HeaderFooterOp] = None
    page_numbers: Optional[PageNumberOp] = None
    security: SecurityExportOptions = Field(default_factory=SecurityExportOptions)
    commit_to_working: bool = False
    version_label: Optional[str] = None


class RedactionVerifyResult(BaseModel):
    verified: bool
    redacted_regions_count: int
    leaked_text_hits: List[Dict[str, Any]] = Field(default_factory=list)
    metadata_scrubbed: bool


# ---------------------------------------------------------------------------
# Page & Document Transformation Schemas
# ---------------------------------------------------------------------------

class ReorderPagesRequest(BaseModel):
    page_order: List[int] = Field(min_length=1)


class RotatePagesRequest(BaseModel):
    page_indices: List[int] = Field(min_length=1)
    angle: Literal[90, 180, 270, -90]


class DeletePagesRequest(BaseModel):
    page_indices: List[int] = Field(min_length=1)


class DuplicatePageRequest(BaseModel):
    page_index: int = Field(ge=0)


class InsertBlankPageRequest(BaseModel):
    after_page_index: int = Field(ge=-1)
    width: float = Field(default=595.276, gt=10, le=14400)
    height: float = Field(default=841.89, gt=10, le=14400)


class FindReplaceRequest(BaseModel):
    find_text: str = Field(min_length=1)
    replace_text: str
    case_sensitive: bool = False
    page_indices: Optional[List[int]] = None


class FindReplaceResponse(BaseModel):
    replacements_made: int
    pages_affected: List[int]


class PageLabelsRequest(BaseModel):
    start_page: int = Field(default=0, ge=0)
    style: Literal["D", "r", "R", "a", "A"] = "D"
    prefix: str = ""
    start_number: int = Field(default=1, ge=1)


class SplitPdfRequest(BaseModel):
    page_indices: List[int] = Field(min_length=1)
    filename: Optional[str] = None


# ---------------------------------------------------------------------------
# Admin Panel Schemas
# ---------------------------------------------------------------------------

class AdminLoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=1, max_length=256)


class AdminAuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    username: str


class AdminMeOut(BaseModel):
    username: str
    role: str = "admin"


class AdminOverviewOut(BaseModel):
    total_users: int
    registered_users: int
    guest_users: int
    total_documents: int
    active_documents: int
    deleted_documents: int
    total_versions: int
    total_audit_logs: int
    total_document_bytes: int
    storage_backend: str
    storage_location: str
    storage_object_count: int
    storage_total_bytes: int
    orphaned_object_count: int
    database_dialect: str
    max_upload_size_mb: int


class AdminUserOut(BaseModel):
    id: str
    email: Optional[str] = None
    display_name: str
    is_guest: bool
    document_count: int
    total_file_size: int
    created_at: datetime


class AdminDocumentOut(BaseModel):
    id: str
    owner_id: str
    owner_email: Optional[str] = None
    owner_display_name: str
    title: str
    original_filename: str
    original_storage_key: str
    working_storage_key: str
    file_size: int
    page_count: int
    is_encrypted: bool
    is_deleted: bool
    current_version: int
    metadata_json: Dict[str, Any] = Field(default_factory=dict)
    created_at: datetime
    updated_at: datetime


class AdminVersionOut(VersionOut):
    storage_key: str
    created_by: str


class AdminDocumentDetailOut(AdminDocumentOut):
    editor_state_json: Dict[str, Any] = Field(default_factory=dict)
    versions: List[AdminVersionOut] = Field(default_factory=list)


class AdminStorageObjectOut(BaseModel):
    key: str
    namespace: str
    size_bytes: int
    modified_at: Optional[datetime] = None
    orphaned: bool


class AdminStorageSummaryOut(BaseModel):
    backend: str
    location: str
    total_objects: int
    total_bytes: int
    orphaned_count: int
    objects: List[AdminStorageObjectOut]


class AdminAuditLogOut(BaseModel):
    id: str
    user_id: Optional[str] = None
    document_id: Optional[str] = None
    action: str
    details_json: Dict[str, Any] = Field(default_factory=dict)
    ip_address: Optional[str] = None
    created_at: datetime


class AdminDatabaseTableOut(BaseModel):
    name: str
    row_count: int
    columns: List[str]


class AdminTableRowsOut(BaseModel):
    table: str
    total_rows: int
    columns: List[str]
    rows: List[Dict[str, Any]]


class AdminCleanupOut(BaseModel):
    removed_files: int
