// Simple line drawings of a cottage and a room, used instead of stock
// photos. The resort uses its own pictures in production; a hand-drawn
// mark is honest about what a demo has.

const SHAPES = {
  cottage:
    '<path d="M10 40 L48 12 L86 40" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>' +
    '<path d="M16 36 L80 36" stroke="currentColor" stroke-width="2" stroke-dasharray="3 3"/>' +
    '<path d="M24 40 V62 M72 40 V62" stroke="currentColor" stroke-width="3"/>' +
    '<path d="M30 54 H66" stroke="currentColor" stroke-width="3"/>',
  room:
    '<rect x="22" y="14" width="52" height="48" fill="none" stroke="currentColor" stroke-width="3"/>' +
    '<path d="M30 24 h10 v8 h-10z M56 24 h10 v8 h-10z M30 40 h10 v8 h-10z M56 40 h10 v8 h-10z" fill="none" stroke="currentColor" stroke-width="2"/>' +
    '<path d="M44 62 V48 h8 v14" fill="none" stroke="currentColor" stroke-width="2.5"/>',
};

export function unitArt(kind) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 96 64');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = SHAPES[kind] ?? SHAPES.cottage; // static markup only, never data
  const wrap = document.createElement('div');
  wrap.className = 'unit-art';
  wrap.append(svg);
  return wrap;
}
