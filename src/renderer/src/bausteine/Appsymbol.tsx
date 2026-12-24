/** Das V im Würfel aus paket/symbol.svg, hier ohne den Grund */
export function Appsymbol() {
  return (
    <svg viewBox="200 200 624 624" aria-hidden="true">
      <defs>
        <linearGradient id="appsymbol" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b9dcff" />
          <stop offset="1" stopColor="#5aa9ff" />
        </linearGradient>
      </defs>
      <path d="M512 232 755 372 512 512 269 372Z" fill="#5aa9ff" fillOpacity="0.28" />
      <path d="M269 372 512 512V792L269 652Z M755 372 512 512V792L755 652Z" fill="#5aa9ff" fillOpacity="0.13" />
      <path d="M269 372 398 446 512 646 626 446 755 372 512 792Z" fill="url(#appsymbol)" stroke="url(#appsymbol)" strokeWidth="22" strokeLinejoin="round" />
    </svg>
  )
}
