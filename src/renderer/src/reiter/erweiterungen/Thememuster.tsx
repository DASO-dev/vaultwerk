import type { Farben, Theme } from '../../../../shared/themes'

const schriften = { system: undefined, rounded: "'Mac Rund', system-ui", serif: "'Mac Serifen', Georgia, serif", mono: 'ui-monospace, monospace' }

/** Kleines Bild der App mit Menü, Seite und Karten, wie das Design sie anordnet */
export function Thememuster({ theme }: { theme: Theme }) {
  return (
    <span className="thememuster" aria-hidden="true">
      {(['light', 'dark'] as const).map((e) => (
        <Bild key={e} farben={theme[e]} theme={theme} />
      ))}
    </span>
  )
}

function Bild({ farben: f, theme: { layout, radius } }: { farben: Farben; theme: Theme }) {
  const { menu, page, cards } = layout
  const ecke = radius / 4
  const karte = {
    borderRadius: cards === 'plain' ? 0 : ecke,
    background: cards === 'glass' || cards === 'flat' ? f.card : 'transparent',
    ...(cards === 'lines' ? { boxShadow: `inset 0 0 0 1px ${f.text}55` } : {}),
    ...(cards === 'plain' ? { borderTop: `1px solid ${f.text}88` } : {})
  }
  const strich = (farbe: string, breite: string) => <i style={{ background: farbe, width: breite }} />
  const punkte = [0, 1, 2, 3].map((n) => <b key={n} style={{ background: n ? `${f.text}66` : f.accent, borderRadius: Math.min(3, ecke) }} />)
  return (
    <span
      className="muster"
      data-menue={menu}
      style={{ color: f.text, fontFamily: schriften[layout.font], background: `radial-gradient(circle at 90% 0, ${f.glow1}, transparent 70%), radial-gradient(circle at 0 100%, ${f.glow2}, transparent 70%), ${f.background}` }}
    >
      <span className="muster-menue" style={menu === 'dock' ? { background: f.card, borderRadius: ecke + 2 } : { background: `${f.text}12` }}>
        {punkte}
      </span>
      <span className="muster-seite" data-seite={page}>
        <span style={karte}>
          <em>Aa</em>
          {strich(f.accent, '46%')}
        </span>
        {[0, 1, 2].map((n) => (
          <span key={n} style={karte}>
            {strich(f.text, '70%')}
            {strich(`${f.text}66`, '48%')}
          </span>
        ))}
      </span>
    </span>
  )
}
