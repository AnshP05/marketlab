export function IconSymbols() {
    return (
<svg width="0" height="0" style={{position: "absolute"}} aria-hidden="true"><defs>
<symbol id="i-grid" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></symbol>
<symbol id="i-table" viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 10h16M4 14h16M12 10v9"/></symbol>
<symbol id="i-wallet" viewBox="0 0 24 24"><path d="M20 8V5H5a2 2 0 0 0-2 2v12h17V8H5a1 1 0 0 1 0-2"/><path d="M20 11h-5v5h5M17 13.5h.1"/></symbol>
<symbol id="i-plus" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></symbol>
<symbol id="i-refresh" viewBox="0 0 24 24"><path d="M20 7v5h-5M4 17v-5h5M19 12a7 7 0 0 0-12-5M5 12a7 7 0 0 0 12 5"/></symbol>
<symbol id="i-lock" viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></symbol>
</defs></svg>
    );
}

export function HeroArtwork() {
    return (
<svg className="hero-art" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 190" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id="ml-art-glass" x1="0" y1="1" x2=".9" y2="0" gradientUnits="objectBoundingBox">
            <stop stopColor="#152f52"/><stop offset=".42" stopColor="#155275"/><stop offset=".7" stopColor="#15455e"/><stop offset="1" stopColor="#123048"/>
          </linearGradient>
          <linearGradient id="ml-art-rim" x1="0" x2="1" y1="1" y2=".1">
            <stop stopColor="#347abc"/><stop offset=".31" stopColor="#60dff4"/><stop offset=".59" stopColor="#c0faff"/><stop offset="1" stopColor="#4284ed"/>
          </linearGradient>
          <linearGradient id="ml-art-under" x1="0" x2="1" y1="0" y2=".8">
            <stop stopColor="#192c49"/><stop offset=".49" stopColor="#1a345c"/><stop offset="1" stopColor="#28234f"/>
          </linearGradient>
          <linearGradient id="ml-art-metal" x1="0" x2=".8" y1="0" y2="1">
            <stop stopColor="#f1ffff"/><stop offset=".38" stopColor="#b9f6ff"/><stop offset=".72" stopColor="#7cdbff"/><stop offset="1" stopColor="#5ab4f7"/>
          </linearGradient>
          <radialGradient id="ml-art-halo">
            <stop stopColor="#297fbb" stopOpacity=".3"/><stop offset=".6" stopColor="#2365a4" stopOpacity=".14"/><stop offset="1" stopColor="#1a5493" stopOpacity="0"/>
          </radialGradient>
          <pattern id="ml-art-hatch" width="4" height="4" patternUnits="userSpaceOnUse">
            <path d="M0 4 4 0" fill="none" stroke="#b7e5ff" strokeWidth=".45" opacity=".22"/>
          </pattern>
          <path id="ml-art-plate" d="M9 0h102l9 9v102l-9 9H9l-9-9V9Z"/>
          <path id="ml-art-mark" d="M24 88V32h13l23 28 23-28h13v56H82V54L60 80 38 54v34Z"/>
          <g id="ml-art-seam" fill="none" stroke="currentColor" strokeWidth=".8">
            <path d="M7 18V12l5-5h24m48 0h24l5 5v15m0 59v21l-6 6H87m-48 0H12l-5-5V88"/>
            <path d="M47 7h26m-26 106h26" opacity=".6"/>
            <circle cx="14" cy="14" r="1.7"/><circle cx="106" cy="14" r="1.7"/>
            <circle cx="14" cy="106" r="1.7"/><circle cx="106" cy="106" r="1.7"/>
          </g>
        </defs>
        <ellipse cx="184" cy="118" rx="166" ry="72" fill="url(#ml-art-halo)"/>
        <g fill="none" stroke="#6187a6" strokeWidth=".7">
          <path d="m26 90 126 51m110-111 56 23m-68 70 82-51M40 128l30-19" opacity=".37"/>
          <path d="m23 90 4-2m-2 4 4-2m285-37 6-1m-5-2 3 5m11 16 5 2" opacity=".68"/>
          <path d="m94 39 55-21m86 143 42-17" strokeDasharray="2 5" opacity=".5"/>
        </g>
        <g transform="matrix(1 .4 -.8 .52 168 59)">
          <use href="#ml-art-plate" transform="translate(4.2 5.2)" fill="#1e2243" stroke="#746cbd" strokeWidth="1.3"/>
          <use href="#ml-art-plate" fill="url(#ml-art-under)" stroke="#857bd8" strokeWidth="1.45"/>
          <use href="#ml-art-seam" color="#a2a6fb" opacity=".55"/>
        </g>
        <g transform="matrix(1 .4 -.8 .52 168 42)">
          <use href="#ml-art-plate" transform="translate(4.2 5.2)" fill="#172f4d" stroke="#416aa7" strokeWidth="1.2"/>
          <use href="#ml-art-plate" fill="url(#ml-art-under)" stroke="#5897da" strokeWidth="1.5"/>
          <use href="#ml-art-seam" color="#8dc2ed" opacity=".75"/>
        </g>
        <g transform="matrix(1 .4 -.8 .52 168 21)">
          <use href="#ml-art-plate" transform="translate(5.7 7.2)" fill="#133956" stroke="#3188b8" strokeWidth="1.5"/>
          <use href="#ml-art-plate" fill="url(#ml-art-glass)" stroke="url(#ml-art-rim)" strokeWidth="1.8"/>
          <use href="#ml-art-plate" fill="url(#ml-art-hatch)"/>
          <use href="#ml-art-seam" color="#91ddf0"/>
          <path d="M9 35v24m0 4v7m102-23v17" fill="none" stroke="#8ad6e8" strokeWidth="1.5" opacity=".65"/>
          <use href="#ml-art-mark" transform="translate(2.8 3.5)" fill="#0b5779" stroke="#4195b5" strokeWidth=".9"/>
          <use href="#ml-art-mark" fill="url(#ml-art-metal)" stroke="#c4f5ff" strokeWidth=".8" strokeLinejoin="round"/>
        </g>
        <g fill="none" stroke="#70bdd2" opacity=".6" strokeWidth="1">
          <path d="M44 55h7m-3.5-3.5v7m253 65h7m-3.5-3.5v7"/>
          <path d="M88 147v6h8m165-136h8v6" opacity=".65"/>
        </g>
      </svg>
    );
}
