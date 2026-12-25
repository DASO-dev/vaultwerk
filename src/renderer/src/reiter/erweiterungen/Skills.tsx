import { useCallback, useEffect, useMemo, useState } from 'react'
import { istProjekt } from '../../../../shared/aufbau'
import { uebersetzt } from '../../../../shared/fremdplugins'
import { baueProjekte, istAbgeschlossen } from '../../../../shared/projekte'
import type { Skill, Skillinhalt } from '../../../../shared/skills'
import { t } from '../../../../shared/sprache'
import { useTexte } from '../../zustand/texte'
import type { Vault } from '../../zustand/vault'
import { useBibliothek } from './bibliothek'
import { Bibliotheksliste } from './Bibliotheksliste'
import { Eigene, Skillschreiben } from './Eigene'
import { Skillfenster } from './Skillfenster'
import { Loeschknopf } from './Themes'

const GEMERKT = 'skills-projekt'
/** Öffnet die Skills eines Projekts, wenn die Seite das nächste Mal erscheint */
export const merkeSkillprojekt = (pfad: string): void => sessionStorage.setItem(GEMERKT, pfad)

export function Skills({ vault, melde }: { vault: Vault; melde: (hinweis: string) => void }) {
  const texte = useTexte(vault, istProjekt)
  const projekte = useMemo(
    () => (texte ? baueProjekte(texte, vault.kontext.aufloesen).filter((p) => p.hatCode && !istAbgeschlossen(p)) : []),
    [texte, vault.kontext]
  )
  const [gewaehlt, setGewaehlt] = useState(() => sessionStorage.getItem(GEMERKT) ?? '')
  const projekt = projekte.find((p) => p.pfad === gewaehlt) ?? projekte[0]
  const pfad = projekt?.pfad ?? ''
  const [skills, setSkills] = useState<Skill[] | null>(null)
  const [problem, setProblem] = useState('')
  const [zeigt, setZeigt] = useState<Skillinhalt | null>(null)
  const [neu, setNeu] = useState<Skillinhalt | null>(null)
  const bibliothek = useBibliothek()
  const kurz = (name: string): string => {
    const text = bibliothek?.skills.find((s) => s.name === name)?.kurz
    return text ? uebersetzt(text) : ''
  }
  const [eigener, setEigener] = useState(false)

  const lies = useCallback(
    (): Promise<void> =>
      window.dashboard.listeSkills(pfad).then(
        (liste) => {
          setSkills(liste)
          setProblem('')
        },
        () => setProblem(t('lauf.codeWeg'))
      ),
    [pfad]
  )
  useEffect(() => {
    if (!texte) return
    void lies()
    window.addEventListener('focus', lies)
    return () => window.removeEventListener('focus', lies)
  }, [texte, lies])

  const versuche = async (arbeit: Promise<{ art: 'gut' } | { art: 'fehler'; text: string }>, gut = ''): Promise<void> => {
    const e = await arbeit.catch(() => ({ art: 'fehler' as const, text: t('skills.fehler') }))
    if (e.art === 'fehler') melde(e.text)
    else if (gut) melde(gut)
    await lies()
  }

  /** Skills aus Plugins und vom Konto: nur zum Ansehen, und zugeklappt, weil es oft viele sind */
  const fremde = (titel: string, text: string, liste: readonly Skill[]) =>
    liste.length > 0 && (
      <details key={titel} className="karte skillfremde">
        <summary>
          <strong>{titel}</strong>
          <span className="leise">
            {t('skills.anzahl', { n: liste.length })}
            {liste.every((s) => !s.an) && `, ${t('skills.pluginAus')}`}
          </span>
        </summary>
        <p className="leise">{text}</p>
        <ul className="skillliste">
          {liste.map((s) => (
            <li key={s.name}>
              <div>
                <strong>{s.name}</strong>
                <p className="leise skillkurz">{s.beschreibung || t('skills.ohneBeschreibung')}</p>
                <div className="themekachel-knoepfe">
                  <button className="mehr" onClick={() => void window.dashboard.liesSkill(pfad, s.name, s.ort, s.quelle).then(setZeigt, (e: Error) => melde(ohneVorspann(e)))}>
                    {t('skills.ansehen')}
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </details>
    )
  const ausPlugins = [...new Set((skills ?? []).filter((s) => s.ort === 'plugin').map((s) => s.quelle))]

  const gruppe = (ort: 'projekt' | 'alle', titel: string) => {
    const liste = (skills ?? []).filter((s) => s.ort === ort)
    if (!liste.length) return null
    return (
      <section className="skillgruppe">
        <h2>{titel}</h2>
        <ul className="karte skillliste">
          {liste.map((s) => (
            <li key={s.name}>
              <div>
                <strong>{s.name}</strong>
                <p className="leise">{(s.vonHier && kurz(s.name)) || s.beschreibung || t('skills.ohneBeschreibung')}</p>
                <div className="themekachel-knoepfe">
                  <button className="mehr" onClick={() => void window.dashboard.liesSkill(ort === 'projekt' ? pfad : '', s.name, ort, '').then(setZeigt, (e: Error) => melde(ohneVorspann(e)))}>
                    {t('skills.ansehen')}
                  </button>
                  {s.vonHier && <Loeschknopf loesche={() => void versuche(window.dashboard.entferneSkill(ort === 'projekt' ? pfad : '', s.name), t('skills.entfernt'))} />}
                </div>
              </div>
              {pfad && (
                <input
                  type="checkbox"
                  role="switch"
                  className="schalter"
                  aria-label={t('skills.anIn', { skill: s.name, projekt: projekt!.name })}
                  checked={s.an}
                  onChange={(e) => {
                    const an = e.target.checked
                    setSkills((alt) => alt?.map((x) => (x.name === s.name ? { ...x, an } : x)) ?? null)
                    void versuche(window.dashboard.schalteSkill(pfad, s.name, an))
                  }}
                />
              )}
            </li>
          ))}
        </ul>
      </section>
    )
  }

  return (
    <section aria-label={t('skills.titel')}>
      <p className="leise">{t('skills.text')}</p>
      <div className="themes-kopf">
        {projekte.length > 0 ? (
          <label className="skillprojekt">
            {t('skills.fuerProjekt')}
            <select
              value={pfad}
              onChange={(e) => {
                merkeSkillprojekt(e.target.value)
                setGewaehlt(e.target.value)
              }}
            >
              {projekte.map((p) => (
                <option key={p.pfad} value={p.pfad}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          texte && <p className="leise skillprojekt">{t('skills.keinProjekt')}</p>
        )}
        <button className="nebenknopf" onClick={() => setEigener(true)}>
          {t('eigene.hinzufuegen')}
        </button>
      </div>
      {problem && <p className="abweichung">{problem}</p>}
      {!problem && gruppe('projekt', t('skills.nurHier'))}
      {!problem && gruppe('alle', t('skills.ueberall'))}
      {!problem && skills?.length === 0 && <p className="leise">{t('skills.keine')}</p>}
      {!problem && (ausPlugins.length > 0 || skills?.some((s) => s.ort === 'konto')) && (
        <section className="skillgruppe">
          <h2>{t('skills.auchDa')}</h2>
          <div className="skillfremde-liste">
            {ausPlugins.map((p) => fremde(t('skills.ausPlugin', { name: p }), t('skills.ausPluginText'), (skills ?? []).filter((s) => s.ort === 'plugin' && s.quelle === p)))}
            {fremde(t('skills.vomKonto'), t('skills.vomKontoText'), (skills ?? []).filter((s) => s.ort === 'konto'))}
          </div>
        </section>
      )}
      {bibliothek && skills && (
        <section className="skillgruppe">
          <h2>{t('bibliothek.titel')}</h2>
          {bibliothek.quelle === 'mitgeliefert' && <p className="leise">{t('bibliothek.mitgeliefert')}</p>}
          <Bibliotheksliste
            alle={bibliothek.skills.map((s) => ({ id: s.name, name: s.name, text: kurz(s.name) || s.beschreibung, gruppe: s.gruppe, da: skills.some((x) => x.name === s.name) }))}
            hole={(name) => void window.dashboard.holeSkill(name).then((e) => (e.fehler ? melde(e.fehler) : e.inhalt && setNeu(e.inhalt)), () => melde(t('skills.fehler')))}
          />
        </section>
      )}
      {eigener && (
        <Eigene
          titel={t('eigene.skillTitel')}
          selbst={{
            titel: t('eigene.skillSelbst'),
            text: t('eigene.skillSelbstText'),
            inhalt: (
              <Skillschreiben
                fertig={(inhalt) => {
                  setEigener(false)
                  setNeu(inhalt)
                }}
              />
            )
          }}
          linkText={t('eigene.skillLinkText')}
          linkBeispiel="https://github.com/anthropics/skills"
          ausLink={async (link, ort) => {
            const e = await window.dashboard.ladeSkillVonLink(link, ort)
            if (e.inhalt) {
              setEigener(false)
              setNeu(e.inhalt)
            }
            return { gefunden: !!e.inhalt, funde: e.funde, fehler: e.fehler }
          }}
          ordnerText={t('eigene.skillOrdnerText')}
          ausOrdner={() => {
            setEigener(false)
            void window.dashboard.waehleSkillordner().then((e) => (e.fehler ? melde(e.fehler) : e.inhalt && setNeu(e.inhalt)), () => melde(t('skills.fehler')))
          }}
          schliesse={() => setEigener(false)}
        />
      )}
      {zeigt && <Skillfenster inhalt={zeigt} schliesse={() => setZeigt(null)} />}
      {neu && <NeuerSkill inhalt={neu} projekt={projekt} schliesse={() => setNeu(null)} fuegeHinzu={(ziel) => versuche(window.dashboard.fuegeSkillHinzu(ziel, neu), t('skills.hinzugefuegt', { name: neu.name }))} />}
    </section>
  )
}

const ohneVorspann = (e: Error): string => e.message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '')

interface NeuEigenschaften {
  inhalt: Skillinhalt
  projekt: { pfad: string; name: string } | undefined
  schliesse: () => void
  fuegeHinzu: (ziel: string) => Promise<void>
}

/** Vor dem Hinzufügen: erst alles zeigen, dann fragen, wo er gelten soll */
export function NeuerSkill({ inhalt, projekt, schliesse, fuegeHinzu }: NeuEigenschaften) {
  return (
    <Skillfenster inhalt={inhalt} hinweis={t('skills.vorher')} schliesse={schliesse}>
      <button className={projekt ? 'nebenknopf' : 'knopf'} onClick={() => void fuegeHinzu('').then(schliesse)}>
        {t('skills.fuerAlle')}
      </button>
      {projekt && (
        <button className="knopf" onClick={() => void fuegeHinzu(projekt.pfad).then(schliesse)}>
          {t('skills.nurFuer', { name: projekt.name })}
        </button>
      )}
    </Skillfenster>
  )
}
