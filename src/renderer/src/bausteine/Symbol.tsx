import { useLayout } from '../zustand/theme'
import { dingsymbole } from './dingsymbole'

const pfade = {
  heute: 'M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9ZM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4',
  ausbildung: 'M12 5 2.5 9.5 12 14l9.5-4.5L12 5ZM6.5 11.6v4.6c1.4 1.5 3.4 2.3 5.5 2.3s4.1-.8 5.5-2.3v-4.6M21.5 9.5v5',
  projekte: 'M3 7.5a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-10Z',
  notizen: 'M6.5 3.5h7l4.5 4.5v10.5a2 2 0 0 1-2 2H6.5a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2ZM13.5 3.5V8H18M8 12.5h6.5M8 16h4.5',
  tresor: 'M12 3 4 7.2v9.6L12 21l8-4.2V7.2L12 3ZM4 7.2l8 4.3 8-4.3M12 11.5V21',
  bild: 'M5 4.5h14a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2ZM3.5 16.5l4.5-4.5 4 4 3-3 5.5 5M15.5 9.2h.01',
  pdf: 'M6.5 3.5h7l4.5 4.5v10.5a2 2 0 0 1-2 2H6.5a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2ZM13.5 3.5V8H18M8 16.5v-4h1.2a1.2 1.2 0 0 1 0 2.4H8M12.5 16.5v-4h1a2 2 0 0 1 0 4h-1Z',
  datei: 'M6.5 3.5h7l4.5 4.5v10.5a2 2 0 0 1-2 2H6.5a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2ZM13.5 3.5V8H18',
  rechts: 'm9.5 6 6 6-6 6',
  links: 'm14.5 6-6 6 6 6',
  suche: 'M10.5 4.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12ZM15 15l4.5 4.5',
  regler: 'M4 7.5h9M17 7.5h3M15 5.5v4M4 16.5h3M11 16.5h9M9 14.5v4',
  dump: 'M5.5 4.5h13a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H12l-4.5 4v-4h-2a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2ZM8 9h8M8 12h5',
  graph: 'M6 8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM18 11a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM9.5 20.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM8.4 6.6l7.2 1.4M6.8 8.4l1.7 6.2M16.3 10.3l-4.7 5',
  spiel: 'M8 5.5v13l10.5-6.5L8 5.5Z',
  pause: 'M8.5 5.5v13M15.5 5.5v13',
  voll: 'M4.5 9V4.5H9M15 4.5h4.5V9M19.5 15v4.5H15M9 19.5H4.5V15',
  hoch: 'M12 19V5M6 11l6-6 6 6',
  spalte: 'M5.5 4.5h13a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2ZM9.5 4.5v15',
  plus: 'M12 5.5v13M5.5 12h13',
  kreuz: 'm7 7 10 10M17 7 7 17',
  haken: 'm6 12.5 4 4 8-9',
  papierkorb: 'M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 11.5a1.5 1.5 0 0 0 1.5 1.5h6.4a1.5 1.5 0 0 0 1.5-1.5L17.5 7M10.2 10.5v6M13.8 10.5v6',
  sonne: 'M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9ZM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4',
  mond: 'M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7Z',
  wolkig: 'M8.2 9.2a3.6 3.6 0 0 1 6.6-1.6M10 2.5v1.4M4.4 5l1 1M3 10.4h1.4M15.8 5l-.9.9M8.5 19.5h8.2a3.6 3.6 0 0 0 .4-7.2 5 5 0 0 0-9.6 1 3.2 3.2 0 0 0 1 6.2Z',
  wolke: 'M7.5 18.5h9.4a4.1 4.1 0 0 0 .5-8.2 5.8 5.8 0 0 0-11.1 1.2 3.6 3.6 0 0 0 1.2 7Z',
  nebel: 'M7.5 13.5h9.4a3.6 3.6 0 0 0 .5-7.1 5.3 5.3 0 0 0-10.2 1A3.1 3.1 0 0 0 7.5 13.5ZM5 17h14M7.5 20.5h9',
  regen: 'M7.5 14.5h9.4a3.6 3.6 0 0 0 .5-7.1 5.3 5.3 0 0 0-10.2 1 3.1 3.1 0 0 0 .3 6.1ZM9 17.5l-1 3M13 17.5l-1 3M17 17.5l-1 3',
  schnee: 'M7.5 14.5h9.4a3.6 3.6 0 0 0 .5-7.1 5.3 5.3 0 0 0-10.2 1 3.1 3.1 0 0 0 .3 6.1ZM8 18h.01M12 18h.01M16 18h.01M10 21h.01M14 21h.01',
  gewitter: 'M7.5 14.5h9.4a3.6 3.6 0 0 0 .5-7.1 5.3 5.3 0 0 0-10.2 1 3.1 3.1 0 0 0 .3 6.1ZM12.8 12l-2.6 4.5h3.6L11.2 21',
  pfeil: 'M5 12h14M13 6l6 6-6 6',
  plugin: 'M9.5 4.5a2 2 0 0 1 4 0V6h3.5a1 1 0 0 1 1 1v3.5h1.5a2 2 0 0 1 0 4H18V18a1 1 0 0 1-1 1h-4v-1.5a2 2 0 0 0-4 0V19H6a1 1 0 0 1-1-1v-4h1.5a2 2 0 0 0 0-4H5V7a1 1 0 0 1 1-1h3.5V4.5Z',
  alle: 'M12 3.5 3.5 8l8.5 4.5L20.5 8 12 3.5ZM3.5 12l8.5 4.5 8.5-4.5M3.5 16l8.5 4.5 8.5-4.5',
  karten: 'M8.5 3.5h10a1.5 1.5 0 0 1 1.5 1.5v11.5a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 7 16.5V5a1.5 1.5 0 0 1 1.5-1.5ZM4 7v12a1.5 1.5 0 0 0 1.5 1.5h10.5M10.5 8.5h6M10.5 12h4',
  balken: 'M5 19.5v-7M10 19.5v-13M15 19.5v-9M20 19.5v-4',
  kopie: 'M9 8.5h9a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H9A1.5 1.5 0 0 1 7.5 19v-9A1.5 1.5 0 0 1 9 8.5ZM4.5 15V5A1.5 1.5 0 0 1 6 3.5h9.5',
  kalender: 'M5.5 5.5h13A1.5 1.5 0 0 1 20 7v11.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5V7a1.5 1.5 0 0 1 1.5-1.5ZM4 10h16M8 3.5v4M16 3.5v4',
  uhr: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM12 7.5V12l3 2',
  tabelle: 'M5 5h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1ZM4 9.7h16M4 14.3h16M10 5v14',
  tafel: 'M4.5 5h4v14h-4V5ZM10 5h4v9h-4V5ZM15.5 5h4v11.5h-4V5Z',
  marke: 'M4.5 4.5h7l8 8-7 7-8-8v-7ZM8.2 8.2h.01',
  kette: 'm9.5 14.5 5-5M11 7l1.8-1.8a4 4 0 0 1 5.9 5.9L17 12.8M13 17l-1.8 1.8a4 4 0 0 1-5.9-5.9L7 11.2',
  verlauf: 'M4.5 12a7.5 7.5 0 1 0 2.3-5.4L4.5 8.8M4.5 4.5v4.3h4.3M12 8v4l2.8 1.8',
  wuerfel: 'M5.5 4.5h13a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1ZM8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01',
  stift: 'm5 19 1-4L16.5 4.5l3 3L9 18l-4 1ZM14.5 6.5l3 3',
  serie: 'm8.5 12 2.8 2.8 5.7-6M19.5 11a7.7 7.7 0 1 1-4.4-6.2',
  erweiterungen: 'M4 5.5h6v6H4v-6ZM14 5.5h6v6h-6v-6ZM4 14.5h6v5H4v-5ZM17 13.5v7M13.5 17h7'
} as const

export type Symbolname = keyof typeof pfade
/** Plugins nennen ihr Symbol mit Namen. Ein unbekannter soll nichts kaputt machen. */
export const alsSymbol = (name: string): Symbolname => (Object.hasOwn(pfade, name) ? (name as Symbolname) : 'plugin')

/** Symbol im Menü. Je nach Design ein anderes, zwei Buchstaben oder keins */
export function Menuesymbol({ name, text }: { name: Symbolname; text: string }) {
  const { menu, symbols } = useLayout()
  // Oben passen im schmalen Fenster nicht alle Namen nebeneinander, dann springt das feine Symbol ein.
  if (symbols === 'none') return menu === 'top' ? <Symbol name={name} klasse="symbol ersatz" /> : null
  if (symbols === 'letters') {
    return (
      <b className="buchstaben" aria-hidden="true">
        {text.slice(0, 2)}
      </b>
    )
  }
  const ding = symbols === 'objects' && dingsymbole[name]
  if (!ding) return <Symbol name={name} />
  return (
    <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ding} />
    </svg>
  )
}

export function Symbol({ name, groesse = 18, klasse = 'symbol' }: { name: Symbolname; groesse?: number; klasse?: string }) {
  return (
    <svg
      width={groesse}
      height={groesse}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={name === 'haken' ? 2.4 : 1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={name === 'haken' ? undefined : klasse}
    >
      <path d={pfade[name]} />
    </svg>
  )
}
