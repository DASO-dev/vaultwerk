import { useId, type ReactNode } from 'react'

interface Eigenschaften {
  titel: string
  zusatz?: ReactNode
  klasse?: string
  children: ReactNode
}

export function Karte({ titel, zusatz, klasse = '', children }: Eigenschaften) {
  const id = useId()
  return (
    <section className={`karte ${klasse}`} aria-labelledby={id}>
      <header className="karte-kopf">
        <h2 id={id}>{titel}</h2>
        {zusatz && <span className="leise">{zusatz}</span>}
      </header>
      {children}
    </section>
  )
}
