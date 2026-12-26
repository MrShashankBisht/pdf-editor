import type { LayerItem } from '../../types/editor';
import { sanitizeMarkupForPreview } from '../../utils/svgPreview';

interface OverlayRendererProps {
  layer: LayerItem;
  zoom: number;
}

function polygonPoints(w: number, h: number, sides: number): string {
  const cx = w / 2;
  const cy = h / 2;
  const rx = w / 2 - 2;
  const ry = h / 2 - 2;
  const pts: string[] = [];
  for (let i = 0; i < sides; i++) {
    const angle = -Math.PI / 2 + (2 * Math.PI * i) / sides;
    pts.push(`${(cx + rx * Math.cos(angle)).toFixed(1)},${(cy + ry * Math.sin(angle)).toFixed(1)}`);
  }
  return pts.join(' ');
}

function starPoints(w: number, h: number, spikes = 5): string {
  const cx = w / 2;
  const cy = h / 2;
  const rx = w / 2 - 2;
  const ry = h / 2 - 2;
  const pts: string[] = [];
  for (let i = 0; i < spikes * 2; i++) {
    const angle = -Math.PI / 2 + (Math.PI * i) / spikes;
    const factor = i % 2 === 0 ? 1 : 0.42;
    pts.push(
      `${(cx + rx * factor * Math.cos(angle)).toFixed(1)},${(cy + ry * factor * Math.sin(angle)).toFixed(1)}`
    );
  }
  return pts.join(' ');
}

export function OverlayRenderer({ layer, zoom }: OverlayRendererProps) {
  const w = Math.max(1, layer.width * zoom);
  const h = Math.max(1, layer.height * zoom);

  if (layer.type === 'text') {
    const decorations: string[] = [];
    if (layer.underline) decorations.push('underline');
    if (layer.strikethrough) decorations.push('line-through');
    return (
      <div
        className="h-full w-full overflow-hidden whitespace-pre-wrap break-words"
        style={{
          fontFamily: layer.fontFamily || 'Helvetica, Arial, sans-serif',
          fontSize: `${(layer.fontSize || 14) * zoom}px`,
          color: layer.color || '#111827',
          backgroundColor: layer.backgroundColor || 'transparent',
          border:
            layer.borderColor && (layer.borderWidth || 0) > 0
              ? `${(layer.borderWidth || 1) * zoom}px solid ${layer.borderColor}`
              : undefined,
          padding: `${(layer.padding ?? 4) * zoom}px`,
          fontWeight: layer.bold ? 700 : 400,
          fontStyle: layer.italic ? 'italic' : 'normal',
          textDecoration: decorations.join(' ') || 'none',
          textAlign: layer.align || 'left',
          lineHeight: layer.lineHeight || 1.25,
          letterSpacing: layer.charSpacing ? `${layer.charSpacing * zoom}px` : undefined,
        }}
      >
        {layer.text || 'Text'}
      </div>
    );
  }

  if (layer.type === 'whiteout') {
    return (
      <div
        className="h-full w-full border border-dashed border-slate-300/60"
        style={{ backgroundColor: layer.fillColor || layer.backgroundColor || '#ffffff' }}
      />
    );
  }

  if (layer.type === 'highlight') {
    return (
      <div
        className="h-full w-full mix-blend-multiply"
        style={{ backgroundColor: layer.fillColor || '#facc15', opacity: 0.45 }}
      />
    );
  }

  if (layer.type === 'underline') {
    return (
      <div className="flex h-full w-full items-end">
        <div
          className="w-full"
          style={{
            height: `${Math.max(2, 2 * zoom)}px`,
            backgroundColor: layer.color || '#2563eb',
          }}
        />
      </div>
    );
  }

  if (layer.type === 'strikethrough') {
    return (
      <div className="flex h-full w-full items-center">
        <div
          className="w-full"
          style={{
            height: `${Math.max(2, 2 * zoom)}px`,
            backgroundColor: layer.color || '#dc2626',
          }}
        />
      </div>
    );
  }

  if (layer.type === 'sticky_note' || layer.type === 'comment') {
    return (
      <div
        className="flex h-full w-full flex-col rounded-md border border-amber-500/70 p-1.5 text-slate-900 shadow-md"
        style={{
          backgroundColor: layer.fillColor || '#fef08a',
          fontSize: `${Math.max(9, 10 * zoom)}px`,
        }}
      >
        <div className="mb-0.5 text-[9px] font-semibold uppercase tracking-wider text-amber-900/70">
          {layer.type === 'sticky_note' ? 'Note' : 'Comment'}
        </div>
        <div className="flex-1 overflow-hidden whitespace-pre-wrap leading-snug">
          {layer.text || 'Comment...'}
        </div>
      </div>
    );
  }

  if (layer.type === 'stamp') {
    const color = layer.color || '#dc2626';
    return (
      <div
        className="flex h-full w-full items-center justify-center rounded border-2 font-extrabold tracking-widest"
        style={{
          borderColor: color,
          color,
          fontSize: `${Math.max(10, Math.min(26, layer.height * 0.45) * zoom)}px`,
        }}
      >
        {(layer.stampLabel || layer.text || 'APPROVED').toUpperCase()}
      </div>
    );
  }

  if ((layer.type === 'image' || layer.type === 'signature') && layer.imageDataUrl) {
    const crop = layer.crop;
    const scaleX = layer.flipX ? -1 : 1;
    const scaleY = layer.flipY ? -1 : 1;
    const clipPath = crop
      ? `inset(${crop.y * 100}% ${(1 - crop.x - crop.width) * 100}% ${(1 - crop.y - crop.height) * 100}% ${crop.x * 100}%)`
      : undefined;
    return (
      <img
        src={layer.imageDataUrl}
        alt={layer.name}
        draggable={false}
        className="h-full w-full select-none object-fill"
        style={{
          transform: `scale(${scaleX}, ${scaleY})`,
          clipPath,
          border:
            layer.borderColor && (layer.borderWidth || 0) > 0
              ? `${(layer.borderWidth || 1) * zoom}px solid ${layer.borderColor}`
              : undefined,
        }}
      />
    );
  }

  if (layer.type === 'icon' && layer.svgMarkup) {
    return (
      <div
        className="h-full w-full [&>svg]:h-full [&>svg]:w-full"
        dangerouslySetInnerHTML={{ __html: sanitizeMarkupForPreview(layer.svgMarkup) }}
      />
    );
  }

  if (layer.type === 'shape') {
    const stroke = layer.strokeColor || '#111827';
    const fill = layer.fillColor || 'none';
    const sw = (layer.strokeWidth ?? 2) * zoom;
    const kind = layer.shapeKind || 'rect';

    return (
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="overflow-visible">
        {kind === 'rect' && (
          <rect x={sw / 2} y={sw / 2} width={Math.max(1, w - sw)} height={Math.max(1, h - sw)} fill={fill} stroke={stroke} strokeWidth={sw} />
        )}
        {kind === 'rounded_rect' && (
          <rect
            x={sw / 2}
            y={sw / 2}
            width={Math.max(1, w - sw)}
            height={Math.max(1, h - sw)}
            rx={(layer.cornerRadius ?? 8) * zoom}
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
          />
        )}
        {(kind === 'circle' || kind === 'ellipse') && (
          <ellipse cx={w / 2} cy={h / 2} rx={Math.max(1, w / 2 - sw)} ry={Math.max(1, h / 2 - sw)} fill={fill} stroke={stroke} strokeWidth={sw} />
        )}
        {kind === 'line' && (
          <line x1={0} y1={h / 2} x2={w} y2={h / 2} stroke={stroke} strokeWidth={sw} strokeLinecap="round" />
        )}
        {kind === 'arrow' && (
          <g>
            <line x1={0} y1={h / 2} x2={Math.max(2, w - 6)} y2={h / 2} stroke={stroke} strokeWidth={sw} strokeLinecap="round" />
            <polyline
              points={`${Math.max(0, w - 12 * zoom)},${h / 2 - 6 * zoom} ${w},${h / 2} ${Math.max(0, w - 12 * zoom)},${h / 2 + 6 * zoom}`}
              fill="none"
              stroke={stroke}
              strokeWidth={sw}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        )}
        {kind === 'triangle' && (
          <polygon points={`${w / 2},${sw} ${w - sw},${h - sw} ${sw},${h - sw}`} fill={fill} stroke={stroke} strokeWidth={sw} strokeLinejoin="round" />
        )}
        {kind === 'polygon' && (
          <polygon points={polygonPoints(w, h, layer.sides ?? 5)} fill={fill} stroke={stroke} strokeWidth={sw} strokeLinejoin="round" />
        )}
        {kind === 'star' && (
          <polygon points={starPoints(w, h, 5)} fill={fill} stroke={stroke} strokeWidth={sw} strokeLinejoin="round" />
        )}
      </svg>
    );
  }

  if (layer.type === 'freehand' && layer.points && layer.points.length >= 2) {
    const pts = layer.points
      .map(([px, py]) => `${((px - layer.x) * zoom).toFixed(1)},${((py - layer.y) * zoom).toFixed(1)}`)
      .join(' ');
    return (
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="overflow-visible">
        <polyline
          points={pts}
          fill="none"
          stroke={layer.strokeColor || layer.color || '#ef4444'}
          strokeWidth={(layer.strokeWidth ?? 2.5) * zoom}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (layer.type === 'measurement') {
    const distPt = Math.hypot(layer.width, layer.height);
    const distMm = (distPt / 72) * 25.4;
    const color = layer.color || '#2563eb';
    return (
      <div className="relative flex h-full w-full items-center">
        <div className="w-full border-t-2" style={{ borderColor: color }} />
        <span
          className="absolute left-1/2 -top-4 -translate-x-1/2 whitespace-nowrap rounded px-1 py-0.5 text-[10px] font-semibold text-white"
          style={{ backgroundColor: color }}
        >
          {layer.text || `${distPt.toFixed(1)} pt (${distMm.toFixed(1)} mm)`}
        </span>
      </div>
    );
  }

  return null;
}
