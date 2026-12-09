/* Runeblade HUD icons: original SVG art, composed in layers (backdrop glow, cast shadow, body, facet light, rim light, sparks) + shared vignette, inner light, rim ring and grain. */
export const DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
<filter id="hd-gl" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="1.5"/></filter>
<filter id="hd-gl2" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="3.6"/></filter>
<filter id="hd-grain" filterUnits="userSpaceOnUse" x="0" y="0" width="64" height="64"><feTurbulence type="fractalNoise" baseFrequency=".95" numOctaves="2" seed="11"/><feColorMatrix type="saturate" values="0"/></filter>
<radialGradient id="hd-vg" cx="50%" cy="46%" r="62%"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".42"/></radialGradient>
<radialGradient id="hd-il" cx="34%" cy="14%" r="60%"><stop offset="0" stop-color="#fff" stop-opacity=".42"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<linearGradient id="hd-rim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".6"/></linearGradient>
</defs></svg>`;

const wrap = (body, vb = 64) => `<svg viewBox="0 0 ${vb} ${vb}" preserveAspectRatio="xMidYMid slice">${body}
<rect width="64" height="64" fill="url(#hd-vg)"/><rect width="64" height="64" fill="url(#hd-il)"/>
<rect width="64" height="64" filter="url(#hd-grain)" opacity=".42" style="mix-blend-mode:soft-light"/>
<circle cx="32" cy="32" r="31" fill="none" stroke="url(#hd-rim)" stroke-width="2"/></svg>`;
const bg = (id, a, b, y = 60) => `<radialGradient id="${id}" cx="50%" cy="${y}%" r="78%"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient>`;

export const ICONS = {
rupture: wrap(`<defs>${bg('r1', '#e0461e', '#16050a', 96)}
 <linearGradient id="r2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe6a0"/><stop offset=".22" stop-color="#f2c14e"/><stop offset=".55" stop-color="#c8162e"/><stop offset="1" stop-color="#4a0612"/></linearGradient>
 <linearGradient id="r3" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f2c14e"/><stop offset=".5" stop-color="#a8102a"/><stop offset="1" stop-color="#3a040e"/></linearGradient>
 <linearGradient id="r4" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ffd27a"/><stop offset="1" stop-color="#fff6dc"/></linearGradient></defs>
 <rect width="64" height="64" fill="url(#r1)"/>
 <ellipse cx="32" cy="56" rx="30" ry="10" fill="#ffb040" opacity=".75" filter="url(#hd-gl2)"/>
 <ellipse cx="32" cy="26" rx="20" ry="22" fill="#ff5a2a" opacity=".3" filter="url(#hd-gl2)"/>
 <path d="M2 56 L16 53 L26 58 M62 55 L48 52 L38 58 M32 57 L30 64" stroke="#ffb040" stroke-width="3" fill="none" filter="url(#hd-gl)"/>
 <path d="M2 56 L16 53 L26 58 M62 55 L48 52 L38 58 M32 57 L30 64" stroke="#fff1cf" stroke-width="1" fill="none"/>
 <path d="M8 57 L16 24 L25 57 Z" fill="url(#r3)"/><path d="M16 24 L25 57 L19 57 Z" fill="#000" opacity=".32"/><path d="M16 24 L8 57" stroke="#ffe6a0" stroke-width=".9" opacity=".85"/>
 <path d="M39 57 L49 20 L57 57 Z" fill="url(#r3)"/><path d="M49 20 L57 57 L51 57 Z" fill="#000" opacity=".32"/><path d="M49 20 L39 57" stroke="#ffe6a0" stroke-width=".9" opacity=".85"/>
 <path d="M21 59 L32 4 L43 59 Z" fill="url(#r2)"/><path d="M32 4 L43 59 L34 59 Z" fill="#000" opacity=".3"/><path d="M32 4 L21 59" stroke="#fff6dc" stroke-width="1.1"/>
 <g filter="url(#hd-gl)"><path d="M32 24 V48 M27 32 L32 28 L37 32 M27.5 40 L32 36 L36.5 40" stroke="#ffcc55" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>
 <path d="M32 24 V48 M27 32 L32 28 L37 32 M27.5 40 L32 36 L36.5 40" stroke="url(#r4)" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
 <g fill="#ffe08a"><circle cx="11" cy="16" r="1.4"/><circle cx="55" cy="12" r="1.2"/><circle cx="20" cy="9" r="1"/><circle cx="45" cy="6" r="1.3"/><circle cx="6" cy="36" r=".9"/><circle cx="59" cy="34" r="1"/></g>`),

runeforge: wrap(`<defs>${bg('f1', '#9a4312', '#110906', 78)}
 <linearGradient id="f2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a5b0b6"/><stop offset=".22" stop-color="#586168"/><stop offset="1" stop-color="#12161a"/></linearGradient>
 <linearGradient id="f3" x1="0" x2="1"><stop offset="0" stop-color="#bac3c8"/><stop offset=".5" stop-color="#566067"/><stop offset="1" stop-color="#181d21"/></linearGradient>
 <linearGradient id="f4" x1="0" x2="1"><stop offset="0" stop-color="#9a6a3c"/><stop offset="1" stop-color="#3e2615"/></linearGradient></defs>
 <rect width="64" height="64" fill="url(#f1)"/>
 <ellipse cx="32" cy="33" rx="25" ry="11" fill="#ffa030" opacity=".7" filter="url(#hd-gl2)"/>
 <ellipse cx="32" cy="60" rx="24" ry="4" fill="#000" opacity=".5"/>
 <path d="M8 36 H56 C55 42 50 45 43 45 L45 50 H47 V59 H17 V50 H19 L21 45 C13 45 9 42 8 36Z" fill="url(#f2)"/>
 <path d="M8 36 H56 L52 40 H12Z" fill="#fff" opacity=".18"/><path d="M8 36 H56" stroke="#e6eef0" stroke-width="1.3"/>
 <path d="M17 59 V50 H47" stroke="#000" stroke-width="1" opacity=".5" fill="none"/><path d="M21 45 L19 50 M43 45 L45 50" stroke="#000" opacity=".35"/>
 <path d="M13 36 H51 L49 38.6 H15Z" fill="#ffc050" filter="url(#hd-gl)"/><path d="M15 36.6 H49" stroke="#fff3c0" stroke-width="1"/>
 <path d="M20 40 C26 42 38 42 44 40" stroke="#000" stroke-width="1" opacity=".3" fill="none"/>
 <g transform="rotate(-36 41 22)"><rect x="38" y="19" width="6.4" height="42" rx="2" fill="url(#f4)"/><rect x="38" y="19" width="2" height="42" fill="#c99a68" opacity=".7"/><path d="M38 28 H44 M38 36 H44 M38 44 H44" stroke="#2a190d" stroke-width="1" opacity=".6"/>
 <rect x="25" y="6" width="32" height="16" rx="2.5" fill="url(#f3)"/><rect x="25" y="6" width="32" height="3.2" fill="#e5edf0" opacity=".85"/><rect x="25" y="18" width="32" height="4" fill="#000" opacity=".38"/>
 <path d="M29 14 H36 M46 14 H53" stroke="#ff9a30" stroke-width="2" filter="url(#hd-gl)"/><path d="M29 14 H36 M46 14 H53" stroke="#fff0b8" stroke-width=".8"/></g>
 <g fill="#ffe08a"><circle cx="13" cy="25" r="2"/><circle cx="51" cy="21" r="1.5"/><circle cx="21" cy="16" r="1"/><circle cx="57" cy="31" r="1.2"/><circle cx="8" cy="31" r="1"/><circle cx="31" cy="11" r=".9"/></g>
 <g stroke="#ffd27a" stroke-width="1.4" stroke-linecap="round"><path d="M17 31 L10 21"/><path d="M26 28 L24 18"/><path d="M11 32 L4 28"/><path d="M48 30 L55 25"/></g>`),

frenzy: wrap(`<defs>${bg('z1', '#8a1020', '#0a0206', 52)}
 <linearGradient id="z2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff4ec"/><stop offset=".35" stop-color="#ff6a54"/><stop offset="1" stop-color="#7a0a18"/></linearGradient></defs>
 <rect width="64" height="64" fill="url(#z1)"/>
 <circle cx="32" cy="32" r="26" fill="#ff2a2a" opacity=".22" filter="url(#hd-gl2)"/>
 <circle cx="32" cy="32" r="25" fill="none" stroke="#2a0409" stroke-width="4"/>
 <circle cx="32" cy="32" r="25" fill="none" stroke="#ff5a46" stroke-width="2" opacity=".75" filter="url(#hd-gl)"/>
 <circle cx="32" cy="32" r="25" fill="none" stroke="#ff8a72" stroke-width="1" stroke-dasharray="2 4.2"/>
 <circle cx="32" cy="32" r="18" fill="none" stroke="#ff6a52" stroke-width=".8" opacity=".6"/>
 <path d="M32 7 L38 32 L32 57 L26 32Z M7 32 L32 26 L57 32 L32 38Z" fill="#3a0710" opacity=".55"/>
 <path d="M32 9 L35 32 L32 55 L29 32Z M9 32 L32 29 L55 32 L32 35Z" fill="none" stroke="#ff6a52" stroke-width=".7" opacity=".7"/>
 <g filter="url(#hd-gl)" opacity=".9" fill="#ff3a2a"><path d="M11 6 C36 20 41 46 27 62 C30 43 24 24 11 6Z"/><path d="M26 3 C52 18 56 44 42 59 C45 41 39 22 26 3Z"/><path d="M41 7 C62 22 64 43 54 57 C56 40 52 24 41 7Z"/></g>
 <path d="M11 6 C36 20 41 46 27 62 C30 43 24 24 11 6Z" fill="url(#z2)"/><path d="M26 3 C52 18 56 44 42 59 C45 41 39 22 26 3Z" fill="url(#z2)"/><path d="M41 7 C62 22 64 43 54 57 C56 40 52 24 41 7Z" fill="url(#z2)"/>
 <path d="M11 6 C30 22 33 36 27 62 M26 3 C46 20 49 36 42 59" stroke="#fff" stroke-width=".8" fill="none" opacity=".55"/>
 <path d="M16 14 C26 26 30 40 24 52 M31 10 C42 24 47 38 40 50" stroke="#5a0610" stroke-width="1" fill="none" opacity=".5"/>
 <circle cx="32" cy="32" r="4" fill="#ff2a2a" filter="url(#hd-gl)"/><circle cx="32" cy="32" r="1.7" fill="#fff"/>
 <g fill="#ffb09a"><circle cx="9" cy="48" r="1.2"/><circle cx="55" cy="14" r="1.1"/><circle cx="52" cy="52" r=".9"/></g>`),

mend: wrap(`<defs>${bg('m1', '#238a42', '#04120a', 52)}
 <linearGradient id="m2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#dcffc8"/><stop offset=".5" stop-color="#58e07a"/><stop offset="1" stop-color="#0f6a34"/></linearGradient>
 <linearGradient id="m3" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#7dffb0"/><stop offset="1" stop-color="#f6fff0"/></linearGradient></defs>
 <rect width="64" height="64" fill="url(#m1)"/>
 <circle cx="32" cy="30" r="23" fill="#4cff8a" opacity=".32" filter="url(#hd-gl2)"/>
 <circle cx="32" cy="30" r="22" fill="none" stroke="#7dffb0" stroke-width="1.1" opacity=".55" stroke-dasharray="1.6 3.6"/>
 <circle cx="32" cy="30" r="16" fill="none" stroke="#7dffb0" stroke-width=".6" opacity=".4"/>
 <ellipse cx="32" cy="58" rx="20" ry="4" fill="#000" opacity=".4"/>
 <path d="M31 59 C12 57 6 42 8 31 C22 31 30 40 31 59Z" fill="url(#m2)"/><path d="M33 59 C52 57 58 42 56 31 C42 31 34 40 33 59Z" fill="url(#m2)"/>
 <path d="M31 59 C14 56 8 44 8 31 L19 34 C24 40 28 46 31 59Z" fill="#fff" opacity=".18"/><path d="M33 59 C50 56 56 44 56 31 L45 34 C40 40 36 46 33 59Z" fill="#000" opacity=".22"/>
 <path d="M31 58 C24 46 18 40 10 33 M33 58 C40 46 46 40 54 33 M24 40 L20 42 M40 40 L44 42" stroke="#0b4a22" stroke-width="1" fill="none" opacity=".8"/>
 <g filter="url(#hd-gl)"><path d="M32 53 V11 M32 28 L17 11 M32 28 L47 11" stroke="#4cff8a" stroke-width="7.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>
 <path d="M32 53 V11 M32 28 L17 11 M32 28 L47 11" stroke="#0d391c" stroke-width="5.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
 <path d="M32 53 V11 M32 28 L17 11 M32 28 L47 11" stroke="url(#m3)" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
 <path d="M31.4 50 V14" stroke="#fff" stroke-width=".8" opacity=".9"/>
 <g fill="#eaffe0"><path d="M52 21 l1.4 3.2 3.2 1.4 -3.2 1.4 -1.4 3.2 -1.4 -3.2 -3.2 -1.4 3.2 -1.4z"/><path d="M11 18 l1.1 2.4 2.4 1.1 -2.4 1.1 -1.1 2.4 -1.1 -2.4 -2.4 -1.1 2.4 -1.1z"/><circle cx="47" cy="46" r="1.2"/><circle cx="17" cy="47" r="1"/><circle cx="56" cy="40" r=".8"/></g>`),

blink: wrap(`<defs>${bg('b1', '#15708c', '#030b12', 50)}
 <linearGradient id="b2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4ffff"/><stop offset=".5" stop-color="#7fe7ff"/><stop offset="1" stop-color="#1c7da0"/></linearGradient>
 <linearGradient id="b3" x1="1" x2="0"><stop offset="0" stop-color="#a6f4ff" stop-opacity=".95"/><stop offset="1" stop-color="#a6f4ff" stop-opacity="0"/></linearGradient>
 <linearGradient id="b4" x1="0" y1="0" x2="1"><stop offset="0" stop-color="#7fe7ff" stop-opacity="0"/><stop offset="1" stop-color="#7fe7ff" stop-opacity=".5"/></linearGradient></defs>
 <rect width="64" height="64" fill="url(#b1)"/>
 <path d="M0 64 L34 0 H64 V64Z" fill="url(#b4)" opacity=".35"/>
 <g stroke="url(#b3)" stroke-linecap="round"><path d="M4 20 H34" stroke-width="2"/><path d="M0 30 H32" stroke-width="3.4"/><path d="M6 41 H36" stroke-width="2.2"/><path d="M12 51 H30" stroke-width="1.2"/><path d="M10 12 H26" stroke-width="1.2"/></g>
 <g transform="translate(-5 2)">
 <g fill="#7fe7ff">
 <g opacity=".14" transform="translate(-26 0)"><circle cx="46" cy="16" r="5"/><path d="M38 23 L54 23 L56 41 L51 59 L46 59 L45 47 L41 59 L36 59 L38 41Z"/></g>
 <g opacity=".26" transform="translate(-17 0)"><circle cx="46" cy="16" r="5"/><path d="M38 23 L54 23 L56 41 L51 59 L46 59 L45 47 L41 59 L36 59 L38 41Z"/></g>
 <g opacity=".42" transform="translate(-8 0)"><circle cx="46" cy="16" r="5"/><path d="M38 23 L54 23 L56 41 L51 59 L46 59 L45 47 L41 59 L36 59 L38 41Z"/></g></g>
 <g filter="url(#hd-gl)" opacity=".9" fill="#7fe7ff"><circle cx="46" cy="16" r="5"/><path d="M38 23 L54 23 L56 41 L51 59 L46 59 L45 47 L41 59 L36 59 L38 41Z"/></g>
 <circle cx="46" cy="16" r="5" fill="url(#b2)"/><path d="M38 23 L54 23 L56 41 L51 59 L46 59 L45 47 L41 59 L36 59 L38 41Z" fill="url(#b2)"/>
 <path d="M38 23 L54 23 L55 30 L38 30Z" fill="#fff" opacity=".35"/><path d="M54 23 L56 41 L51 59" stroke="#fff" stroke-width="1.1" fill="none" opacity=".85"/>
 <path d="M44 24 L47 49 M50 26 L51 44" stroke="#1c7da0" stroke-width=".9" opacity=".55"/><path d="M50 12 l3 -2" stroke="#06202e" stroke-width="1.5"/></g>
 <g fill="#d8fbff"><circle cx="30" cy="9" r="1"/><circle cx="20" cy="50" r="1.3"/><circle cx="58" cy="52" r="1"/><circle cx="12" cy="35" r="1"/></g>`),

attack: wrap(`<defs>${bg('a1', '#7a3212', '#120807', 40)}
 <linearGradient id="a2" x1="0" x2="1"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="#d3dbde"/><stop offset=".52" stop-color="#6b7880"/><stop offset="1" stop-color="#252e33"/></linearGradient>
 <linearGradient id="a3" x1="0" x2="1"><stop offset="0" stop-color="#b78454"/><stop offset="1" stop-color="#4a2f1b"/></linearGradient></defs>
 <rect width="64" height="64" fill="url(#a1)"/>
 <ellipse cx="32" cy="36" rx="22" ry="22" fill="#ff7a2a" opacity=".45" filter="url(#hd-gl2)"/>
 <g transform="rotate(41 32 32) translate(0 -1)"><path d="M32 4 L37 11 V40 H27 V11Z" fill="url(#a2)"/><path d="M32 4 V40" stroke="#56636a" stroke-width=".8"/><path d="M32 12 V35" stroke="#ff9a3a" stroke-width="2" filter="url(#hd-gl)"/>
 <rect x="19" y="40" width="26" height="5" rx="2" fill="url(#a3)"/><rect x="19" y="40" width="26" height="1.6" fill="#e0b17c" opacity=".8"/><rect x="29.5" y="45" width="5" height="12" rx="2" fill="#4a3322"/><circle cx="32" cy="59" r="3.2" fill="#d79a52"/></g>
 <g transform="rotate(-41 32 32) translate(0 -1)"><path d="M32 4 L37 11 V40 H27 V11Z" fill="url(#a2)"/><path d="M32 4 V40" stroke="#56636a" stroke-width=".8"/><path d="M27 11 V40 H29.5 V12Z" fill="#fff" opacity=".4"/>
 <rect x="19" y="40" width="26" height="5" rx="2" fill="url(#a3)"/><rect x="19" y="40" width="26" height="1.6" fill="#e0b17c" opacity=".8"/><rect x="29.5" y="45" width="5" height="12" rx="2" fill="#4a3322"/><circle cx="32" cy="59" r="3.2" fill="#d79a52"/></g>
 <circle cx="32" cy="26" r="3" fill="#fff" opacity=".5" filter="url(#hd-gl)"/>`),

/* top-bar buttons */
bag: wrap(`<defs>${bg('g1', '#4a3a2a', '#0e0b09', 30)}
 <linearGradient id="g2" x1="0" x2="1"><stop offset="0" stop-color="#b07a48"/><stop offset=".5" stop-color="#7a4d2a"/><stop offset="1" stop-color="#3a2212"/></linearGradient></defs>
 <rect width="64" height="64" fill="url(#g1)"/><ellipse cx="32" cy="30" rx="22" ry="20" fill="#ffb46a" opacity=".16" filter="url(#hd-gl2)"/>
 <ellipse cx="32" cy="56" rx="19" ry="3.5" fill="#000" opacity=".5"/>
 <path d="M22 22 C22 8 42 8 42 22" stroke="#2a1a0e" stroke-width="4" fill="none"/><path d="M22 22 C22 10 42 10 42 22" stroke="#9a6a3c" stroke-width="1.6" fill="none"/>
 <path d="M13 24 C20 20 44 20 51 24 L55 52 C44 57 20 57 9 52Z" fill="url(#g2)"/>
 <path d="M13 24 C20 20 44 20 51 24 L47 26 C40 23 24 23 17 26Z" fill="#e6b37e" opacity=".55"/><path d="M51 24 L55 52 C48 55 44 55.5 40 56 L44 28Z" fill="#000" opacity=".28"/>
 <path d="M18 34 C28 38 36 38 46 34" stroke="#2a1a0e" stroke-width="1.6" fill="none"/><path d="M18 33 C28 37 36 37 46 33" stroke="#d29a62" stroke-width="1" fill="none" opacity=".7"/>
 <rect x="26" y="34" width="12" height="12" rx="2" fill="#d6a644"/><rect x="26" y="34" width="12" height="3" fill="#fff3b8" opacity=".7"/><circle cx="32" cy="41" r="2.2" fill="#5a3a12"/>
 <path d="M16 42 L18 50 M48 42 L46 50" stroke="#2a1a0e" stroke-width=".8" opacity=".6"/>`),
echoes: wrap(`<defs>${bg('e1', '#4a1f8a', '#07030f', 55)}
 <linearGradient id="e2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6eaff"/><stop offset=".5" stop-color="#b98cff"/><stop offset="1" stop-color="#5a2ab0" stop-opacity=".3"/></linearGradient></defs>
 <rect width="64" height="64" fill="url(#e1)"/>
 <g fill="none" stroke="#b98cff" stroke-linecap="round"><path d="M8 32 A24 24 0 0 1 32 8" stroke-width="2" opacity=".5"/><path d="M56 32 A24 24 0 0 0 32 8" stroke-width="2" opacity=".5"/></g>
 <ellipse cx="32" cy="34" rx="19" ry="21" fill="#9a63ff" opacity=".55" filter="url(#hd-gl2)"/>
 <path d="M32 11 C43 11 47 21 47 31 V53 L41 48 L37 55 L32 48 L27 55 L23 48 L17 53 V31 C17 21 21 11 32 11Z" fill="url(#e2)"/>
 <path d="M32 11 C21 11 17 21 17 31 V53" stroke="#fff" stroke-width="1.1" fill="none" opacity=".7"/>
 <path d="M20 22 C15 16 16 10 21 6 C20 12 23 16 26 18Z M44 22 C49 16 48 10 43 6 C44 12 41 16 38 18Z" fill="#eadcff"/>
 <path d="M23 28 L31 31 L27 34Z M41 28 L33 31 L37 34Z" fill="#1a0a3a"/><circle cx="28" cy="31" r="1.2" fill="#fff"/><circle cx="36" cy="31" r="1.2" fill="#fff"/>
 <g fill="#e5d0ff"><circle cx="10" cy="20" r="1.2"/><circle cx="55" cy="22" r="1"/><circle cx="52" cy="46" r="1.3"/><circle cx="12" cy="48" r="1"/></g>`),
stats: wrap(`<defs>${bg('s1', '#5a4a24', '#0d0b05', 40)}
 <linearGradient id="s2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8a8f8c"/><stop offset=".5" stop-color="#454a49"/><stop offset="1" stop-color="#171b1a"/></linearGradient></defs>
 <rect width="64" height="64" fill="url(#s1)"/><ellipse cx="32" cy="30" rx="22" ry="22" fill="#ffd27a" opacity=".16" filter="url(#hd-gl2)"/>
 <ellipse cx="33" cy="57" rx="18" ry="3" fill="#000" opacity=".5"/>
 <path d="M14 8 H50 V46 L32 58 L14 46Z" fill="url(#s2)"/><path d="M14 8 H50 V13 H14Z" fill="#fff" opacity=".3"/><path d="M14 8 V46 L32 58 V40Z" fill="#fff" opacity=".1"/><path d="M50 8 V46 L32 58" stroke="#000" stroke-width="1" fill="none" opacity=".45"/>
 <g filter="url(#hd-gl)" opacity=".9"><path d="M22 42 V32 M30 42 V22 M38 42 V28 M46 42 V16" stroke="#5fe3d0" stroke-width="5" stroke-linecap="round" transform="translate(-6 -4)"/></g>
 <g transform="translate(-6 -4)"><path d="M22 42 V32 M30 42 V22 M38 42 V28 M46 42 V16" stroke="#0b2a28" stroke-width="5" stroke-linecap="round"/><path d="M22 42 V32 M30 42 V22 M38 42 V28 M46 42 V16" stroke="#8ff5e2" stroke-width="2.2" stroke-linecap="round"/></g>
 <path d="M17 11 H47" stroke="#c9d1cf" stroke-width=".8" opacity=".7"/>`),
skills: wrap(`<defs>${bg('k1', '#14507a', '#04090f', 45)}
 <linearGradient id="k2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="#7fd8ff"/><stop offset="1" stop-color="#1c5aa0"/></linearGradient></defs>
 <rect width="64" height="64" fill="url(#k1)"/>
 <circle cx="32" cy="32" r="23" fill="none" stroke="#7fd8ff" stroke-width="1" opacity=".55" stroke-dasharray="2 3.4"/><circle cx="32" cy="32" r="26" fill="#3fa8ff" opacity=".2" filter="url(#hd-gl2)"/>
 <g filter="url(#hd-gl)" fill="#4cc2ff" opacity=".9"><path d="M32 6 L38 26 L58 32 L38 38 L32 58 L26 38 L6 32 L26 26Z"/></g>
 <path d="M32 6 L38 26 L58 32 L38 38 L32 58 L26 38 L6 32 L26 26Z" fill="url(#k2)"/><path d="M32 6 L38 26 L32 32Z M32 58 L26 38 L32 32Z M6 32 L26 26 L32 32Z M58 32 L38 38 L32 32Z" fill="#000" opacity=".22"/>
 <path d="M32 6 L26 26 L6 32" stroke="#fff" stroke-width=".9" fill="none" opacity=".85"/><circle cx="32" cy="32" r="3" fill="#fff"/>
 <g fill="#cdeeff"><circle cx="13" cy="14" r="1.2"/><circle cx="52" cy="50" r="1.2"/><circle cx="52" cy="13" r="1"/></g>`),
menu: wrap(`<defs>${bg('n1', '#3a3f45', '#0a0c0e', 30)}
 <linearGradient id="n2" x1="0" x2="1" y2="1"><stop offset="0" stop-color="#b4bcc0"/><stop offset=".5" stop-color="#5c656b"/><stop offset="1" stop-color="#20262a"/></linearGradient></defs>
 <rect width="64" height="64" fill="url(#n1)"/><ellipse cx="32" cy="32" rx="22" ry="22" fill="#fff" opacity=".07" filter="url(#hd-gl2)"/>
 <ellipse cx="33" cy="56" rx="19" ry="3" fill="#000" opacity=".45"/>
 <path d="M13 17 H51 C54 17 54 23 51 23 H13 C10 23 10 17 13 17Z M13 29 H51 C54 29 54 35 51 35 H13 C10 35 10 29 13 29Z M13 41 H51 C54 41 54 47 51 47 H13 C10 47 10 41 13 41Z" fill="url(#n2)"/>
 <path d="M14 18 H50 M14 30 H50 M14 42 H50" stroke="#fff" stroke-width="1.3" opacity=".7" stroke-linecap="round"/><path d="M14 22.5 H50 M14 34.5 H50 M14 46.5 H50" stroke="#000" stroke-width="1" opacity=".4"/>
 <g fill="#ff9a3a" filter="url(#hd-gl)"><circle cx="18" cy="20" r="1.6"/><circle cx="18" cy="32" r="1.6"/><circle cx="18" cy="44" r="1.6"/></g><g fill="#ffd9a0"><circle cx="18" cy="20" r=".8"/><circle cx="18" cy="32" r=".8"/><circle cx="18" cy="44" r=".8"/></g>`)
};
