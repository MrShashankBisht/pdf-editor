export type ToolType =
  | 'select'
  | 'hand'
  | 'edit_text'
  | 'add_text'
  | 'image'
  | 'shape'
  | 'icon'
  | 'draw'
  | 'highlight'
  | 'underline'
  | 'strikethrough'
  | 'sticky_note'
  | 'comment'
  | 'stamp'
  | 'signature'
  | 'whiteout'
  | 'redact'
  | 'measure';

export type ShapeKind =
  | 'rect'
  | 'rounded_rect'
  | 'circle'
  | 'ellipse'
  | 'line'
  | 'arrow'
  | 'triangle'
  | 'polygon'
  | 'star';

export type LeftSidebarTab =
  | 'pages'
  | 'text'
  | 'images'
  | 'shapes'
  | 'icons'
  | 'annotations'
  | 'layers'
  | 'tools';

export type LayerType =
  | 'text'
  | 'image'
  | 'shape'
  | 'icon'
  | 'freehand'
  | 'whiteout'
  | 'highlight'
  | 'underline'
  | 'strikethrough'
  | 'sticky_note'
  | 'comment'
  | 'stamp'
  | 'signature'
  | 'measurement';

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LayerItem {
  id: string;
  name: string;
  type: LayerType;
  pageIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  visible: boolean;
  locked: boolean;
  groupId?: string;
  zIndex: number;

  // Text properties
  text?: string;
  fontFamily?: string;
  fontSize?: number;
  color?: string;
  backgroundColor?: string;
  borderColor?: string;
  borderWidth?: number;
  padding?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  align?: 'left' | 'center' | 'right' | 'justify';
  lineHeight?: number;
  charSpacing?: number;

  // Shape / Vector / Icon properties
  shapeKind?: ShapeKind;
  fillColor?: string;
  strokeColor?: string;
  strokeWidth?: number;
  cornerRadius?: number;
  sides?: number;
  points?: [number, number][];
  svgMarkup?: string;

  // Image / Signature properties
  imageDataUrl?: string;
  flipX?: boolean;
  flipY?: boolean;
  crop?: CropRect;
  aspectRatio?: number;
  maintainAspectRatio?: boolean;

  // Annotation / Stamp
  stampLabel?: string;
  author?: string;
  saveAsNativeAnnotation?: boolean;
}

export interface TextEditEntry {
  id: string;
  blockId: string;
  name: string;
  pageIndex: number;
  origBbox: [number, number, number, number];
  origText: string;
  newText: string;
  fontFamily: string;
  fontSize: number;
  colorHex: string;
  backgroundColor?: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikethrough: boolean;
  align: 'left' | 'center' | 'right' | 'justify';
  lineHeight: number;
  charSpacing: number;
  opacity: number;
  rotation: number;
  mode: 'native' | 'overlay';
  targetBbox: [number, number, number, number];
  visible: boolean;
  locked: boolean;
}

export interface ImageEditEntry {
  id: string;
  imageId: string;
  name: string;
  pageIndex: number;
  origBbox: [number, number, number, number];
  imageDataUrl?: string;
  removeOnly: boolean;
  keepAspectRatio: boolean;
  opacity: number;
  rotation: number;
  flipX: boolean;
  flipY: boolean;
  borderColor?: string;
  borderWidth: number;
  visible: boolean;
  locked: boolean;
}

export interface RedactionEntry {
  id: string;
  name: string;
  pageIndex: number;
  bbox: [number, number, number, number];
  fillColor: string;
  overlayText?: string;
  visible: boolean;
  locked: boolean;
}

export interface TextSpanInfo {
  text: string;
  bbox: [number, number, number, number];
  origin: [number, number];
  font_name: string;
  font_family: string;
  font_size: number;
  color_hex: string;
  is_bold: boolean;
  is_italic: boolean;
  is_monospaced: boolean;
  flags: number;
}

export interface TextBlockInfo {
  id: string;
  page_index: number;
  text: string;
  bbox: [number, number, number, number];
  font_name: string;
  font_family: string;
  font_size: number;
  color_hex: string;
  is_bold: boolean;
  is_italic: boolean;
  line_height: number;
  spans: TextSpanInfo[];
}

export interface ImageInfo {
  id: string;
  xref: number;
  page_index: number;
  bbox: [number, number, number, number];
  width: number;
  height: number;
  colorspace: string;
}

export interface PageInspection {
  page_index: number;
  width: number;
  height: number;
  rotation: number;
  mediabox: [number, number, number, number];
  cropbox: [number, number, number, number];
  label?: string | null;
  text_blocks: TextBlockInfo[];
  images: ImageInfo[];
}

export interface DocumentInspection {
  document_id: string;
  page_count: number;
  metadata: Record<string, unknown>;
  pages: PageInspection[];
}

export interface SearchHit {
  page_index: number;
  bbox: [number, number, number, number];
  snippet: string;
}

export interface UserProfile {
  id: string;
  email?: string | null;
  display_name: string;
  is_guest: boolean;
  created_at: string;
}

export interface EditorSessionPayload {
  layers: LayerItem[];
  textEdits: TextEditEntry[];
  imageEdits: ImageEditEntry[];
  redactions: RedactionEntry[];
}

export interface DocumentRecord {
  id: string;
  title: string;
  original_filename: string;
  file_size: number;
  page_count: number;
  is_encrypted: boolean;
  current_version: number;
  metadata_json: Record<string, unknown>;
  editor_state_json?: EditorSessionPayload;
  created_at: string;
  updated_at: string;
}

export interface VersionRecord {
  id: string;
  document_id: string;
  version_number: number;
  label: string;
  file_size: number;
  created_at: string;
}

export interface WatermarkConfig {
  enabled: boolean;
  text: string;
  fontSize: number;
  color: string;
  opacity: number;
  rotation: number;
}

export interface HeaderFooterConfig {
  enabled: boolean;
  headerLeft: string;
  headerCenter: string;
  headerRight: string;
  footerLeft: string;
  footerCenter: string;
  footerRight: string;
  fontSize: number;
  color: string;
}

export interface PageNumberConfig {
  enabled: boolean;
  position:
    | 'bottom-center'
    | 'bottom-right'
    | 'bottom-left'
    | 'top-center'
    | 'top-right'
    | 'top-left';
  formatTemplate: string;
  startNumber: number;
  fontSize: number;
  color: string;
}

export interface SecurityExportConfig {
  encryptPassword: string;
  ownerPassword: string;
  flattenAnnotations: boolean;
  compress: boolean;
  scrubMetadata: boolean;
}

export interface ExportRequestPayload {
  text_replacements: unknown[];
  image_replacements: unknown[];
  overlays: unknown[];
  redactions: unknown[];
  watermark: Record<string, unknown> | null;
  header_footer: Record<string, unknown> | null;
  page_numbers: Record<string, unknown> | null;
  security: Record<string, unknown>;
  commit_to_working: boolean;
  version_label: string | null;
}
