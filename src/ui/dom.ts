// Tiny DOM helpers and the drawn-in-code icon set (no icon font, no external requests).

type Attrs = Record<string, string | number | boolean | undefined>;

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === false) continue;
    if (key === 'class') node.className = String(value);
    else if (key === 'html') node.innerHTML = String(value);
    else if (key === 'text') node.textContent = String(value);
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children) node.append(child);
  return node;
}

const svg = (body: string, viewBox = '0 0 24 24') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  pawn: svg(
    '<path fill="currentColor" d="M12 2.6a3.6 3.6 0 0 0-2.2 6.45C8.3 9.7 7.6 10.6 7.6 11.6c0 .5.4.9.9.9h1.1c-.2 2.6-1.3 4.5-3 6.1-.5.5-.8 1-.8 1.6V21c0 .5.4.9.9.9h10.6c.5 0 .9-.4.9-.9v-.8c0-.6-.3-1.1-.8-1.6-1.700-1.600-2.800-3.500-3.000-6.100h1.100c.5 0 .9-.4.9-.9 0-1-.7-1.9-2.200-2.550A3.6 3.6 0 0 0 12 2.6z"/>',
  ),
  diamond: svg(
    '<path fill="currentColor" d="M7.2 3.5h9.6L21.500 9.200 12 21 2.500 9.200z" opacity=".95"/><path fill="#fff" opacity=".45" d="M7.200 3.500 9.400 9.200H2.500zM16.800 3.500l-2.200 5.700h6.900zM9.400 9.200h5.200L12 21z"/>',
  ),
  star: svg(
    '<path fill="currentColor" d="m12 2.200 2.950 6.150 6.750.900-4.950 4.700 1.250 6.700L12 17.400l-6 3.250 1.250-6.700L2.300 9.250l6.750-.900z"/>',
  ),
  check: svg(
    '<path fill="none" stroke="currentColor" stroke-width="3.400" stroke-linecap="round" stroke-linejoin="round" d="m4.800 12.800 4.700 4.700L19.400 7"/>',
  ),
  soundOn: svg(
    '<path fill="currentColor" d="M4 9.500v5a1 1 0 0 0 1 1h3l4.300 3.600a1 1 0 0 0 1.700-.750V5.650a1 1 0 0 0-1.700-.750L8 8.500H5a1 1 0 0 0-1 1z"/><path fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" d="M16.800 9.200a4 4 0 0 1 0 5.600M19.200 6.800a7.400 7.400 0 0 1 0 10.400"/>',
  ),
  soundOff: svg(
    '<path fill="currentColor" d="M4 9.500v5a1 1 0 0 0 1 1h3l4.300 3.600a1 1 0 0 0 1.700-.750V5.650a1 1 0 0 0-1.700-.750L8 8.500H5a1 1 0 0 0-1 1z"/><path fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" d="m17 9.500 5 5m0-5-5 5"/>',
  ),
  share: svg(
    '<path fill="none" stroke="currentColor" stroke-width="2.300" stroke-linecap="round" stroke-linejoin="round" d="M9 8.500H6.500A1.500 1.500 0 0 0 5 10v9a1.500 1.500 0 0 0 1.500 1.500h8A1.500 1.500 0 0 0 16 19v-1.500"/><rect x="9" y="3.500" width="10.500" height="13" rx="1.500" fill="none" stroke="currentColor" stroke-width="2.300"/>',
  ),
  replay: svg(
    '<path fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round" d="M4.500 12a7.500 7.500 0 1 0 2.400-5.500M4.500 4v4.500H9"/>',
  ),
  home: svg(
    '<path fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round" d="m3.500 11.500 8.500-7.500 8.500 7.500M6 10v9.500h12V10"/>',
  ),
  rook: svg(
    '<path fill="currentColor" d="M5.500 3h2.600v2.200h2.500V3h2.800v2.200h2.500V3h2.600v5.400l-2.300 1.900v6.200l2.300 1.700V21h-13v-2.800l2.300-1.700v-6.200L5.500 8.400z"/>',
  ),
  bolt: svg('<path fill="currentColor" d="M13.500 2 5 13.500h5.500L9.500 22 19 9.500h-5.800z"/>'),
  left: svg('<path fill="none" stroke="currentColor" stroke-width="2.800" stroke-linecap="round" stroke-linejoin="round" d="m14 6-6 6 6 6"/>'),
  right: svg('<path fill="none" stroke="currentColor" stroke-width="2.800" stroke-linecap="round" stroke-linejoin="round" d="m10 6 6 6-6 6"/>'),
  close: svg('<path fill="none" stroke="currentColor" stroke-width="2.800" stroke-linecap="round" d="m6.500 6.500 11 11m0-11-11 11"/>'),
};

export function icon(name: keyof typeof ICONS, className = 'icon'): HTMLSpanElement {
  return el('span', { class: className, html: ICONS[name] });
}

// ───────────────────────────── little drawings ─────────────────────────────
// Used where a generic icon would be the easy choice: the score breakdown shows the
// actual blocks a move earned, and the chase readout is one of the pawns.

const BLOCK = {
  stone: { fill: '#e9e1f2', line: '#8f84b0' },
  gold: { fill: '#ffcf52', line: '#b87510' },
  diamond: { fill: '#8cecff', line: '#3a78d8' },
};

/** One tower block, as it appears in the score breakdown. */
export function blockSvg(kind: keyof typeof BLOCK): string {
  const c = BLOCK[kind];
  const inner =
    kind === 'diamond'
      ? `<path d="M2.500 7.500 7 2.500m-.500 9.500 5.500-9.500m-1 9.500 5.500-9.500m-1 9.500 4-7" stroke="${c.line}" stroke-width="1.100" opacity=".7"/>`
      : `<path d="M2 7.200h20M8.300 2v5.200M16 2v5.200M4.800 7.200V12M12.200 7.200V12M19 7.200V12" stroke="${c.line}" stroke-width="1.100"/>`;
  return svg(
    `<path d="M3.200 1.700h17.800a1.800 1.800 0 0 1 1.800 1.800v7.200a1.800 1.800 0 0 1-1.800 1.800H3a1.800 1.800 0 0 1-1.800-1.800V3.600a1.900 1.900 0 0 1 2-1.900z" fill="${c.fill}" stroke="#1b1335" stroke-width="1.700"/>${inner}`,
    '0 0 24 14.200',
  );
}

/** A pawn of the storm, glaring. Its eyes take the current text colour. */
export const PAWN_FACE = svg(
  '<path d="M13 2.400c4.300 0 7.700 3.300 7.700 7.500 0 2.300-1 4.300-2.700 5.700 2.300.600 3.800 1.700 3.800 3 0 .900-.700 1.700-1.900 2.300.900 2.600 2.300 4.600 4.300 6.300H1.800c2-1.700 3.400-3.700 4.300-6.300-1.200-.600-1.900-1.400-1.900-2.300 0-1.300 1.500-2.400 3.800-3a7.400 7.400 0 0 1-2.700-5.700c0-4.200 3.400-7.500 7.700-7.500z" fill="#3a2c72" stroke="#1b1335" stroke-width="2" stroke-linejoin="round"/><path d="M7.200 7.200l4 1.700M18.800 7.200l-4 1.700" stroke="#1b1335" stroke-width="1.800" stroke-linecap="round"/><ellipse cx="9.800" cy="10.700" rx="1.700" ry="2" fill="currentColor"/><ellipse cx="16.200" cy="10.700" rx="1.700" ry="2" fill="currentColor"/>',
  '0 0 26 28.500',
);

/** Height of the battlements along the top of a wall. */
export const BATTLEMENTS = 12;

/** The top edge of a wall: a row of merlons, a little uneven on purpose. */
export const BATTLEMENT_SVG = `<svg class="battlements" width="100%" height="${BATTLEMENTS}" aria-hidden="true">
  <defs><pattern id="merlons" width="134" height="${BATTLEMENTS}" patternUnits="userSpaceOnUse">
    <path d="M0 12V1.200h27V12zM44 12V0h29v12zM89 12V1h28.500v11z" fill="#2b2158"/>
    <path d="M0 1.200h27v2.400H0zM44 0h29v2.400H44zM89 1h28.500v2.400H89z" fill="#5a4da3"/>
    <path d="M27 9.600h17V12H27zM73 9.600h16V12H73zM117.500 9.600H134V12h-16.500z" fill="#2b2158"/>
    <path d="M27 9.600h17v1.600H27zM73 9.600h16v1.600H73zM117.500 9.600H134v1.600h-16.500z" fill="#463a86"/>
  </pattern></defs>
  <rect width="100%" height="${BATTLEMENTS}" fill="url(#merlons)"/>
</svg>`;

/** A wobbly pen circle, for ringing something on a sheet of paper. */
export const PEN_CIRCLE = svg(
  '<path d="M52 6.500C31 2.500 8.500 9 5 24.500 2 38 19 47.500 43 47 69 46.500 91 38.500 91.500 24 92 10.500 70.500 3 44 5.500" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round"/>',
  '0 0 96 52',
);

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * A plain ink outline for lettering, as a CSS text-shadow: a ring of offsets all the same
 * distance out. One even edge, nothing under it.
 */
export function letterOutline(radius: number, color: string): string {
  const parts: string[] = [];
  const steps = Math.max(8, Math.round(radius * 7));
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    parts.push(`${(Math.cos(a) * radius).toFixed(2)}px ${(Math.sin(a) * radius).toFixed(2)}px 0 ${color}`);
  }
  return parts.join(',');
}
