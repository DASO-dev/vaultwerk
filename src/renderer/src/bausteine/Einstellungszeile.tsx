import type { ReactNode } from 'react'

export function Zeile({ titel, text, children }: { titel: string; text: string; children: ReactNode }) {
  return (
    <div className="einstellung">
      <div>
        <strong>{titel}</strong>
        <p className="leise">{text}</p>
      </div>
      {children}
    </div>
  )
}

export function Schalter({ titel, text, an, setze }: { titel: string; text: string; an: boolean; setze: (an: boolean) => void }) {
  return (
    <label className="einstellung">
      <div>
        <strong>{titel}</strong>
        <p className="leise">{text}</p>
      </div>
      <input type="checkbox" role="switch" className="schalter" checked={an} onChange={(e) => setze(e.target.checked)} />
    </label>
  )
}
