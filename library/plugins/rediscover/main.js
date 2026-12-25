// Rediscover for Vaultwerk. Picks old notes at random. Reads notes, never changes one.
const words = {
  en: { title: 'Rediscover', text: (shown, n) => `${shown === 1 ? 'One' : shown === 2 ? 'Two' : 'Three'} of ${n} notes you have not touched for a while`, others: 'Show others', open: 'Open note', hide: 'Do not show again', none: 'Nothing old enough', noneText: (d) => `Notes appear here once nobody has changed them for ${d} days.`, changed: (d) => `Changed ${d}` },
  de: { title: 'Wiederentdecken', text: (shown, n) => `${shown === 1 ? 'Eine' : shown === 2 ? 'Zwei' : 'Drei'} von ${n} Notizen, die du länger nicht angefasst hast`, others: 'Andere zeigen', open: 'Notiz öffnen', hide: 'Nicht mehr zeigen', none: 'Nichts ist alt genug', noneText: (d) => `Hier erscheinen Notizen, die seit ${d} Tagen niemand geändert hat.`, changed: (d) => `Geändert ${d}` }
}
const app = document.getElementById('app')
const el = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props)
  e.append(...children.filter((c) => c !== null))
  return e
}
const nameOf = (path) => path.split('/').at(-1).replace(/\.md$/i, '')
const { language } = await vaultwerk.info()
const t = words[language] ?? words.en
const date = new Intl.DateTimeFormat(language, { day: 'numeric', month: 'long', year: 'numeric' })
const days = Math.max(1, Math.round(Number(await vaultwerk.setting('days'))) || 60)
let hidden = (await vaultwerk.storage.get('hidden')) ?? []
let old = []
let picks = []

/** Characters without headings and links. Short thoughts count, empty shells do not. */
const SHORT = 12

async function pick() {
  const list = await vaultwerk.notes.list()
  old = list.filter((n) => n.modified < Date.now() - days * 86_400_000 && !hidden.includes(n.path))
  // Prefer notes that are not on the screen right now.
  const before = new Set(picks.map((p) => p.path))
  const mixed = old.map((n) => [Number(before.has(n.path)) + Math.random(), n]).sort((a, b) => a[0] - b[0]).map((x) => x[1])
  picks = []
  for (const n of mixed.slice(0, 40)) {
    if (picks.length === 3) break
    const text = ((await vaultwerk.notes.read(n.path).catch(() => null))?.text ?? '').replace(/^---\r?\n[^]*?\r?\n---\r?\n/, '')
    const plain = text.replace(/```[^]*?```/g, '').replace(/^#+\s+.*$/gm, '').replace(/!?\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^\s*(?:[-*+>]|\d+[.)])\s+(?:\[.\]\s*)?/gm, '').replace(/[*_`|]/g, '').replace(/\s+/g, ' ').trim()
    // An almost empty note is not worth a second look.
    if (plain.length >= SHORT) picks.push({ ...n, text: plain.length > 280 ? `${plain.slice(0, 280).replace(/\s+\S*$/, '')} \u2026` : plain })
  }
}

function draw() {
  const head = el('header', {}, el('h1', { textContent: t.title }), picks.length ? el('p', { className: 'muted', textContent: t.text(picks.length, old.length) }) : null)
  if (!picks.length) return app.replaceChildren(head, el('div', { className: 'card empty' }, el('h2', { textContent: t.none }), el('p', { className: 'muted', textContent: t.noneText(days) })))
  const again = async () => {
    await pick()
    draw()
  }
  const hide = async (path) => {
    hidden = [...hidden, path]
    await vaultwerk.storage.set('hidden', hidden)
    await again()
  }
  app.replaceChildren(head, ...picks.map((n) => el('section', { className: 'card' }, el('h2', { textContent: nameOf(n.path) }), el('p', { className: 'muted', textContent: t.changed(date.format(n.modified)) }), el('p', { textContent: n.text }), el('div', { className: 'tools' }, el('button', { textContent: t.open, title: n.path, onclick: () => vaultwerk.notes.open(n.path) }), el('button', { className: 'link muted', textContent: t.hide, onclick: () => hide(n.path) })))), el('div', { className: 'tools' }, el('button', { className: 'primary', textContent: t.others, onclick: again })))
}

await pick()
draw()
