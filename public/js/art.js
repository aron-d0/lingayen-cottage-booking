// Pictures of a unit: its cover photo (from the photo library, see
// src/services/photos.js), or a simple line drawing of a cottage or room
// when a unit has no photos yet (one the owner just added, say).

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

/** The unit's cover photo for a card, or the drawing if it has none. Small file, loaded lazily. */
export function unitCover(unit) {
  const photo = unit.photos?.[0] ?? unit.cover;
  if (!photo) return unitArt(unit.kind);
  const img = document.createElement('img');
  img.src = photo.small;
  img.srcset = `${photo.small} 540w, ${photo.src} 1200w`;
  img.sizes = '(max-width: 640px) 100vw, 360px';
  img.alt = photo.alt;
  img.loading = 'lazy';
  img.decoding = 'async';
  img.width = 540;
  img.height = 360;
  const wrap = document.createElement('div');
  wrap.className = 'unit-photo';
  wrap.append(img);
  return wrap;
}

/** "Sample photo: burgermac, CC BY 2.0", linked to the source and the licence, as the licences ask. */
export function photoCredit(photo) {
  const line = document.createElement('small');
  line.className = 'photo-credit';
  const source = document.createElement('a');
  source.href = photo.credit.source;
  source.rel = 'noopener';
  source.target = '_blank';
  source.textContent = photo.credit.creator;
  const licence = document.createElement('a');
  licence.href = photo.credit.licenseUrl;
  licence.rel = 'noopener license';
  licence.target = '_blank';
  licence.textContent = photo.credit.license;
  line.append('Sample photo: ', source, ', ', licence);
  return line;
}
