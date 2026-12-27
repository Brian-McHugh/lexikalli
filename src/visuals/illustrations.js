/**
 * Hand-crafted editorial visual mnemonic SVGs for every LexiKalli starter card
 * plus 7 dynamic SVG templates for user-created cards.
 * All colors bind to CSS theme variables so illustrations look crisp in both light & dark modes.
 */

function escapeXml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function trimLabel(str = '', max = 14) {
  const s = String(str).trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

const FRAME_DIVIDER = `
  <line x1="210" y1="18" x2="210" y2="152" stroke="var(--ill-line)" stroke-width="1.5" stroke-dasharray="4 5"/>
`;

const BUILTIN_SVGS = {
  'lose-loose': () => `
    <svg viewBox="0 0 420 170" class="mnemonic-svg" role="img" aria-label="Visual trick: lose lost an o and buzzes like Z; loose has two roomy o loops and hisses like S">
      ${FRAME_DIVIDER}
      <!-- LEFT: LOSE (lost an 'o' tumbling away + buzzing bee Z) -->
      <rect x="16" y="16" width="178" height="138" rx="14" fill="var(--ill-blue-soft)"/>
      <text x="105" y="42" text-anchor="middle" font-size="11" font-weight="700" letter-spacing="1.2" fill="var(--ill-blue)">LOST AN "O"</text>
      <!-- Word with missing O falling -->
      <text x="58" y="88" font-family="Fraunces, Georgia, serif" font-size="34" font-weight="700" fill="var(--ill-ink)">l</text>
      <circle cx="84" cy="78" r="11" fill="none" stroke="var(--ill-blue)" stroke-width="3"/>
      <text x="101" y="88" font-family="Fraunces, Georgia, serif" font-size="34" font-weight="700" fill="var(--ill-ink)">se</text>
      <!-- Dotted fallen O dropping out -->
      <path d="M90 94 Q102 108 118 118" fill="none" stroke="var(--ill-terra)" stroke-width="2" stroke-dasharray="3 3" stroke-linecap="round"/>
      <circle cx="129" cy="123" r="9" fill="none" stroke="var(--ill-terra)" stroke-width="2.2" stroke-dasharray="3 2.5"/>
      <text x="129" y="126.5" text-anchor="middle" font-size="10" font-weight="700" fill="var(--ill-terra)">o</text>
      <!-- Buzzing Z badge -->
      <rect x="30" y="114" width="56" height="24" rx="12" fill="var(--ill-paper)" stroke="var(--ill-blue)" stroke-width="1.5"/>
      <text x="58" y="130" text-anchor="middle" font-size="11.5" font-weight="700" fill="var(--ill-blue)">/z/ buzz</text>

      <!-- RIGHT: LOOSE (two roomy chain loops + hissing S wave) -->
      <rect x="226" y="16" width="178" height="138" rx="14" fill="var(--ill-terra-soft)"/>
      <text x="315" y="42" text-anchor="middle" font-size="10.2" font-weight="700" letter-spacing="0.8" fill="var(--ill-terra)">2 ROOMY "O" LOOPS</text>
      <!-- Two interlocking loose loops -->
      <text x="252" y="88" font-family="Fraunces, Georgia, serif" font-size="34" font-weight="700" fill="var(--ill-ink)">l</text>
      <ellipse cx="282" cy="77" rx="14" ry="12" fill="var(--ill-paper)" stroke="var(--ill-terra)" stroke-width="3.2"/>
      <ellipse cx="308" cy="79" rx="14" ry="12" fill="none" stroke="var(--ill-terra)" stroke-width="3.2"/>
      <text x="328" y="88" font-family="Fraunces, Georgia, serif" font-size="34" font-weight="700" fill="var(--ill-ink)">se</text>
      <!-- Loose slack ribbon underneath -->
      <path d="M266 102 Q295 117 324 102" fill="none" stroke="var(--ill-terra)" stroke-width="2.2" stroke-linecap="round"/>
      <rect x="275" y="114" width="80" height="24" rx="12" fill="var(--ill-paper)" stroke="var(--ill-terra)" stroke-width="1.5"/>
      <text x="315" y="130" text-anchor="middle" font-size="11.5" font-weight="700" fill="var(--ill-terra)">/s/ hiss</text>
    </svg>
  `,

  'divergence-divorce': () => `
    <svg viewBox="0 0 420 170" class="mnemonic-svg" role="img" aria-label="Visual trick: divergence splits like a Y-fork road with 3 beats; divorce has 2 beats landing on VORCE like FORCE">
      ${FRAME_DIVIDER}
      <!-- LEFT: DIVERGENCE — Y-fork road + 3 beat towers -->
      <rect x="16" y="16" width="178" height="138" rx="14" fill="var(--ill-blue-soft)"/>
      <text x="105" y="38" text-anchor="middle" font-size="10.2" font-weight="700" letter-spacing="0.8" fill="var(--ill-blue)">Y-FORK · 3 BEATS</text>
      <!-- Stylized Y fork road -->
      <path d="M105 118 V86 L70 54 M105 86 L140 54" fill="none" stroke="var(--ill-blue)" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M105 114 V86 L74 58 M105 86 L136 58" fill="none" stroke="var(--ill-paper)" stroke-width="1.5" stroke-dasharray="4 4" stroke-linecap="round"/>
      <!-- Arrowheads -->
      <path d="M64 62 L69 52 L79 56" fill="none" stroke="var(--ill-blue)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M146 62 L141 52 L131 56" fill="none" stroke="var(--ill-blue)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
      <!-- Sound label -->
      <rect x="34" y="122" width="142" height="24" rx="12" fill="var(--ill-paper)" stroke="var(--ill-blue)" stroke-width="1.5"/>
      <text x="105" y="138" text-anchor="middle" font-size="11.5" font-weight="700" fill="var(--ill-ink)">die · <tspan fill="var(--ill-blue)">VUR</tspan> · jəns</text>

      <!-- RIGHT: DIVORCE — Split ring with FORCE wave + 2 beat towers -->
      <rect x="226" y="16" width="178" height="138" rx="14" fill="var(--ill-terra-soft)"/>
      <text x="315" y="38" text-anchor="middle" font-size="10.2" font-weight="700" letter-spacing="0.8" fill="var(--ill-terra)">LIKE FORCE · 2 BEATS</text>
      <!-- Two split halves of a ring -->
      <path d="M294 60 A24 24 0 0 0 294 108" fill="none" stroke="var(--ill-terra)" stroke-width="5.5" stroke-linecap="round"/>
      <path d="M336 60 A24 24 0 0 1 336 108" fill="none" stroke="var(--ill-terra)" stroke-width="5.5" stroke-linecap="round"/>
      <!-- Crisp lightning bolt splitting them -->
      <path d="M318 52 L308 81 H319 L311 114" fill="none" stroke="var(--ill-ink)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
      <!-- Sound label -->
      <rect x="246" y="122" width="138" height="24" rx="12" fill="var(--ill-paper)" stroke="var(--ill-terra)" stroke-width="1.5"/>
      <text x="315" y="138" text-anchor="middle" font-size="11.5" font-weight="700" fill="var(--ill-ink)">dih · <tspan fill="var(--ill-terra)">VORCE</tspan></text>
    </svg>
  `,

  'dessert-desert': () => `
    <svg viewBox="0 0 420 170" class="mnemonic-svg" role="img" aria-label="Visual trick: dessert has two s swirls like strawberry shortcake; desert has one s and a cactus">
      ${FRAME_DIVIDER}
      <!-- LEFT: DESSERT (cake with 2 S swirls) -->
      <rect x="16" y="16" width="178" height="138" rx="14" fill="var(--ill-terra-soft)"/>
      <text x="105" y="38" text-anchor="middle" font-size="10.2" font-weight="700" letter-spacing="0.8" fill="var(--ill-terra)">2 "S" = SECONDS</text>
      <!-- Cake slice -->
      <path d="M62 114 L148 114 L148 80 L62 80 Z" fill="var(--ill-paper)" stroke="var(--ill-ink)" stroke-width="2.2" stroke-linejoin="round"/>
      <path d="M62 96 Q78 103 94 96 T126 96 T148 96" fill="none" stroke="var(--ill-terra)" stroke-width="3"/>
      <path d="M62 80 L105 56 L148 80 Z" fill="var(--ill-gold-soft)" stroke="var(--ill-ink)" stroke-width="2.2" stroke-linejoin="round"/>
      <!-- Strawberry on top -->
      <circle cx="105" cy="54" r="9" fill="var(--ill-terra)"/>
      <path d="M101 46 L105 42 L109 46" stroke="var(--ill-sage)" stroke-width="2.2" stroke-linecap="round"/>
      <text x="105" y="138" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="17" font-weight="700" fill="var(--ill-ink)">de<tspan fill="var(--ill-terra)">ss</tspan>ert · dih-ZURT</text>

      <!-- RIGHT: DESERT (1 lone cactus + dune + sun) -->
      <rect x="226" y="16" width="178" height="138" rx="14" fill="var(--ill-gold-soft)"/>
      <text x="315" y="38" text-anchor="middle" font-size="11" font-weight="700" letter-spacing="1.1" fill="var(--ill-ink)">1 "S" = DRY SAND</text>
      <circle cx="364" cy="60" r="12" fill="var(--ill-gold)" opacity="0.85"/>
      <!-- Sand dune -->
      <path d="M238 114 Q282 94 328 108 T392 114 Z" fill="var(--ill-gold)" opacity="0.45"/>
      <!-- Single cactus -->
      <path d="M306 112 V66 M306 88 H292 V76 M306 82 H320 V72" fill="none" stroke="var(--ill-sage)" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/>
      <text x="315" y="138" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="17" font-weight="700" fill="var(--ill-ink)">de<tspan fill="var(--ill-sage)">s</tspan>ert · DEZ-urt</text>
    </svg>
  `,

  'quiet-quite': () => `
    <svg viewBox="0 0 420 170" class="mnemonic-svg" role="img" aria-label="Visual trick: quiet has 2 soft beats ending in ET; quite has 1 crisp beat ending in TE">
      ${FRAME_DIVIDER}
      <!-- LEFT: QUIET (2 hushed wave beats) -->
      <rect x="16" y="16" width="178" height="138" rx="14" fill="var(--ill-blue-soft)"/>
      <text x="105" y="38" text-anchor="middle" font-size="11" font-weight="700" letter-spacing="1.1" fill="var(--ill-blue)">2 SOFT BEATS</text>
      <!-- Whisper waves -->
      <path d="M46 84 Q66 64 86 84 T126 84 T164 84" fill="none" stroke="var(--ill-blue)" stroke-width="2.4" stroke-dasharray="4 4" stroke-linecap="round"/>
      <circle cx="76" cy="84" r="12" fill="var(--ill-paper)" stroke="var(--ill-blue)" stroke-width="2.2"/>
      <text x="76" y="88" text-anchor="middle" font-size="11" font-weight="700" fill="var(--ill-blue)">1</text>
      <circle cx="134" cy="84" r="9" fill="var(--ill-paper)" stroke="var(--ill-blue)" stroke-width="2.2"/>
      <text x="134" y="88" text-anchor="middle" font-size="10" font-weight="700" fill="var(--ill-blue)">2</text>
      <text x="105" y="134" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="22" font-weight="700" fill="var(--ill-ink)">qui·<tspan fill="var(--ill-blue)">et</tspan></text>

      <!-- RIGHT: QUITE (1 crisp snap) -->
      <rect x="226" y="16" width="178" height="138" rx="14" fill="var(--ill-sage-soft)"/>
      <text x="315" y="38" text-anchor="middle" font-size="11" font-weight="700" letter-spacing="1.1" fill="var(--ill-sage)">1 SHARP BEAT</text>
      <circle cx="315" cy="82" r="24" fill="var(--ill-paper)" stroke="var(--ill-sage)" stroke-width="2.8"/>
      <path d="M303 82 L312 91 L329 72" fill="none" stroke="var(--ill-sage)" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
      <text x="315" y="134" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="22" font-weight="700" fill="var(--ill-ink)">qui<tspan fill="var(--ill-sage)">te</tspan></text>
    </svg>
  `,

  'through-though': () => `
    <svg viewBox="0 0 420 170" class="mnemonic-svg" role="img" aria-label="Visual trick: through has R for Road going straight through a tunnel; though has no R and curves gently">
      ${FRAME_DIVIDER}
      <!-- LEFT: THROUGH (arrow piercing tunnel with R) -->
      <rect x="16" y="16" width="178" height="138" rx="14" fill="var(--ill-blue-soft)"/>
      <text x="105" y="38" text-anchor="middle" font-size="11" font-weight="700" letter-spacing="1.1" fill="var(--ill-blue)">"R" = ROAD THROUGH</text>
      <!-- Tunnel arch -->
      <path d="M76 112 V72 A29 29 0 0 1 134 72 V112" fill="var(--ill-paper)" stroke="var(--ill-ink)" stroke-width="2.6"/>
      <!-- Straight arrow piercing through -->
      <line x1="34" y1="90" x2="168" y2="90" stroke="var(--ill-blue)" stroke-width="4" stroke-linecap="round"/>
      <path d="M158 81 L170 90 L158 99" fill="none" stroke="var(--ill-blue)" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="105" cy="64" r="11" fill="var(--ill-blue)"/>
      <text x="105" y="68.5" text-anchor="middle" font-size="12" font-weight="800" fill="#ffffff">R</text>
      <text x="105" y="138" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ill-ink)">th<tspan fill="var(--ill-blue)">r</tspan>ough → THROO</text>

      <!-- RIGHT: THOUGH (curved smooth detour) -->
      <rect x="226" y="16" width="178" height="138" rx="14" fill="var(--ill-terra-soft)"/>
      <text x="315" y="38" text-anchor="middle" font-size="11" font-weight="700" letter-spacing="1.1" fill="var(--ill-terra)">NO "R" · EVEN SO</text>
      <path d="M258 104 C258 62 356 62 364 96" fill="none" stroke="var(--ill-terra)" stroke-width="4" stroke-linecap="round"/>
      <path d="M354 90 L365 99 L373 86" fill="none" stroke="var(--ill-terra)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="258" cy="104" r="6" fill="var(--ill-terra)"/>
      <text x="315" y="138" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ill-ink)">though → THOH (go)</text>
    </svg>
  `,

  'affect-effect': () => `
    <svg viewBox="0 0 420 170" class="mnemonic-svg" role="img" aria-label="Visual trick: Affect with A is the Action pushing the domino; Effect with E is the End result lying down">
      ${FRAME_DIVIDER}
      <!-- LEFT: AFFECT (domino tipping — Action!) -->
      <rect x="16" y="16" width="178" height="138" rx="14" fill="var(--ill-blue-soft)"/>
      <text x="105" y="38" text-anchor="middle" font-size="11" font-weight="700" letter-spacing="1.1" fill="var(--ill-blue)">A = ACTION (VERB)</text>
      <!-- Push arrow -->
      <path d="M44 74 H74" stroke="var(--ill-terra)" stroke-width="3.2" stroke-linecap="round"/>
      <path d="M67 67 L76 74 L67 81" fill="none" stroke="var(--ill-terra)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <!-- Tilting domino -->
      <g transform="rotate(24 108 112)">
        <rect x="92" y="54" width="32" height="58" rx="6" fill="var(--ill-paper)" stroke="var(--ill-blue)" stroke-width="2.6"/>
        <text x="108" y="90" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="22" font-weight="800" fill="var(--ill-blue)">A</text>
      </g>
      <line x1="40" y1="115" x2="170" y2="115" stroke="var(--ill-line)" stroke-width="2"/>
      <text x="105" y="139" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ill-ink)">tipping the domino</text>

      <!-- RIGHT: EFFECT (domino fallen flat — End result!) -->
      <rect x="226" y="16" width="178" height="138" rx="14" fill="var(--ill-sage-soft)"/>
      <text x="315" y="38" text-anchor="middle" font-size="10.2" font-weight="700" letter-spacing="0.8" fill="var(--ill-sage)">E = END RESULT</text>
      <!-- Fallen domino -->
      <rect x="282" y="82" width="66" height="30" rx="6" fill="var(--ill-paper)" stroke="var(--ill-sage)" stroke-width="2.6"/>
      <text x="315" y="103" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="21" font-weight="800" fill="var(--ill-sage)">E</text>
      <!-- Impact sparkles -->
      <path d="M356 80 L366 72 M358 92 L370 90 M352 72 L357 62" stroke="var(--ill-gold)" stroke-width="2.5" stroke-linecap="round"/>
      <line x1="250" y1="115" x2="380" y2="115" stroke="var(--ill-line)" stroke-width="2"/>
      <text x="315" y="139" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ill-ink)">the final outcome</text>
    </svg>
  `,

  'breath-breathe': () => `
    <svg viewBox="0 0 420 170" class="mnemonic-svg" role="img" aria-label="Visual trick: breath without e is a short puff; breathe with final e is a long flowing exhale">
      ${FRAME_DIVIDER}
      <!-- LEFT: BREATH (short compact cloud puff) -->
      <rect x="16" y="16" width="178" height="138" rx="14" fill="var(--ill-blue-soft)"/>
      <text x="105" y="38" text-anchor="middle" font-size="10.2" font-weight="700" letter-spacing="0.8" fill="var(--ill-blue)">NO "E" · SHORT PUFF</text>
      <path d="M84 96 C70 96 66 80 78 74 C82 62 104 60 112 72 C126 70 134 84 124 94 Z" fill="var(--ill-paper)" stroke="var(--ill-blue)" stroke-width="2.5"/>
      <text x="105" y="134" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="19" font-weight="700" fill="var(--ill-ink)">breath · /brɛθ/</text>

      <!-- RIGHT: BREATHE (long ribbon inhale/exhale with glowing E) -->
      <rect x="226" y="16" width="178" height="138" rx="14" fill="var(--ill-sage-soft)"/>
      <text x="315" y="38" text-anchor="middle" font-size="10.2" font-weight="700" letter-spacing="0.8" fill="var(--ill-sage)">+ "E" · LONG EXHALE</text>
      <path d="M244 82 C264 62 284 102 304 82 C324 62 342 98 358 80" fill="none" stroke="var(--ill-sage)" stroke-width="3.6" stroke-linecap="round"/>
      <path d="M244 96 C268 78 286 112 310 92 C328 76 344 104 358 92" fill="none" stroke="var(--ill-sage)" stroke-width="2" stroke-opacity="0.55" stroke-linecap="round"/>
      <circle cx="372" cy="84" r="14" fill="var(--ill-sage)"/>
      <text x="372" y="89" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="16" font-weight="700" fill="#ffffff">e</text>
      <text x="315" y="134" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="19" font-weight="700" fill="var(--ill-ink)">breath<tspan fill="var(--ill-sage)">e</tspan> · /briːð/</text>
    </svg>
  `,

  'stationary-stationery': () => `
    <svg viewBox="0 0 420 170" class="mnemonic-svg" role="img" aria-label="Visual trick: stationary with A is an Anchor standing still; stationery with E is an Envelope and pen">
      ${FRAME_DIVIDER}
      <!-- LEFT: STATIONARY (Anchor = A) -->
      <rect x="16" y="16" width="178" height="138" rx="14" fill="var(--ill-blue-soft)"/>
      <text x="105" y="38" text-anchor="middle" font-size="10.2" font-weight="700" letter-spacing="0.8" fill="var(--ill-blue)">"A" = ANCHORED</text>
      <!-- Anchor -->
      <circle cx="105" cy="60" r="7" fill="none" stroke="var(--ill-blue)" stroke-width="3"/>
      <line x1="105" y1="67" x2="105" y2="112" stroke="var(--ill-blue)" stroke-width="3.5" stroke-linecap="round"/>
      <line x1="86" y1="80" x2="124" y2="80" stroke="var(--ill-blue)" stroke-width="3" stroke-linecap="round"/>
      <path d="M76 96 C78 116 132 116 134 96" fill="none" stroke="var(--ill-blue)" stroke-width="3.5" stroke-linecap="round"/>
      <text x="105" y="139" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="16" font-weight="700" fill="var(--ill-ink)">station<tspan fill="var(--ill-blue)">a</tspan>ry</text>

      <!-- RIGHT: STATIONERY (Envelope = E) -->
      <rect x="226" y="16" width="178" height="138" rx="14" fill="var(--ill-terra-soft)"/>
      <text x="315" y="38" text-anchor="middle" font-size="10.2" font-weight="700" letter-spacing="0.8" fill="var(--ill-terra)">"E" = ENVELOPES</text>
      <rect x="275" y="62" width="80" height="50" rx="6" fill="var(--ill-paper)" stroke="var(--ill-terra)" stroke-width="2.6"/>
      <path d="M277 64 L315 92 L353 64" fill="none" stroke="var(--ill-terra)" stroke-width="2.4" stroke-linejoin="round"/>
      <circle cx="315" cy="92" r="6" fill="var(--ill-terra)"/>
      <text x="315" y="139" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="16" font-weight="700" fill="var(--ill-ink)">station<tspan fill="var(--ill-terra)">e</tspan>ry</text>
    </svg>
  `,

  'live-leave': () => `
    <svg viewBox="0 0 420 170" class="mnemonic-svg" role="img" aria-label="Visual trick: live is a compact cozy house with a quick dot vowel; leave stretches along long train tracks">
      ${FRAME_DIVIDER}
      <!-- LEFT: LIVE (tiny cozy cottage + short dot) -->
      <rect x="16" y="16" width="178" height="138" rx="14" fill="var(--ill-blue-soft)"/>
      <text x="105" y="38" text-anchor="middle" font-size="10.2" font-weight="700" letter-spacing="0.8" fill="var(--ill-blue)">SHORT TAP · /lɪv/</text>
      <path d="M74 84 L105 58 L136 84 V112 H74 Z" fill="var(--ill-paper)" stroke="var(--ill-blue)" stroke-width="2.6" stroke-linejoin="round"/>
      <rect x="97" y="92" width="16" height="20" rx="2" fill="var(--ill-blue)"/>
      <circle cx="105" cy="76" r="4" fill="var(--ill-terra)"/>
      <text x="105" y="138" text-anchor="middle" font-size="12.5" font-weight="700" fill="var(--ill-ink)">• quick relaxed "i"</text>

      <!-- RIGHT: LEAVE (long train tracks + stretched arrow) -->
      <rect x="226" y="16" width="178" height="138" rx="14" fill="var(--ill-terra-soft)"/>
      <text x="315" y="38" text-anchor="middle" font-size="10.2" font-weight="700" letter-spacing="0.8" fill="var(--ill-terra)">LONG SMILE · /liːv/</text>
      <!-- Train body -->
      <rect x="252" y="66" width="96" height="28" rx="10" fill="var(--ill-paper)" stroke="var(--ill-terra)" stroke-width="2.5"/>
      <rect x="264" y="73" width="18" height="12" rx="3" fill="var(--ill-terra-soft)" stroke="var(--ill-terra)" stroke-width="1.5"/>
      <rect x="288" y="73" width="18" height="12" rx="3" fill="var(--ill-terra-soft)" stroke="var(--ill-terra)" stroke-width="1.5"/>
      <rect x="312" y="73" width="24" height="12" rx="3" fill="var(--ill-terra)"/>
      <!-- Long rail stretching out -->
      <line x1="242" y1="104" x2="386" y2="104" stroke="var(--ill-terra)" stroke-width="3.2" stroke-linecap="round"/>
      <path d="M376 97 L388 104 L376 111" fill="none" stroke="var(--ill-terra)" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
      <text x="315" y="138" text-anchor="middle" font-size="12.5" font-weight="700" fill="var(--ill-ink)">━━━ stretchy "ea"</text>
    </svg>
  `,

  'angry-hungry': () => `
    <svg viewBox="0 0 420 170" class="mnemonic-svg" role="img" aria-label="Visual trick: angry has sharp eyebrows over a big A with zero H; hungry has a steaming bowl of hot soup puffing H">
      ${FRAME_DIVIDER}
      <!-- LEFT: ANGRY (sharp brows + open A, no H) -->
      <rect x="16" y="16" width="178" height="138" rx="14" fill="var(--ill-terra-soft)"/>
      <text x="105" y="38" text-anchor="middle" font-size="10.2" font-weight="700" letter-spacing="0.8" fill="var(--ill-terra)">NO "H" · OPEN "A"</text>
      <path d="M68 62 L96 72 M142 62 L114 72" stroke="var(--ill-terra)" stroke-width="4" stroke-linecap="round"/>
      <text x="105" y="114" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="44" font-weight="800" fill="var(--ill-ink)">A</text>
      <text x="105" y="138" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ill-terra)">zero breathy air</text>

      <!-- RIGHT: HUNGRY (steaming bowl of Hot soup + H steam) -->
      <rect x="226" y="16" width="178" height="138" rx="14" fill="var(--ill-sage-soft)"/>
      <text x="315" y="38" text-anchor="middle" font-size="10.2" font-weight="700" letter-spacing="0.8" fill="var(--ill-sage)">"H" = HOT SOUP</text>
      <!-- Steam curls + big H -->
      <path d="M292 78 Q286 66 294 56 M338 78 Q332 66 340 56" fill="none" stroke="var(--ill-sage)" stroke-width="2.5" stroke-linecap="round"/>
      <text x="315" y="76" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="26" font-weight="800" fill="var(--ill-sage)">H</text>
      <!-- Soup bowl -->
      <path d="M276 88 H354 C352 114 334 118 315 118 C296 118 278 114 276 88 Z" fill="var(--ill-paper)" stroke="var(--ill-ink)" stroke-width="2.5"/>
      <text x="315" y="138" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ill-sage)">warm puff on palm</text>
    </svg>
  `,

  'word-world': () => `
    <svg viewBox="0 0 420 170" class="mnemonic-svg" role="img" aria-label="Visual trick: word is a smooth speech bubble; world has a spinning globe tilted on a curved L axis">
      ${FRAME_DIVIDER}
      <!-- LEFT: WORD (smooth speech bubble) -->
      <rect x="16" y="16" width="178" height="138" rx="14" fill="var(--ill-blue-soft)"/>
      <text x="105" y="38" text-anchor="middle" font-size="10.2" font-weight="700" letter-spacing="0.8" fill="var(--ill-blue)">SMOOTH · WERE + D</text>
      <rect x="52" y="56" width="106" height="52" rx="22" fill="var(--ill-paper)" stroke="var(--ill-blue)" stroke-width="2.6"/>
      <path d="M78 106 L68 118 L92 108" fill="var(--ill-paper)" stroke="var(--ill-blue)" stroke-width="2.4" stroke-linejoin="round"/>
      <text x="105" y="89" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="22" font-weight="700" fill="var(--ill-ink)">word</text>
      <text x="105" y="139" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ill-blue)">no tongue curl</text>

      <!-- RIGHT: WORLD (globe sitting in bold L cradle) -->
      <rect x="226" y="16" width="178" height="138" rx="14" fill="var(--ill-sage-soft)"/>
      <text x="315" y="38" text-anchor="middle" font-size="10.2" font-weight="700" letter-spacing="0.8" fill="var(--ill-sage)">CURL UP FOR "L"</text>
      <circle cx="318" cy="80" r="24" fill="var(--ill-paper)" stroke="var(--ill-ink)" stroke-width="2.2"/>
      <ellipse cx="318" cy="80" rx="11" ry="24" fill="none" stroke="var(--ill-sage)" stroke-width="1.6"/>
      <line x1="294" y1="80" x2="342" y2="80" stroke="var(--ill-sage)" stroke-width="1.6"/>
      <!-- Bold L cradle cradling the globe -->
      <path d="M286 58 V112 H346" fill="none" stroke="var(--ill-terra)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
      <text x="315" y="139" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ill-ink)">wor<tspan fill="var(--ill-terra)">l</tspan>d · were + old</text>
    </svg>
  `,

  'bear-beer': () => `
    <svg viewBox="0 0 420 170" class="mnemonic-svg" role="img" aria-label="Visual trick: bear rhymes with air under mountain clouds; beer has two bubbly ee glasses for cheer">
      ${FRAME_DIVIDER}
      <!-- LEFT: BEAR (cute geometric bear face + AIR clouds) -->
      <rect x="16" y="16" width="178" height="138" rx="14" fill="var(--ill-gold-soft)"/>
      <text x="105" y="38" text-anchor="middle" font-size="10.2" font-weight="700" letter-spacing="0.8" fill="var(--ill-ink)">RHYMES WITH AIR</text>
      <circle cx="82" cy="64" r="10" fill="var(--ill-ink)" opacity="0.82"/>
      <circle cx="128" cy="64" r="10" fill="var(--ill-ink)" opacity="0.82"/>
      <circle cx="105" cy="84" r="24" fill="var(--ill-paper)" stroke="var(--ill-ink)" stroke-width="2.6"/>
      <circle cx="96" cy="80" r="2.8" fill="var(--ill-ink)"/>
      <circle cx="114" cy="80" r="2.8" fill="var(--ill-ink)"/>
      <ellipse cx="105" cy="91" rx="8" ry="6" fill="var(--ill-gold)" opacity="0.7"/>
      <circle cx="105" cy="88" r="2.6" fill="var(--ill-ink)"/>
      <text x="105" y="138" text-anchor="middle" font-size="12.5" font-weight="700" fill="var(--ill-ink)">b<tspan fill="var(--ill-terra)">ear</tspan> → BAIR (air)</text>

      <!-- RIGHT: BEER (frothy mug + EE bubbles) -->
      <rect x="226" y="16" width="178" height="138" rx="14" fill="var(--ill-blue-soft)"/>
      <text x="315" y="38" text-anchor="middle" font-size="10.2" font-weight="700" letter-spacing="0.8" fill="var(--ill-blue)">RHYMES WITH CHEER</text>
      <rect x="290" y="66" width="44" height="48" rx="6" fill="var(--ill-gold)" fill-opacity="0.45" stroke="var(--ill-ink)" stroke-width="2.4"/>
      <path d="M334 76 H346 A8 8 0 0 1 346 98 H334" fill="none" stroke="var(--ill-ink)" stroke-width="2.4"/>
      <!-- Foam top -->
      <circle cx="298" cy="63" r="9" fill="var(--ill-paper)" stroke="var(--ill-blue)" stroke-width="2"/>
      <circle cx="312" cy="60" r="10" fill="var(--ill-paper)" stroke="var(--ill-blue)" stroke-width="2"/>
      <circle cx="326" cy="63" r="9" fill="var(--ill-paper)" stroke="var(--ill-blue)" stroke-width="2"/>
      <text x="315" y="138" text-anchor="middle" font-size="12.5" font-weight="700" fill="var(--ill-ink)">b<tspan fill="var(--ill-blue)">eer</tspan> → BEER (ear)</text>
    </svg>
  `,

  'recipe-receipt': () => `
    <svg viewBox="0 0 420 170" class="mnemonic-svg" role="img" aria-label="Visual trick: recipe has 3 spoken steps ending in pee; receipt has the silent p crossed out">
      ${FRAME_DIVIDER}
      <!-- LEFT: RECIPE (3-step card ending in bright PE!) -->
      <rect x="16" y="16" width="178" height="138" rx="14" fill="var(--ill-sage-soft)"/>
      <text x="105" y="38" text-anchor="middle" font-size="10.2" font-weight="700" letter-spacing="0.8" fill="var(--ill-sage)">3 SPOKEN BEATS</text>
      <rect x="52" y="52" width="106" height="62" rx="10" fill="var(--ill-paper)" stroke="var(--ill-sage)" stroke-width="2.2"/>
      <text x="105" y="75" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ill-ink)">1. RES · 2. uh</text>
      <rect x="74" y="83" width="62" height="22" rx="11" fill="var(--ill-sage)"/>
      <text x="105" y="98" text-anchor="middle" font-size="12" font-weight="800" fill="#ffffff">3. -PEE!</text>
      <text x="105" y="138" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ill-ink)">say the final "e"</text>

      <!-- RIGHT: RECEIPT (zigzag paper slip with P crossed out!) -->
      <rect x="226" y="16" width="178" height="138" rx="14" fill="var(--ill-terra-soft)"/>
      <text x="315" y="38" text-anchor="middle" font-size="10.2" font-weight="700" letter-spacing="0.8" fill="var(--ill-terra)">SILENT "P" SNIPPED</text>
      <path d="M266 52 H364 V110 L352 104 L340 112 L328 104 L316 112 L304 104 L292 112 L280 104 L266 110 Z" fill="var(--ill-paper)" stroke="var(--ill-ink)" stroke-width="2.2" stroke-linejoin="round"/>
      <text x="315" y="87" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="22" font-weight="700" fill="var(--ill-ink)">recei<tspan fill="var(--ill-terra)" opacity="0.45">p</tspan>t</text>
      <!-- Diagonal strike across the P -->
      <line x1="331" y1="93" x2="346" y2="71" stroke="var(--ill-terra)" stroke-width="3" stroke-linecap="round"/>
      <text x="315" y="138" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ill-terra)">rih-SEET (no P!)</text>
    </svg>
  `,

  'clothes-close': () => `
    <svg viewBox="0 0 420 170" class="mnemonic-svg" role="img" aria-label="Visual trick: clothes uses a hanger and sounds like close the door with a buzzing Z; close meaning nearby hisses with S">
      ${FRAME_DIVIDER}
      <!-- LEFT: CLOTHES (hanger + silent th) -->
      <rect x="16" y="16" width="178" height="138" rx="14" fill="var(--ill-blue-soft)"/>
      <text x="105" y="38" text-anchor="middle" font-size="10.2" font-weight="700" letter-spacing="0.8" fill="var(--ill-blue)">1 BEAT · NO "TH"</text>
      <!-- Coat hanger -->
      <path d="M105 56 C105 50 113 50 113 56 C113 61 105 63 105 67" fill="none" stroke="var(--ill-blue)" stroke-width="2.8" stroke-linecap="round"/>
      <path d="M105 67 L60 98 H150 Z" fill="var(--ill-paper)" stroke="var(--ill-blue)" stroke-width="2.8" stroke-linejoin="round"/>
      <text x="105" y="92" text-anchor="middle" font-size="11" font-weight="800" fill="var(--ill-blue)">KLOHZ (/z/)</text>
      <text x="105" y="136" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ill-ink)">"close" the closet!</text>

      <!-- RIGHT: CLOSE (two dots side-by-side + S hiss) -->
      <rect x="226" y="16" width="178" height="138" rx="14" fill="var(--ill-terra-soft)"/>
      <text x="315" y="38" text-anchor="middle" font-size="11" font-weight="700" letter-spacing="1.1" fill="var(--ill-terra)">NEARBY · HISS /S/</text>
      <circle cx="288" cy="84" r="15" fill="var(--ill-paper)" stroke="var(--ill-terra)" stroke-width="2.8"/>
      <circle cx="342" cy="84" r="15" fill="var(--ill-paper)" stroke="var(--ill-terra)" stroke-width="2.8"/>
      <path d="M306 84 H324" stroke="var(--ill-ink)" stroke-width="2.4" stroke-dasharray="3 3"/>
      <text x="288" y="88" text-anchor="middle" font-size="12" font-weight="800" fill="var(--ill-terra)">S</text>
      <text x="342" y="88" text-anchor="middle" font-size="12" font-weight="800" fill="var(--ill-terra)">S</text>
      <text x="315" y="136" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ill-ink)">Side-by-Side = KLOHS</text>
    </svg>
  `,

  'actually-currently': () => `
    <svg viewBox="0 0 420 170" class="mnemonic-svg" role="img" aria-label="Visual trick: actually is a plot-twist arrow meaning en fait; currently is a flowing river current meaning maintenant">
      ${FRAME_DIVIDER}
      <!-- LEFT: ACTUALLY (plot twist curve = en fait!) -->
      <rect x="16" y="16" width="178" height="138" rx="14" fill="var(--ill-terra-soft)"/>
      <text x="105" y="38" text-anchor="middle" font-size="11" font-weight="700" letter-spacing="1.1" fill="var(--ill-terra)">= "EN FAIT !"</text>
      <!-- Twist turn arrow -->
      <path d="M60 102 C60 66 116 66 116 88 C116 102 138 102 146 72" fill="none" stroke="var(--ill-terra)" stroke-width="3.8" stroke-linecap="round"/>
      <path d="M136 74 L147 68 L153 80" fill="none" stroke="var(--ill-terra)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="60" cy="102" r="6" fill="var(--ill-ink)"/>
      <text x="105" y="138" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ill-ink)">plot-twist clarify</text>

      <!-- RIGHT: CURRENTLY (flowing river current = NOW!) -->
      <rect x="226" y="16" width="178" height="138" rx="14" fill="var(--ill-blue-soft)"/>
      <text x="315" y="38" text-anchor="middle" font-size="11" font-weight="700" letter-spacing="1.1" fill="var(--ill-blue)">= "ACTUELLEMENT"</text>
      <path d="M244 76 Q268 62 292 76 T340 76 T386 76" fill="none" stroke="var(--ill-blue)" stroke-width="3.2" stroke-linecap="round"/>
      <path d="M244 96 Q268 82 292 96 T340 96 T386 96" fill="none" stroke="var(--ill-blue)" stroke-width="3.2" stroke-opacity="0.55" stroke-linecap="round"/>
      <rect x="285" y="72" width="60" height="26" rx="13" fill="var(--ill-paper)" stroke="var(--ill-blue)" stroke-width="2"/>
      <text x="315" y="89" text-anchor="middle" font-size="11.5" font-weight="800" fill="var(--ill-blue)">NOW →</text>
      <text x="315" y="138" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ill-ink)">river CURRENT = now</text>
    </svg>
  `,

  'sensible-sensitive': () => `
    <svg viewBox="0 0 420 170" class="mnemonic-svg" role="img" aria-label="Visual trick: sensible is a practical lightbulb for common sense; sensitive is a heart radiating ripples">
      ${FRAME_DIVIDER}
      <!-- LEFT: SENSIBLE (practical lightbulb) -->
      <rect x="16" y="16" width="178" height="138" rx="14" fill="var(--ill-sage-soft)"/>
      <text x="105" y="38" text-anchor="middle" font-size="11" font-weight="700" letter-spacing="1.1" fill="var(--ill-sage)">COMMON SENSE</text>
      <path d="M105 56 A20 20 0 0 0 92 91 L94 102 H116 L118 91 A20 20 0 0 0 105 56 Z" fill="var(--ill-paper)" stroke="var(--ill-sage)" stroke-width="2.6" stroke-linejoin="round"/>
      <line x1="96" y1="108" x2="114" y2="108" stroke="var(--ill-ink)" stroke-width="2.8" stroke-linecap="round"/>
      <path d="M105 46 V50 M131 62 L127 65 M79 62 L83 65" stroke="var(--ill-gold)" stroke-width="2.6" stroke-linecap="round"/>
      <text x="105" y="138" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ill-ink)">= raisonnable</text>

      <!-- RIGHT: SENSITIVE (radiating heart) -->
      <rect x="226" y="16" width="178" height="138" rx="14" fill="var(--ill-terra-soft)"/>
      <text x="315" y="38" text-anchor="middle" font-size="11" font-weight="700" letter-spacing="1.1" fill="var(--ill-terra)">FEELS DEEPLY</text>
      <circle cx="315" cy="84" r="32" fill="none" stroke="var(--ill-terra)" stroke-width="1.5" stroke-dasharray="4 4" opacity="0.6"/>
      <path d="M315 104 C315 104 287 88 287 72 C287 62 296 56 305 60 C310 62 313 66 315 70 C317 66 320 62 325 60 C334 56 343 62 343 72 C343 88 315 104 315 104 Z" fill="var(--ill-paper)" stroke="var(--ill-terra)" stroke-width="2.6" stroke-linejoin="round"/>
      <text x="315" y="138" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ill-ink)">= sensible (FR)</text>
    </svg>
  `,
};

function renderCustomTemplate(templateId, card) {
  const leftW = escapeXml(trimLabel(card.left?.word || 'Word A', 14));
  const rightW = escapeXml(trimLabel(card.right?.word || '', 14));
  const leftPh = escapeXml(trimLabel(card.left?.phonetic || card.left?.partOfSpeech || '', 16));
  const rightPh = escapeXml(trimLabel(card.right?.phonetic || card.right?.partOfSpeech || '', 16));
  const single = !card.right?.word;

  if (card.customImage) {
    return `<img class="mnemonic-custom-img" src="${escapeXml(card.customImage)}" alt="Custom visual mnemonic for ${escapeXml(card.title)}" loading="lazy">`;
  }

  switch (templateId) {
    case 'split-road':
      return `
        <svg viewBox="0 0 420 170" class="mnemonic-svg" role="img" aria-label="Fork in the road visual for ${escapeXml(card.title)}">
          <rect x="16" y="16" width="388" height="138" rx="14" fill="var(--ill-blue-soft)"/>
          <path d="M210 144 V92 L120 52 M210 92 L300 52" fill="none" stroke="var(--ill-blue)" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M210 140 V92 L126 55 M210 92 L294 55" fill="none" stroke="var(--ill-paper)" stroke-width="1.6" stroke-dasharray="4 4"/>
          <rect x="34" y="34" width="136" height="44" rx="12" fill="var(--ill-paper)" stroke="var(--ill-blue)" stroke-width="2"/>
          <text x="102" y="61" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="19" font-weight="700" fill="var(--ill-ink)">${leftW}</text>
          ${!single ? `
            <rect x="250" y="34" width="136" height="44" rx="12" fill="var(--ill-paper)" stroke="var(--ill-terra)" stroke-width="2"/>
            <text x="318" y="61" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="19" font-weight="700" fill="var(--ill-ink)">${rightW}</text>
          ` : ''}
          <text x="102" y="128" text-anchor="middle" font-size="11.5" font-weight="700" fill="var(--ill-blue)">${leftPh}</text>
          ${!single ? `<text x="318" y="128" text-anchor="middle" font-size="11.5" font-weight="700" fill="var(--ill-terra)">${rightPh}</text>` : ''}
        </svg>
      `;

    case 'sound-wave':
      return `
        <svg viewBox="0 0 420 170" class="mnemonic-svg" role="img" aria-label="Sound wave contrast visual for ${escapeXml(card.title)}">
          ${single ? '' : FRAME_DIVIDER}
          <rect x="16" y="16" width="${single ? 388 : 178}" height="138" rx="14" fill="var(--ill-blue-soft)"/>
          <path d="M${single ? 110 : 42} 84 L${single ? 150 : 62} 84 L${single ? 175 : 78} 54 L${single ? 200 : 94} 112 L${single ? 225 : 112} 66 L${single ? 255 : 134} 84 L${single ? 305 : 168} 84" fill="none" stroke="var(--ill-blue)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
          <text x="${single ? 210 : 105}" y="136" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="18" font-weight="700" fill="var(--ill-ink)">${leftW}</text>
          ${!single ? `
            <rect x="226" y="16" width="178" height="138" rx="14" fill="var(--ill-terra-soft)"/>
            <path d="M248 84 Q270 54 292 84 T336 84 T380 84" fill="none" stroke="var(--ill-terra)" stroke-width="3.4" stroke-linecap="round"/>
            <text x="315" y="136" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="18" font-weight="700" fill="var(--ill-ink)">${rightW}</text>
          ` : ''}
        </svg>
      `;

    case 'silent-letter':
      return `
        <svg viewBox="0 0 420 170" class="mnemonic-svg" role="img" aria-label="Silent letter snip visual for ${escapeXml(card.title)}">
          ${single ? '' : FRAME_DIVIDER}
          <rect x="16" y="16" width="${single ? 388 : 178}" height="138" rx="14" fill="var(--ill-sage-soft)"/>
          <circle cx="${single ? 210 : 105}" cy="76" r="24" fill="var(--ill-paper)" stroke="var(--ill-sage)" stroke-width="2.5"/>
          <path d="M${single ? 200 : 95} 76 L${single ? 208 : 103} 84 L${single ? 222 : 117} 68" fill="none" stroke="var(--ill-sage)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
          <text x="${single ? 210 : 105}" y="134" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="19" font-weight="700" fill="var(--ill-ink)">${leftW}</text>
          ${!single ? `
            <rect x="226" y="16" width="178" height="138" rx="14" fill="var(--ill-terra-soft)"/>
            <circle cx="315" cy="76" r="24" fill="var(--ill-paper)" stroke="var(--ill-terra)" stroke-width="2.5" stroke-dasharray="4 3"/>
            <line x1="298" y1="93" x2="332" y2="59" stroke="var(--ill-terra)" stroke-width="3.2" stroke-linecap="round"/>
            <text x="315" y="134" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="19" font-weight="700" fill="var(--ill-ink)">${rightW}</text>
          ` : ''}
        </svg>
      `;

    case 'heart-brain':
      return `
        <svg viewBox="0 0 420 170" class="mnemonic-svg" role="img" aria-label="Head versus heart visual for ${escapeXml(card.title)}">
          ${single ? '' : FRAME_DIVIDER}
          <rect x="16" y="16" width="${single ? 388 : 178}" height="138" rx="14" fill="var(--ill-sage-soft)"/>
          <circle cx="${single ? 210 : 105}" cy="74" r="22" fill="var(--ill-paper)" stroke="var(--ill-sage)" stroke-width="2.6"/>
          <text x="${single ? 210 : 105}" y="81" text-anchor="middle" font-size="20" font-weight="800" fill="var(--ill-sage)">★</text>
          <text x="${single ? 210 : 105}" y="132" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="18" font-weight="700" fill="var(--ill-ink)">${leftW}</text>
          ${!single ? `
            <rect x="226" y="16" width="178" height="138" rx="14" fill="var(--ill-terra-soft)"/>
            <path d="M315 96 C315 96 291 82 291 68 C291 60 298 55 306 58 C310 60 313 63 315 67 C317 63 320 60 324 58 C332 55 339 60 339 68 C339 82 315 96 315 96 Z" fill="var(--ill-paper)" stroke="var(--ill-terra)" stroke-width="2.6"/>
            <text x="315" y="132" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="18" font-weight="700" fill="var(--ill-ink)">${rightW}</text>
          ` : ''}
        </svg>
      `;

    case 'anchor-balloon':
      return `
        <svg viewBox="0 0 420 170" class="mnemonic-svg" role="img" aria-label="Anchor versus lift visual for ${escapeXml(card.title)}">
          ${single ? '' : FRAME_DIVIDER}
          <rect x="16" y="16" width="${single ? 388 : 178}" height="138" rx="14" fill="var(--ill-blue-soft)"/>
          <line x1="${single ? 210 : 105}" y1="54" x2="${single ? 210 : 105}" y2="104" stroke="var(--ill-blue)" stroke-width="3.2" stroke-linecap="round"/>
          <path d="M${single ? 184 : 79} 88 C${single ? 188 : 83} 108 ${single ? 232 : 127} 108 ${single ? 236 : 131} 88" fill="none" stroke="var(--ill-blue)" stroke-width="3.2" stroke-linecap="round"/>
          <text x="${single ? 210 : 105}" y="136" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="18" font-weight="700" fill="var(--ill-ink)">${leftW}</text>
          ${!single ? `
            <rect x="226" y="16" width="178" height="138" rx="14" fill="var(--ill-gold-soft)"/>
            <ellipse cx="315" cy="68" rx="19" ry="23" fill="var(--ill-paper)" stroke="var(--ill-terra)" stroke-width="2.6"/>
            <path d="M315 91 Q322 104 312 114" fill="none" stroke="var(--ill-terra)" stroke-width="2" stroke-linecap="round"/>
            <text x="315" y="136" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="18" font-weight="700" fill="var(--ill-ink)">${rightW}</text>
          ` : ''}
        </svg>
      `;

    case 'scale-balance':
      return `
        <svg viewBox="0 0 420 170" class="mnemonic-svg" role="img" aria-label="Side by side comparison visual for ${escapeXml(card.title)}">
          <rect x="16" y="16" width="388" height="138" rx="14" fill="var(--ill-gold-soft)"/>
          <line x1="210" y1="42" x2="210" y2="128" stroke="var(--ill-ink)" stroke-width="2.6" stroke-linecap="round"/>
          <line x1="92" y1="62" x2="328" y2="62" stroke="var(--ill-ink)" stroke-width="2.8" stroke-linecap="round"/>
          <circle cx="210" cy="62" r="6" fill="var(--ill-terra)"/>
          <rect x="42" y="76" width="132" height="44" rx="10" fill="var(--ill-paper)" stroke="var(--ill-blue)" stroke-width="2.2"/>
          <text x="108" y="103" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="18" font-weight="700" fill="var(--ill-ink)">${leftW}</text>
          ${!single ? `
            <rect x="246" y="76" width="132" height="44" rx="10" fill="var(--ill-paper)" stroke="var(--ill-terra)" stroke-width="2.2"/>
            <text x="312" y="103" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="18" font-weight="700" fill="var(--ill-ink)">${rightW}</text>
          ` : ''}
        </svg>
      `;

    case 'twin-letters':
    default:
      return `
        <svg viewBox="0 0 420 170" class="mnemonic-svg" role="img" aria-label="Letter spotlight visual for ${escapeXml(card.title)}">
          ${single ? '' : FRAME_DIVIDER}
          <rect x="16" y="16" width="${single ? 388 : 178}" height="138" rx="14" fill="var(--ill-blue-soft)"/>
          <text x="${single ? 210 : 105}" y="44" text-anchor="middle" font-size="11" font-weight="700" letter-spacing="1.1" fill="var(--ill-blue)">${leftPh || 'WORD A'}</text>
          <rect x="${single ? 110 : 32}" y="58" width="${single ? 200 : 146}" height="52" rx="12" fill="var(--ill-paper)" stroke="var(--ill-blue)" stroke-width="2.2"/>
          <text x="${single ? 210 : 105}" y="91" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="22" font-weight="700" fill="var(--ill-ink)">${leftW}</text>
          ${!single ? `
            <rect x="226" y="16" width="178" height="138" rx="14" fill="var(--ill-terra-soft)"/>
            <text x="315" y="44" text-anchor="middle" font-size="11" font-weight="700" letter-spacing="1.1" fill="var(--ill-terra)">${rightPh || 'WORD B'}</text>
            <rect x="242" y="58" width="146" height="52" rx="12" fill="var(--ill-paper)" stroke="var(--ill-terra)" stroke-width="2.2"/>
            <text x="315" y="91" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="22" font-weight="700" fill="var(--ill-ink)">${rightW}</text>
          ` : ''}
        </svg>
      `;
  }
}

export function renderCardVisual(card, { eager = false } = {}) {
  if (card.customImage) {
    return renderCustomTemplate('image', card);
  }
  if (card.photo) {
    const leftCap = card.left?.photoCaption ? escapeXml(card.left.photoCaption) : '';
    const rightCap = card.right?.photoCaption ? escapeXml(card.right.photoCaption) : '';
    const thirdCap = card.third?.photoCaption ? escapeXml(card.third.photoCaption) : '';
    const hasThird = Boolean(card.third?.word);
    const loadingAttr = eager ? 'eager' : 'lazy';
    const fetchPriorityAttr = eager ? ' fetchpriority="high"' : '';
    return `
      <figure class="photo-diptych">
        <img
          class="mnemonic-photo"
          src="${escapeXml(card.photo)}"
          alt="Photorealistic visual comparison for ${escapeXml(card.title)}"
          width="840"
          height="472"
          loading="${loadingAttr}"
          decoding="async"${fetchPriorityAttr}
        />
        ${
          leftCap || rightCap || thirdCap
            ? `
          <figcaption class="photo-captions ${hasThird ? 'has-third' : ''}" aria-hidden="true">
            ${leftCap ? `<span class="photo-cap cap-left">${leftCap}</span>` : '<span></span>'}
            ${rightCap ? `<span class="photo-cap cap-right">${rightCap}</span>` : '<span></span>'}
            ${hasThird ? (thirdCap ? `<span class="photo-cap cap-third">${thirdCap}</span>` : '<span></span>') : ''}
          </figcaption>
        `
            : ''
        }
      </figure>
    `;
  }
  if (card.illustration === 'request-draft' || card.isRequest) {
    const leftW = escapeXml(card.left?.word || 'Word 1');
    const rightW = escapeXml(card.right?.word || '');
    const hasPair = Boolean(rightW);
    return `
      <div class="request-diptych ${hasPair ? 'has-pair' : ''}" role="img" aria-label="Word request card for ${escapeXml(card.title)}">
        <div class="request-pane pane-left">
          <span class="request-pane-word">${leftW}</span>
        </div>
        ${
          hasPair
            ? `
          <span class="request-vs-badge" aria-hidden="true">vs</span>
          <div class="request-pane pane-right">
            <span class="request-pane-word">${rightW}</span>
          </div>
        `
            : ''
        }
        <span class="request-draft-pill">Card request · ready to refine</span>
      </div>
    `;
  }
  const builtIn = BUILTIN_SVGS[card.illustration];
  if (builtIn) {
    return builtIn();
  }
  return renderCustomTemplate(card.illustration || 'twin-letters', card);
}
