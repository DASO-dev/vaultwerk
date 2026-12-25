import { describe, expect, it } from 'vitest'
import { pruefeSkilldateien } from '../src/main/skills'
import { ladeVonLink } from '../src/main/vonlink'
import { baueSkill, gehtAlsSkillname, skillbeschreibung } from '../src/shared/skills'
import { liesGithubLink } from '../src/shared/vonlink'

const SHA = 'a'.repeat(40)
const SKILL = '---\nname: probe\ndescription: Macht etwas.\n---\n# Probe\n'
/** Ein kleines GitHub im Speicher. Merkt sich, was gefragt wurde. */
function github(dateien: Record<string, string>, baum: object[] = []) {
  const gefragt: string[] = []
  const hole = (url: string): Promise<Uint8Array> => {
    gefragt.push(url)
    const antwort = (x: unknown): Promise<Uint8Array> => Promise.resolve(Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)))
    if (url.includes('/commits/')) return url.includes('/fehlt/') ? Promise.reject(new Error('Antwort 404')) : url.includes('/voll/') ? Promise.reject(new Error('Antwort 403')) : antwort({ sha: SHA })
    if (url.includes('/git/trees/')) return antwort({ tree: [...Object.entries(dateien).map(([path, text]) => ({ path, type: 'blob', mode: '100644', size: text.length })), ...baum] })
    const pfad = decodeURIComponent(url.split(`/${SHA}/`)[1] ?? '')
    return pfad in dateien ? antwort(dateien[pfad]) : Promise.reject(new Error('Antwort 404'))
  }
  return { hole, gefragt }
}

describe('Link zu GitHub', () => {
  it('versteht die üblichen Schreibweisen', () => {
    const l = (x: string) => {
      const z = liesGithubLink(x)
      return z && [z.besitzer, z.ablage, z.stand, z.pfad]
    }
    expect(l('https://github.com/a/b')).toEqual(['a', 'b', '', ''])
    expect(l(' github.com/a/b.git ')).toEqual(['a', 'b', '', ''])
    expect(l('a/b')).toEqual(['a', 'b', '', ''])
    expect(l('https://www.github.com/a/b/tree/main/skills/pdf?tab=readme#x')).toEqual(['a', 'b', 'main', 'skills/pdf'])
    expect(l('https://github.com/a/b/blob/v1.0/skills/pdf/SKILL.md')).toEqual(['a', 'b', 'v1.0', 'skills/pdf'])
    expect(l('https://raw.githubusercontent.com/a/b/main/x/SKILL.md')).toEqual(['a', 'b', 'main', 'x'])
    expect(l('https://raw.githubusercontent.com/a/b/refs/heads/main/x/SKILL.md')).toEqual(['a', 'b', 'main', 'x'])
  })

  it('lehnt alles andere ab', () => {
    for (const x of ['', 'text', 'https://example.com/a/b', 'https://github.com.example.com/a/b', 'https://github.com/a', 'https://github.com/a/b/issues/1', 'https://github.com/a/..', 'https://github.com/a/b/tree/main/x%2F..%2F..', 'file:///etc/hosts', 'https://evil@example.com/github.com/a/b']) {
      expect(liesGithubLink(x)?.pfad.includes('..') ?? null, x).toBeNull()
    }
  })

  it('lädt alles aus einem Commit und fragt nur bei GitHub', async () => {
    const g = github({ 'README.md': 'x', 'skills/probe/SKILL.md': SKILL, 'skills/probe/hilfe/mehr ä.md': 'Mehr', 'skills/probe/.versteckt': 'x', 'skills/probeZwei/x.md': 'x' })
    const e = await ladeVonLink('https://github.com/a/b/tree/main/skills', 'SKILL.md', null, g.hole)
    expect(e.art === 'gefunden' && [e.name, e.dateien.map((d) => d.pfad)]).toEqual(['probe', ['SKILL.md', 'hilfe/mehr ä.md']])
    expect(g.gefragt.every((u) => /^https:\/\/(?:api\.github\.com\/repos|raw\.githubusercontent\.com)\/a\/b\//.test(u))).toBe(true)
    expect(g.gefragt.filter((u) => u.includes('raw.')).every((u) => u.includes(SHA))).toBe(true)
  })

  it('lässt bei mehreren wählen, auch den ganz oben', async () => {
    const g = github({ 'SKILL.md': SKILL, 'b/zwei/SKILL.md': SKILL, 'b/eins/SKILL.md': SKILL })
    expect(await ladeVonLink('a/sammlung', 'SKILL.md', null, g.hole)).toEqual({ art: 'auswahl', funde: [{ name: 'eins', pfad: 'b/eins' }, { name: 'sammlung', pfad: '' }, { name: 'zwei', pfad: 'b/zwei' }] })
    const eins = await ladeVonLink('a/sammlung', 'SKILL.md', 'b/eins', g.hole)
    expect(eins.art === 'gefunden' && eins.name).toBe('eins')
    const oben = await ladeVonLink('a/sammlung', 'SKILL.md', '', g.hole)
    expect(oben.art === 'gefunden' && oben.name).toBe('sammlung')
  })

  it('sagt verständlich, was nicht geht', async () => {
    const g = github({ 'x/SKILL.md': SKILL })
    const satz = (link: string, h: ReturnType<typeof github> | null = g): Promise<string> => ladeVonLink(link, 'SKILL.md', null, h && h.hole).then(() => 'ging', (e: Error) => e.message)
    expect(await satz('https://example.com')).toContain('keine Adresse von GitHub')
    expect(await satz('a/fehlt')).toContain('nicht öffentlich')
    expect(await satz('a/voll')).toContain('in einer Stunde')
    expect(await satz('a/b', null)).toContain('nicht erreichbar')
    expect(await satz('a/b/', github({ 'x.md': '' }))).toContain('SKILL.md')
    expect(await satz('a/b', github({ 'x/SKILL.md': SKILL }, [{ path: 'x/y', type: 'blob', mode: '120000', size: 5 }]))).toContain('Verknüpfung')
    expect(await satz('a/b', github({ 'x/SKILL.md': SKILL }, [{ path: 'x/y', type: 'commit', mode: '160000' }]))).toContain('Verknüpfung')
    expect(await satz('a/b', github({ 'x/SKILL.md': SKILL }, [{ path: 'x/y', type: 'blob', mode: '100644', size: 9_000_000 }]))).toContain('zu große')
  })
})

describe('Skill aus einem Link oder selbst geschrieben', () => {
  const d = (pfad: string, text: string | number[]) => ({ pfad, daten: Buffer.from(text as string) })
  it('prüft Dateien und findet einen brauchbaren Namen', () => {
    expect(pruefeSkilldateien('probe', [d('b.md', 'b'), d('SKILL.md', SKILL)])).toMatchObject({ name: 'probe', beschreibung: 'Macht etwas.', dateien: [{ pfad: 'SKILL.md' }, { pfad: 'b.md' }] })
    expect(pruefeSkilldateien('Mein.Repo', [d('SKILL.md', SKILL)]).name).toBe('probe')
    expect(() => pruefeSkilldateien('Mein.Repo', [d('SKILL.md', 'ohne Kopf')])).toThrow('Mein.Repo')
    expect(() => pruefeSkilldateien('probe', [d('SKILL.md', SKILL), d('x.bin', [1, 0, 2])])).toThrow('x.bin')
    expect(() => pruefeSkilldateien('probe', [d('x.md', '')])).toThrow()
    expect(['synced', 'anthropic-skills', '../x', 'gut'].map(gehtAlsSkillname)).toEqual([false, false, false, true])
  })

  it('baut aus drei Angaben eine gültige Datei, auch mit Sonderzeichen', () => {
    const wann = 'Wenn: ich "Rechnungen"\nschreibe # oder prüfe'
    const s = baueSkill('rechnungen-pruefen', 'Rechnungen prüfen', wann, '- Summe prüfen\n')
    expect(s.dateien[0]!.text).toBe('---\nname: rechnungen-pruefen\ndescription: "Wenn: ich \\"Rechnungen\\" schreibe # oder prüfe"\n---\n\n# Rechnungen prüfen\n\n- Summe prüfen\n')
    expect(skillbeschreibung(s.dateien[0]!.text)).toBe('Wenn: ich "Rechnungen" schreibe # oder prüfe')
  })
})
