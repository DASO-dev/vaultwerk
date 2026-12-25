// All tasks for Vaultwerk. Changes a note only when you tick a task, and then only that one line.
const words = {
  en: { title: 'All tasks', open: (n) => `${n} open`, find: 'Search tasks', all: 'All', dated: 'With date', late: 'Overdue', none: 'Nothing open', noneText: 'Tasks are lines like this in any note:', example: '- [ ] water the plants', noMatch: 'No task matches.', failed: 'The note has changed. Please try again.', done: 'Done', undo: 'Undo' },
  de: { title: 'Alle Aufgaben', open: (n) => `${n} offen`, find: 'Aufgaben suchen', all: 'Alle', dated: 'Mit Datum', late: 'Überfällig', none: 'Nichts offen', noneText: 'Aufgaben sind Zeilen wie diese in irgendeiner Notiz:', example: '- [ ] Pflanzen gießen', noMatch: 'Keine Aufgabe passt dazu.', failed: 'Die Notiz hat sich geändert. Bitte versuch es noch einmal.', done: 'Erledigt', undo: 'Rückgängig' }
}
const app = document.getElementById('app')
const el = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props)
  e.append(...children.filter((c) => c !== null))
  return e
}
const nameOf = (path) => path.split('/').at(-1).replace(/\.md$/i, '')
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const { language } = await vaultwerk.info()
const t = words[language] ?? words.en
const day = new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short' })
const TASK = /^(\s*(?:[-*+]|\d+[.)])\s+)\[ \]\s+(\S.*)$/
/** Dates as the plugins Tasks and Dataview write them, or a plain date in the text */
const DATE = /(?:\u{1F4C5}\s*|\bdue::?\s*|\b(?:by|bis)\s+)?(\d{4}-\d{2}-\d{2})/u
const plain = (text) => text.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/[*_`]/g, '').replace(/[[(]?\s*(?:\u{1F4C5}|due::?)?\s*\d{4}-\d{2}-\d{2}\s*[\])]?/u, ' ').replace(/\s+/g, ' ').trim()
let tasks = []
let query = ''
let filter = 'all'

function tasksIn(path, text, version) {
  let code = false
  return text.split('\n').flatMap((line, row) => {
    if (/^\s*(```|~~~)/.test(line)) code = !code
    const hit = !code && TASK.exec(line.replace(/\r$/, ''))
    return hit ? [{ path, line, row, version, text: plain(hit[2]) || hit[2], due: DATE.exec(hit[2])?.[1] ?? '' }] : []
  })
}

async function load() {
  const folder = ((await vaultwerk.setting('folder')) ?? '').replace(/^\/+|\/+$/g, '')
  const notes = (await vaultwerk.notes.list()).filter((n) => !folder || n.path.startsWith(`${folder}/`)).sort((a, b) => b.modified - a.modified)
  const read = await Promise.all(notes.map(async (n) => [n.path, await vaultwerk.notes.read(n.path).catch(() => null)]))
  tasks = read.flatMap(([path, note]) => (note ? tasksIn(path, note.text, note.version) : []))
}

/** Just ticked. Stays for a few seconds, so that a wrong click can be taken back. */
let ticked = []
const WAIT = 6000

/** Changes one line. If the note changed in the meantime, the line has to be the only one of its kind. */
async function change(task, from, to) {
  const note = await vaultwerk.notes.read(task.path).catch(() => null)
  const lines = note?.text.split('\n') ?? []
  const same = lines.flatMap((line, row) => (line === from ? [row] : []))
  const row = note?.version === task.version && lines[task.row] === from ? task.row : same.length === 1 ? same[0] : -1
  if (!note?.writable || row < 0) return null
  lines[row] = to
  const r = await vaultwerk.notes.write(task.path, lines.join('\n'), note.version).catch(() => ({ ok: false }))
  return r.ok ? { ...task, row, version: r.version } : null
}

async function finish(task, box) {
  box.disabled = true
  const line = task.line.replace('[ ]', '[x]')
  const now = await change(task, task.line, line)
  if (now) {
    const entry = { ...now, open: task.line, line }
    ticked = [...ticked, entry]
    setTimeout(() => {
      ticked = ticked.filter((x) => x !== entry)
      draw()
    }, WAIT)
  } else await vaultwerk.notify(t.failed)
  await load()
  draw()
}

async function undo(entry) {
  ticked = ticked.filter((x) => x !== entry)
  if (!(await change(entry, entry.line, entry.open))) await vaultwerk.notify(t.failed)
  await load()
  draw()
}

function rows() {
  const today = iso(new Date())
  const wanted = query.toLowerCase()
  const shown = tasks.filter((x) => (filter === 'all' || (x.due && (filter === 'dated' || x.due < today))) && (!wanted || `${x.text} ${nameOf(x.path)}`.toLowerCase().includes(wanted)))
  if (filter !== 'all') shown.sort((a, b) => a.due.localeCompare(b.due))
  // While searching, only the results matter.
  const recent = wanted ? [] : ticked
  if (!shown.length && !recent.length) return [el('p', { className: 'muted', textContent: t.noMatch })]
  const groups = new Map()
  for (const x of recent) groups.set(x.path, [...(groups.get(x.path) ?? []), x])
  for (const x of shown) groups.set(x.path, [...(groups.get(x.path) ?? []), x])
  return [...groups].map(([path, list]) =>
    el('section', { className: 'card' },
      el('h2', {}, el('button', { className: 'link', textContent: nameOf(path), title: path, onclick: () => vaultwerk.notes.open(path) })),
      el('ul', {}, ...list.map((x) => {
        if (x.open) return el('li', { className: 'ticked' }, el('s', { className: 'muted', textContent: x.text }), el('button', { className: 'link', textContent: t.undo, onclick: () => undo(x) }))
        const box = el('input', { type: 'checkbox', onchange: () => finish(x, box) })
        return el('li', {}, el('label', {}, box, el('span', { textContent: x.text })), x.due ? el('span', { className: x.due < today ? 'late' : 'muted', textContent: day.format(new Date(`${x.due}T12:00`)) }) : null)
      }))
    )
  )
}

function draw() {
  const head = el('header', {}, el('h1', { textContent: t.title }), el('p', { className: 'muted', textContent: t.open(tasks.length) }))
  if (!tasks.length && !ticked.length) return app.replaceChildren(head, el('div', { className: 'card empty' }, el('h2', { textContent: t.none }), el('p', { className: 'muted', textContent: t.noneText }), el('code', { textContent: t.example })))
  const list = el('div', { className: 'groups' }, ...rows())
  const search = el('input', { type: 'search', placeholder: t.find, ariaLabel: t.find, value: query, oninput: () => ((query = search.value), list.replaceChildren(...rows())) })
  const chips = ['all', 'dated', 'late'].map((f) => el('button', { textContent: t[f], ariaPressed: String(f === filter), onclick: () => ((filter = f), draw()) }))
  app.replaceChildren(head, el('div', { className: 'tools' }, search, ...chips), list)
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
