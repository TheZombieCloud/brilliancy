// Surfaces for the interface, drawn as small repeating SVG tiles and handed to the
// stylesheet as custom properties. Nothing is fetched: each tile is a data URL.

/** Courses of stone with hand-set joints: a little uneven, a couple of bricks off-colour. */
const STONE = `<svg xmlns='http://www.w3.org/2000/svg' width='168' height='90'>
<g fill='none' stroke='#120b2a' stroke-opacity='.5' stroke-width='1.5' stroke-linecap='round'>
<path d='M0 29.600c24-.800 50 .900 84 .200s58-.700 84-.200'/>
<path d='M0 59.700c30 .700 56-.900 90-.300s52 .800 78 .300'/>
<path d='M0 89.400c26-.600 54 .700 84 .100s56-.500 84 .100'/>
<path d='M41 1c.500 9-.400 19 .200 28M125 1.200c-.400 9 .500 18 0 27.800'/>
<path d='M1 31c.400 9-.300 19 0 28M84 31.500c-.500 9 .400 18 0 27.500'/>
<path d='M46 61c.400 9-.500 18 .100 27.500M129 61.300c-.300 9 .500 18 0 27.200'/>
</g>
<g fill='none' stroke='#fff' stroke-opacity='.05' stroke-width='1.200' stroke-linecap='round'>
<path d='M3 2h35M45 2h77M3 32h78M88 32h76M3 62h40M50 62h76'/>
</g>
<path d='M43 31.500h39v27H43z' fill='#fff' fill-opacity='.024'/>
<path d='M130 62h37v26h-37z' fill='#000' fill-opacity='.07'/>
<path d='M2 2h37v26H2z' fill='#000' fill-opacity='.04'/>
</svg>`;

/** Paper fibre: fine noise, tinted brown, barely there. */
const PAPER = `<svg xmlns='http://www.w3.org/2000/svg' width='140' height='140'>
<filter id='n' x='0' y='0' width='100%' height='100%'>
<feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' seed='7' stitchTiles='stitch'/>
<feColorMatrix values='0 0 0 0 .42  0 0 0 0 .3  0 0 0 0 .12  0 0 0 .55 -.12'/>
</filter>
<rect width='140' height='140' filter='url(#n)'/>
</svg>`;

const dataUrl = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg.replace(/\n/g, ''))}")`;

export function installTextures(root: HTMLElement): void {
  root.style.setProperty('--stone', dataUrl(STONE));
  root.style.setProperty('--paper-grain', dataUrl(PAPER));
}
