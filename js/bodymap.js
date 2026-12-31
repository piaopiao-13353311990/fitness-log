// Clean, minimalist interactive SVG anatomical body map (Front + Back)
export function renderBodyMapSVG(activeMuscle) {
  const cls = (m) => `muscle-zone${activeMuscle === m ? ' active' : ''}`;
  return `
  <svg viewBox="0 0 320 260" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="人体发力部位图">
    <!-- Labels -->
    <text x="80" y="16" text-anchor="middle" font-size="11" fill="var(--muted)" font-weight="600">正面 Front</text>
    <text x="240" y="16" text-anchor="middle" font-size="11" fill="var(--muted)" font-weight="600">背面 Back</text>

    <!-- FRONT FIGURE (x center = 80) -->
    <g transform="translate(0, 6)">
      <!-- Head & Neck -->
      <circle cx="80" cy="30" r="13" fill="var(--surface-2)" stroke="var(--border)" stroke-width="1.2"/>
      <rect x="75" y="43" width="10" height="8" rx="3" fill="var(--surface-2)"/>

      <!-- Shoulders (Front) -->
      <ellipse class="${cls('shoulders')}" data-muscle="shoulders" cx="54" cy="60" rx="10" ry="9"/>
      <ellipse class="${cls('shoulders')}" data-muscle="shoulders" cx="106" cy="60" rx="10" ry="9"/>

      <!-- Chest -->
      <path class="${cls('chest')}" data-muscle="chest" d="M62,54 Q80,50 98,54 L96,76 Q80,82 64,76 Z"/>

      <!-- Arms (Front) -->
      <rect class="${cls('arms')}" data-muscle="arms" x="42" y="68" width="11" height="48" rx="5"/>
      <rect class="${cls('arms')}" data-muscle="arms" x="107" y="68" width="11" height="48" rx="5"/>

      <!-- Core / Abs -->
      <rect class="${cls('core')}" data-muscle="core" x="65" y="80" width="30" height="42" rx="8"/>

      <!-- Quads (Front thighs) -->
      <path class="${cls('quads')}" data-muscle="quads" d="M60,126 L78,126 L75,186 L61,186 Z"/>
      <path class="${cls('quads')}" data-muscle="quads" d="M82,126 L100,126 L99,186 L85,186 Z"/>

      <!-- Calves (Front outline) -->
      <rect x="63" y="190" width="11" height="46" rx="5" fill="var(--surface-2)" stroke="var(--border)" stroke-width="1"/>
      <rect x="86" y="190" width="11" height="46" rx="5" fill="var(--surface-2)" stroke="var(--border)" stroke-width="1"/>
    </g>

    <!-- BACK FIGURE (x center = 240) -->
    <g transform="translate(0, 6)">
      <!-- Head & Neck -->
      <circle cx="240" cy="30" r="13" fill="var(--surface-2)" stroke="var(--border)" stroke-width="1.2"/>
      <rect x="235" y="43" width="10" height="8" rx="3" fill="var(--surface-2)"/>

      <!-- Shoulders (Back / Rear Delt) -->
      <ellipse class="${cls('shoulders')}" data-muscle="shoulders" cx="214" cy="60" rx="10" ry="9"/>
      <ellipse class="${cls('shoulders')}" data-muscle="shoulders" cx="266" cy="60" rx="10" ry="9"/>

      <!-- Back (Lats / Upper Back) -->
      <path class="${cls('back')}" data-muscle="back" d="M220,53 L260,53 L254,106 L226,106 Z"/>

      <!-- Arms (Triceps) -->
      <rect class="${cls('arms')}" data-muscle="arms" x="202" y="68" width="11" height="48" rx="5"/>
      <rect class="${cls('arms')}" data-muscle="arms" x="267" y="68" width="11" height="48" rx="5"/>

      <!-- Glutes -->
      <path class="${cls('glutes')}" data-muscle="glutes" d="M220,109 Q240,104 260,109 L262,138 Q240,146 218,138 Z"/>

      <!-- Hamstrings -->
      <path class="${cls('hamstrings')}" data-muscle="hamstrings" d="M220,142 L238,142 L235,188 L222,188 Z"/>
      <path class="${cls('hamstrings')}" data-muscle="hamstrings" d="M242,142 L260,142 L258,188 L245,188 Z"/>

      <!-- Calves (Back outline) -->
      <rect x="223" y="191" width="11" height="45" rx="5" fill="var(--surface-2)" stroke="var(--border)" stroke-width="1"/>
      <rect x="246" y="191" width="11" height="45" rx="5" fill="var(--surface-2)" stroke="var(--border)" stroke-width="1"/>
    </g>
  </svg>`;
}
