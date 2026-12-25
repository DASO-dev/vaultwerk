// Status board for Vaultwerk. Moving a card changes one property in that note and nothing else.
const words = {
  en: { title: 'Status board', none: 'No note has this property yet', noneText: (p) => `Write it at the very top of a note:`, move: (n) => `Status of ${n}`, failed: 'The note has changed. Please try again.', more: (n) => `${n} more`, empty: 'No notes here right now', remove: 'Remove column' },
  de: { title: 'Tafel', none: 'Noch keine Notiz hat diese Eigenschaft', noneText: (p) => `Schreib sie ganz oben in eine Notiz:`, move: (n) => `Status von ${n}`, failed: 'Die Notiz hat sich geändert. Bitte versuch es noch einmal.', more: (n) => `${n} weitere`, empty: 'Gerade keine Notiz', remove: 'Spalte entfernen' }
}
/** Known values come in this order, everything else after them */
const ORDER = ['idea', 'idee', 'planned', 'geplant', 'todo', 'open', 'offen', 'active', 'aktiv', 'doing', 'in progress', 'waiting', 'wartet', 'paused', 'pausiert', 'done', 'fertig', 'completed', 'abgeschlossen']
const SHOWN = 40
const app = document.getElementById('app')
const el = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props)
  e.append(...children.filter((c) => c !== null))
  return e
}
const nameOf = (path) => path.split('/').at(-1).replace(/\.md$/i, '')
const { language } = await vaultwerk.info()
const t = words[language] ?? words.en
let property = 'status'
let cards = []
/** Columns that were there before stay, even when they are empty. Kept per property. */
let columns = []
const MANY = 20
const keep = () => vaultwerk.storage.set(`columns ${property.toLowerCase()}`, columns)

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const line = () => new RegExp(`^(${escape(property)}\\s*:[ \\t]*)(.*)$`, 'im')
/** The properties at the top of a note, without the lines around them */
const head = (text) => /^---\r?\n([^]*?)\r?\n---(?:\r?\n|$)/.exec(text)
const valueIn = (text) => (line().exec(head(text)?.[1] ?? '')?.[2] ?? '').replace(/^(["'])(.*)\1$/, '$2').trim()

async function load() {
  property = ((await vaultwerk.setting('property')) ?? '').trim() || 'status'
  const folder = ((await vaultwerk.setting('folder')) ?? '').replace(/^\/+|\/+$/g, '')
  const notes = (await vaultwerk.notes.list()).filter((n) => !folder || n.path.startsWith(`${folder}/`)).sort((a, b) => b.modified - a.modified)
  const all = await Promise.all(notes.map(async (n) => ({ path: n.path, value: valueIn((await vaultwerk.notes.read(n.path).catch(() => null))?.text ?? '') })))
  // Lists and links are no status.
  cards = all.filter((c) => c.value && c.value.length <= 40 && !/^[[{]/.test(c.value))
  const before = (await vaultwerk.storage.get(`columns ${property.toLowerCase()}`)) ?? []
  columns = [...new Set([...cards.map((c) => c.value), ...before])].slice(0, MANY)
  if (columns.length !== before.length || columns.some((c) => !before.includes(c))) await keep()
}

async function move(path, value) {
  const note = await vaultwerk.notes.read(path).catch(() => null)
  const top = note && head(note.text)
  let ok = false
  if (note?.writable && top && valueIn(note.text) !== value) {
    const start = top[0].indexOf(top[1])
    const changed = top[1].replace(line(), (_, before) => `${before.trimEnd()} ${value}`)
    ok = await vaultwerk.notes.write(path, note.text.slice(0, start) + changed + note.text.slice(start + top[1].length), note.version).then((r) => r.ok, () => false)
  } else ok = !!note && valueIn(note.text) === value
  if (!ok) await vaultwerk.notify(t.failed)
  await load()
  draw()
}

function draw() {
  const title = el('h1', { textContent: t.title })
  if (!cards.length) return app.replaceChildren(title, el('div', { className: 'card empty' }, el('h2', { textContent: t.none }), el('p', { className: 'muted', textContent: t.noneText() }), el('pre', { textContent: `---\n${property}: ${language === 'de' ? 'aktiv' : 'active'}\n---` })))
  const rank = (v) => (ORDER.indexOf(v.toLowerCase()) + 1 || 99)
  const values = [...new Set([...cards.map((c) => c.value), ...columns])].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, language))
  const column = (value) => {
    const mine = cards.filter((c) => c.value === value)
    const box = el('section', { className: 'column' }, el('h2', {}, value, el('span', { className: 'muted', textContent: ` ${mine.length}` })))
    for (const c of mine.slice(0, SHOWN)) {
      const choice = el('select', { ariaLabel: t.move(nameOf(c.path)), onchange: () => move(c.path, choice.value) }, ...values.map((v) => el('option', { textContent: v, value: v, selected: v === value })))
      box.append(el('article', { className: 'card', draggable: true, ondragstart: (e) => e.dataTransfer.setData('text/plain', c.path) }, el('button', { className: 'link', textContent: nameOf(c.path), title: c.path, onclick: () => vaultwerk.notes.open(c.path) }), choice))
    }
    if (!mine.length) {
      const remove = async () => {
        columns = columns.filter((c) => c !== value)
        await keep()
        draw()
      }
      box.append(el('p', { className: 'muted', textContent: t.empty }), el('button', { className: 'link muted', textContent: t.remove, onclick: remove }))
    }
    if (mine.length > SHOWN) box.append(el('p', { className: 'muted', textContent: t.more(mine.length - SHOWN) }))
    box.ondragover = (e) => {
      e.preventDefault()
      box.classList.add('over')
    }
    box.ondragleave = () => box.classList.remove('over')
    box.ondrop = (e) => {
      e.preventDefault()
      box.classList.remove('over')
      const path = e.dataTransfer.getData('text/plain')
      if (cards.some((c) => c.path === path && c.value !== value)) move(path, value)
    }
    return box
  }
  app.replaceChildren(title, el('div', { className: 'board' }, ...values.map(column)))
}

let timer
vaultwerk.notes.onChange(() => {
  clearTimeout(timer)
  timer = setTimeout(async () => {
    await load()
    draw()
  }, 500)
})
await load()
draw()
