/**
 * Client-side SVG preview sanitizer (mirrors backend DefusedXML sanitization).
 */
export function sanitizeMarkupForPreview(svgMarkup: string): string {
  return svgMarkup
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?>[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(['"])[\s\S]*?\1/gi, '')
    .replace(/javascript:/gi, '');
}
