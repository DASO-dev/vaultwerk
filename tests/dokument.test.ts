import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Dokumente, type Dokument } from '../src/renderer/src/zustand/dokument'
import type { GeleseneNotiz, Speicherergebnis } from '../src/shared/schnittstelle'
import { vergleicheZeilen } from '../src/shared/vergleich'

/** Nachbau der Platte: Version ist der Inhalt selbst. */
class Platte {
  inhalt: string | null = 'alt'
  aufgehoben: string[] = []
  schreibvorgaenge = 0
  kaputt = false
  dauer = 0
  private gelesen = (): GeleseneNotiz | null =>
    this.inhalt === null ? null : { text: this.inhalt, version: this.inhalt, schreibbar: true }
  private warte = (): Promise<void> => new Promise((r) => setTimeout(r, this.dauer))

  liesNotiz = async (): Promise<GeleseneNotiz | null> => {
    await this.warte()
    return this.gelesen()
  }
  speichereNotiz = async (_: string, text: string, basis: string | null, immer?: boolean): Promise<Speicherergebnis> => {
    await this.warte()
    if (this.kaputt) throw new Error('voll')
    if (this.inhalt !== basis) return { art: 'konflikt', fremd: this.gelesen() }
    if (immer && this.inhalt !== null) this.aufgehoben.push(this.inhalt)
    this.schreibvorgaenge++
    this.inhalt = text
    return { art: 'gespeichert', version: text }
  }
  hebeAuf = async (_: string, text: string): Promise<void> => void this.aufgehoben.push(text)
}

let platte: Platte
let alle: Dokumente
let d: Dokument

beforeEach(async () => {
  vi.useFakeTimers()
  platte = new Platte()
  alle = new Dokumente(platte)
  d = alle.hole('a.md')
  const fertig = d.pruefe()
  await vi.runAllTimersAsync()
  await fertig
})
afterEach(() => vi.useRealTimers())

describe('Automatisch speichern', () => {
  it('wartet eine Sekunde nach dem letzten Tastendruck und speichert einmal', async () => {
    d.tippe('n')
    await vi.advanceTimersByTimeAsync(900)
    d.tippe('neu')
    await vi.advanceTimersByTimeAsync(900)
    expect(platte.inhalt).toBe('alt')
    await vi.advanceTimersByTimeAsync(200)
    expect([platte.inhalt, platte.schreibvorgaenge, d.stand.zustand]).toEqual(['neu', 1, 'sauber'])
  })

  it('verliert nichts, was während des Speicherns getippt wird', async () => {
    platte.dauer = 500
    d.tippe('eins')
    await vi.advanceTimersByTimeAsync(1200)
    d.tippe('eins zwei')
    await vi.advanceTimersByTimeAsync(400)
    expect([platte.inhalt, d.stand.zustand]).toEqual(['eins', 'geaendert'])
    await vi.runAllTimersAsync()
    expect([platte.inhalt, d.stand.zustand, d.stand.text]).toEqual(['eins zwei', 'sauber', 'eins zwei'])
  })

  it('hält das eigene Speichern nicht für eine fremde Änderung', async () => {
    platte.dauer = 100
    d.tippe('eins')
    await vi.advanceTimersByTimeAsync(1050)
    const pruefung = d.pruefe()
    d.tippe('eins zwei')
    await vi.runAllTimersAsync()
    await pruefung
    expect([platte.inhalt, d.stand.zustand]).toEqual(['eins zwei', 'sauber'])
  })

  it('speichert beim Verlassen und beim Schließen sofort', async () => {
    d.tippe('neu')
    void alle.verlasse(d)
    await vi.advanceTimersByTimeAsync(1)
    expect(platte.inhalt).toBe('neu')
    expect(alle.hole('a.md')).not.toBe(d)
    const e = alle.hole('a.md')
    void e.pruefe()
    await vi.advanceTimersByTimeAsync(1)
    e.tippe('noch neuer')
    const offen = alle.sichereAlle()
    await vi.advanceTimersByTimeAsync(1)
    expect([await offen, platte.inhalt]).toEqual([[], 'noch neuer'])
  })

  it('behält den Text bei einem Schreibfehler und versucht es wieder', async () => {
    platte.kaputt = true
    d.tippe('neu')
    await vi.runAllTimersAsync()
    expect(d.stand).toMatchObject({ zustand: 'fehler', text: 'neu' })
    const offen = alle.sichereAlle()
    await vi.runAllTimersAsync()
    expect(await offen).toEqual(['a.md'])
    platte.kaputt = false
    void d.sichere()
    await vi.runAllTimersAsync()
    expect([platte.inhalt, d.stand.zustand]).toEqual(['neu', 'sauber'])
  })
})

describe('Änderung von außen', () => {
  const fremd = async (text: string | null): Promise<void> => {
    platte.inhalt = text
    void d.pruefe()
    await vi.advanceTimersByTimeAsync(1)
  }

  it('erscheint sofort, wenn nichts getippt wurde', async () => {
    await fremd('von Obsidian')
    expect(d.stand).toMatchObject({ zustand: 'sauber', text: 'von Obsidian' })
    await fremd(null)
    expect(d.stand.zustand).toBe('weg')
    await fremd('wieder da')
    expect(d.stand).toMatchObject({ zustand: 'sauber', text: 'wieder da' })
  })

  it('führt mit Getipptem zum Konflikt, nichts wird überschrieben', async () => {
    d.tippe('meins')
    await fremd('ihres')
    await vi.runAllTimersAsync()
    expect(d.stand).toMatchObject({ zustand: 'konflikt', text: 'meins', fremd: { text: 'ihres' } })
    expect(platte.inhalt).toBe('ihres')
    void alle.verlasse(d)
    await vi.runAllTimersAsync()
    expect(alle.hole('a.md')).toBe(d)
  })

  it('eigene Fassung behalten hebt die andere auf', async () => {
    d.tippe('meins')
    await fremd('ihres')
    void d.nimmMeine()
    await vi.runAllTimersAsync()
    expect([platte.inhalt, platte.aufgehoben, d.stand.zustand]).toEqual(['meins', ['meins', 'ihres'], 'sauber'])
  })

  it('andere Fassung nehmen hebt die eigene auf', async () => {
    d.tippe('meins')
    await fremd('ihres')
    void d.nimmFremde()
    await vi.runAllTimersAsync()
    expect([platte.inhalt, platte.aufgehoben, d.stand.text, d.stand.zustand]).toEqual(['ihres', ['meins'], 'ihres', 'sauber'])
  })

  it('ändert sich die Datei während der Entscheidung nochmal, wird neu gefragt', async () => {
    d.tippe('meins')
    await fremd('ihres')
    platte.inhalt = 'noch neuer'
    void d.nimmMeine()
    await vi.runAllTimersAsync()
    expect(d.stand).toMatchObject({ zustand: 'konflikt', fremd: { text: 'noch neuer' } })
    expect(platte.inhalt).toBe('noch neuer')
  })

  it('gelöscht während des Tippens: wiederherstellen oder verwerfen', async () => {
    d.tippe('meins')
    await fremd(null)
    expect(d.stand).toMatchObject({ zustand: 'konflikt', fremd: null })
    void d.nimmMeine()
    await vi.runAllTimersAsync()
    expect(platte.inhalt).toBe('meins')
    d.tippe('mehr')
    await fremd(null)
    void d.nimmFremde()
    await vi.runAllTimersAsync()
    expect([platte.inhalt, d.stand.zustand, d.offen, platte.aufgehoben]).toEqual([null, 'weg', false, expect.arrayContaining(['mehr'])])
  })
})

describe('Abhaken', () => {
  const haengeAn = (zeichen: string) => (text: string): string => text + zeichen
  const laufe = async <T>(p: Promise<T>): Promise<T> => {
    await vi.runAllTimersAsync()
    return p
  }

  it('ändert eine Notiz, die nicht offen ist, auch mehrmals schnell hintereinander', async () => {
    const p = Promise.all(['1', '2', '3'].map((z) => alle.aendere('a.md', haengeAn(z))))
    expect([await laufe(p), platte.inhalt]).toEqual([[true, true, true], 'alt123'])
  })

  it('behält Getipptes, wenn die Notiz im Editor offen ist', async () => {
    d.abonniere(() => undefined)
    d.tippe('alt getippt')
    expect(await laufe(alle.aendere('a.md', haengeAn('!')))).toBe(true)
    expect([platte.inhalt, d.stand.text, d.stand.zustand]).toEqual(['alt getippt!', 'alt getippt!', 'sauber'])
  })

  it('überschreibt keine fremde Änderung', async () => {
    const speichere = platte.speichereNotiz
    let einmal = true
    platte.speichereNotiz = async (...a) => {
      if (einmal) platte.inhalt = 'fremd'
      einmal = false
      return speichere(...a)
    }
    expect(await laufe(alle.aendere('a.md', haengeAn('!')))).toBe(true)
    expect(platte.inhalt).toBe('fremd!')
  })

  it('meldet Fehlschläge, statt etwas zu erfinden', async () => {
    expect(await laufe(alle.aendere('a.md', () => null))).toBe(false)
    platte.kaputt = true
    expect(await laufe(alle.aendere('a.md', haengeAn('!')))).toBe(false)
    platte.inhalt = null
    expect(await laufe(alle.aendere('a.md', haengeAn('!')))).toBe(false)
    expect(platte.inhalt).toBeNull()
  })
})

it('Vergleich markiert nur abweichende Zeilen', () => {
  const [a, b] = vergleicheZeilen('1\n2\n3\n4\n5', '1\nx\n3\n5')
  expect(a.filter((z) => z.anders).map((z) => z.text)).toEqual(['2', '4'])
  expect(b.filter((z) => z.anders).map((z) => z.text)).toEqual(['x'])
})

describe('Früheren Stand zurückholen', () => {
  it('ersetzt die Notiz und hebt den jetzigen Stand auf, auch gerade Getipptes', async () => {
    d.tippe('getippt')
    const fertig = d.ersetze('früher')
    await vi.runAllTimersAsync()
    expect(await fertig).toBe(true)
    expect([platte.inhalt, platte.aufgehoben, d.stand.zustand, d.stand.text]).toEqual(['früher', ['getippt'], 'sauber', 'früher'])
  })

  it('schreibt nichts, wenn sich nichts ändert', async () => {
    expect(await d.ersetze('alt')).toBe(true)
    expect([platte.schreibvorgaenge, platte.aufgehoben]).toEqual([0, []])
  })

  it('bringt eine gelöschte Notiz zurück', async () => {
    platte.inhalt = null
    const geprueft = d.pruefe()
    await vi.runAllTimersAsync()
    await geprueft
    expect(d.stand.zustand).toBe('weg')
    for (const kaputt of [true, false]) {
      platte.kaputt = kaputt
      const fertig = d.ersetze('alt')
      await vi.runAllTimersAsync()
      expect([await fertig, platte.inhalt, d.stand.zustand]).toEqual(kaputt ? [false, null, 'weg'] : [true, 'alt', 'sauber'])
    }
    expect(d.stand.schreibbar).toBe(true)
  })

  it('lässt alles, wie es war, wenn das Speichern scheitert oder jemand schneller war', async () => {
    platte.kaputt = true
    let fertig = d.ersetze('früher')
    await vi.runAllTimersAsync()
    expect([await fertig, platte.inhalt, d.stand.zustand, d.stand.text]).toEqual([false, 'alt', 'sauber', 'alt'])
    platte.kaputt = false
    platte.inhalt = 'aus Obsidian'
    fertig = d.ersetze('früher')
    await vi.runAllTimersAsync()
    expect([await fertig, platte.inhalt, d.stand.zustand, d.stand.text]).toEqual([false, 'aus Obsidian', 'sauber', 'aus Obsidian'])
  })
})
