// Custom celestial, pixel-sprite, and coastal-ridge SVG motifs for 娄宿三 (Hamal).

// Simplified Aries constellation (normalized 0..1 box):
// 0: 41 Ari, 1: α Ari (Hamal, brightest), 2: β Ari (Sheratan), 3: γ Ari (Mesarthim)
export const ARIES = {
  stars: [
    [0.12, 0.22, 1.5, ''],
    [0.50, 0.42, 3.6, 'α Hamal'],
    [0.78, 0.62, 2.2, 'β'],
    [0.86, 0.80, 1.6, 'γ'],
  ],
  lines: [[0, 1, 2, 3]],
};

// Cute animated 15x15 pixel 4-point Gemini Star spirit floating beside Gemini-chan.
export const STAR_SPRITE_PALETTE = {
  o: '#22304a', // crisp dark navy pixel outline
  c: '#39c5bb', // Miku-teal glow
  l: '#9cf5ee', // bright mint highlight
  b: '#6e9bff', // Gemini starlight blue
  w: '#ffffff', // specular white
  p: '#f4a3bc', // blush cheek
};

export const STAR_SPRITE_FRAMES = [
  {
    dur: 1600,
    rows: [
      '.......o.......',
      '......olo......',
      '......oco......',
      '.....olwlo.....',
      '....olccclo....',
      '..oolcccccloo..',
      '.olccocccocblo.',
      'olwcpcccccpcbbo',
      '.olccccccccbbo.',
      '..oolccccbboo..',
      '....olccblo....',
      '.....olblo.....',
      '......obo......',
      '......obo......',
      '.......o.......',
    ],
  },
  {
    dur: 240,
    rows: [
      '.......o.......',
      '......olo......',
      '......oco......',
      '.....olwlo.....',
      '....olccclo....',
      '..oolcccccloo..',
      '.olccccccccblo.',
      'olwcpocccopcbbo',
      '.olccccccccbbo.',
      '..oolccccbboo..',
      '....olccblo....',
      '.....olblo.....',
      '......obo......',
      '......obo......',
      '.......o.......',
    ],
  },
  {
    dur: 900,
    rows: [
      '.......o.......',
      '......olo......',
      '......oco......',
      '.....olwlo.....',
      '....olccclo....',
      '..oolcccccloo..',
      '.olccocccocblo.',
      'olwcpcccccpcbbo',
      '.olccccccccbbo.',
      '..oolccccbboo..',
      '....olccblo....',
      '.....olblo.....',
      '......obo......',
      '......obo......',
      '.......o.......',
    ],
  },
];

// Subtle astrolabe ornament for section headers (echoes blog.mmmiku.com's star-map diamond).
export function astrolabeBadge(t, cx, cy, r) {
  return (
    `<g transform="translate(${cx} ${cy})">` +
    `<circle r="${r}" fill="none" stroke="${t.accent}" stroke-width="0.9" stroke-dasharray="2 3" opacity="0.55" class="ry"/>` +
    `<path d="M0 ${-r * 0.72}L${r * 0.72} 0L0 ${r * 0.72}L${-r * 0.72} 0Z" fill="none" stroke="${t.accent}" stroke-width="0.9" opacity="0.65"/>` +
    `<path class="tw" d="M0 ${-r * 0.42}Q0 0 ${r * 0.42} 0Q0 0 0 ${r * 0.42}Q0 0 ${-r * 0.42} 0Q0 0 0 ${-r * 0.42}Z" fill="${t.accent}"/>` +
    `</g>`
  );
}

// Delicate calligraphic underline flourish beneath the outlined "Hamal" italic signature.
export const HAMAL_FLOURISH = 'M-8 10 C32 2 76 14 128 6 C150 3 166 7 176 4';

// Layered Hong Kong coastal dusk skyline band for the footer (1440 x 260 viewBox).
export const RIDGE_CSS =
  '@keyframes sm{0%{opacity:0;transform:translate(0,0)}18%{opacity:.6}100%{opacity:0;transform:translate(16px,-22px)}}.sm{animation:sm 9s ease-out infinite}' +
  '@keyframes hkGlow{0%,100%{opacity:.55}50%{opacity:1}}.hkGlow{animation:hkGlow 4.4s ease-in-out infinite}';

export function harborRidge(night) {
  const sky = night
    ? `<defs>
        <linearGradient id="hrSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#0d1117" stop-opacity="0"/>
          <stop offset="0.45" stop-color="#11242b" stop-opacity="0.55"/>
          <stop offset="1" stop-color="#143a3c" stop-opacity="0.9"/>
        </linearGradient>
        <linearGradient id="hrGlow" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#5ce1d6" stop-opacity="0.24"/>
          <stop offset="1" stop-color="#0d1117" stop-opacity="0"/>
        </linearGradient>
      </defs>`
    : `<defs>
        <linearGradient id="hrSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#ffffff" stop-opacity="0"/>
          <stop offset="0.55" stop-color="#d8f2ef" stop-opacity="0.55"/>
          <stop offset="1" stop-color="#bceae5" stop-opacity="0.88"/>
        </linearGradient>
        <linearGradient id="hrGlow" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#39c5bb" stop-opacity="0.22"/>
          <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
        </linearGradient>
      </defs>`;

  const far = night ? '#152c31' : '#8fd4ce';
  const mid = night ? '#102127' : '#57b8b0';
  const near = night ? '#0a1419' : '#257f7a';
  const water = night ? '#0c1920' : '#35a9a1';
  const orb = night
    ? `<circle cx="1090" cy="112" r="24" fill="#f0f6fc" opacity="0.88"/>
       <circle cx="1098" cy="107" r="22" fill="#11242b" opacity="0.95"/>
       <circle cx="1090" cy="112" r="44" fill="url(#hrGlow)"/>`
    : `<circle cx="1090" cy="138" r="34" fill="#ffe8c2" opacity="0.82"/>
       <circle cx="1090" cy="138" r="64" fill="#39c5bb" opacity="0.14"/>`;

  const observatory = night
    ? `<g transform="translate(362 150)">
         <rect x="-18" y="8" width="36" height="18" fill="${near}"/>
         <path d="M-16 8 A16 16 0 0 1 16 8 Z" fill="${near}"/>
         <rect x="-4" y="12" width="8" height="7" rx="1" fill="#ffd97d" class="hkGlow"/>
         <line x1="6" y1="-5" x2="18" y2="-13" stroke="#5ce1d6" stroke-width="1.6" opacity="0.75"/>
       </g>`
    : `<g transform="translate(362 150)">
         <rect x="-18" y="8" width="36" height="18" fill="${near}"/>
         <path d="M-16 8 A16 16 0 0 1 16 8 Z" fill="${near}"/>
         <rect x="-4" y="12" width="8" height="7" rx="1" fill="#e6f9f7"/>
         <line x1="6" y1="-5" x2="18" y2="-13" stroke="${near}" stroke-width="1.6" opacity="0.75"/>
       </g>`;

  const lights = [180, 224, 268, 490, 520, 558, 610, 646, 702, 748, 812, 864, 926, 982, 1170, 1218, 1272]
    .map((x, i) => {
      const col = night ? (i % 3 === 0 ? '#5ce1d6' : '#ffd97d') : '#ffffff';
      const op = night ? 0.8 : 0.65;
      const r = i % 4 === 0 ? 2.2 : 1.5;
      return `<circle class="hkGlow" style="animation-delay:${-(i * 0.43).toFixed(2)}s" cx="${x}" cy="${206 + (i % 2) * 3}" r="${r}" fill="${col}" opacity="${op}"/>` +
        `<rect x="${x - 3}" y="${214 + (i % 3) * 4}" width="6" height="1.2" rx="0.6" fill="${col}" opacity="${op * 0.45}"/>`;
    })
    .join('');

  const stars = night
    ? [[120, 58, 2], [290, 42, 1.5], [460, 74, 1.8], [640, 38, 2.2], [790, 64, 1.6], [940, 48, 1.8], [1220, 62, 2], [1330, 82, 1.4]]
        .map(([sx, sy, sr], i) => `<circle class="tw" style="animation-delay:${-i * 0.55}s" cx="${sx}" cy="${sy}" r="${sr}" fill="#e6f9f7" opacity="0.7"/>`)
        .join('')
    : '';

  return (
    sky +
    `<rect x="0" y="0" width="1440" height="260" fill="url(#hrSky)"/>` +
    stars +
    orb +
    `<path d="M0 162 Q160 112 340 144 T710 132 T1080 152 T1440 128 L1440 212 L0 212 Z" fill="${far}" opacity="0.68"/>` +
    `<path d="M0 176 Q200 138 400 164 T820 158 T1220 168 T1440 148 L1440 212 L0 212 Z" fill="${mid}" opacity="0.78"/>` +
    `<path d="M0 190 Q150 170 300 168 Q410 160 520 184 Q720 196 920 182 Q1150 168 1440 188 L1440 212 L0 212 Z" fill="${near}" opacity="0.9"/>` +
    observatory +
    `<rect x="0" y="206" width="1440" height="54" fill="${water}" opacity="0.34"/>` +
    `<path d="M0 206 H1440" stroke="${night ? '#5ce1d6' : '#ffffff'}" stroke-width="1" opacity="0.45"/>` +
    lights +
    `<circle class="tw" cx="1090" cy="224" r="14" fill="url(#hrGlow)"/>`
  );
}
