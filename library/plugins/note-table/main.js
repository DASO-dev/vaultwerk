// Note table for Vaultwerk. Reads the properties at the top of notes, never changes one.
const words = {
  en: { title: 'Note table', all: 'All folders', folder: 'Folder', find: 'Search', note: 'Note', changed: 'Changed', none: 'No note has properties here.', count: (n) => `${n} notes`, more: 'Show all' },
  de: { title: 'Notiztabelle', all: 'Alle Ordner', folder: 'Ordner', find: 'Suchen', note: 'Notiz', changed: 'Geändert', none: 'Hier hat keine Notiz Eigenschaften.', count: (n) => `${n} Notizen`, more: 'Alle zeigen' }
}
const COLUMNS = 5
const SHOWN = 100
const app = document.getElementById('app')
const el = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props)
  e.append(...children.filter((c) => c !== null))
  return e
}
const nameOf = (path) => path.split('/').at(-1).replace(/\.md$/i, '')
const { language } = await vaultwerk.info()
const t = words[language] ?? words.en
const date = new Intl.DateTimeFormat(language, { day: '2-digit', month: '2-digit', year: 'numeric' })
let notes = []
let view = { folder: '', query: '', sort: 'changed', down: true, all: false, ...((await vaultwerk.storage.get('view')) ?? {}) }
const keep = (part) => {
  view = { ...view, ...part }
  void vaultwerk.storage.set('view', { folder: view.folder, sort: view.sort, down: view.down })
}

function properties(text) {
  const found = {}
  let last = ''
  for (const line of (/^---\r?\n([^]*?)\r?\n---/.exec(text)?.[1] ?? '').split(/\r?\n/)) {
    const pair = /^([^\s:#-][^:]*):\s*(.*)$/.exec(line)
    const item = /^\s*-\s+(.+)$/.exec(line)
    if (pair) found[(last = pair[1].trim())] = pair[2].replace(/^\[(?!\[)(.*)\]$/, '$1')
    else if (item && last) found[last] = [found[last], item[1]].filter(Boolean).join(', ')
  }
  const clean = (v) => v.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/["']/g, '').trim()
  return Object.fromEntries(Object.entries(found).map(([k, v]) => [k, clean(v)]).filter(([, v]) => v))
}

async function load() {
  const list = await vaultwerk.notes.list()
  const all = await Promise.all(list.map(async (n) => ({ ...n, values: properties((await vaultwerk.notes.read(n.path).catch(() => null))?.text ?? '') })))
  notes = all.filter((n) => Object.keys(n.values).length)
}

function table() {
  const inFolder = notes.filter((n) => !view.folder || n.path.startsWith(`${view.folder}/`))
  const count = new Map()
  for (const n of inFolder) for (const k of Object.keys(n.values)) count.set(k, (count.get(k) ?? 0) + 1)
  const columns = [...count].sort((a, b) => b[1] - a[1]).slice(0, COLUMNS).map(([k]) => k)
  const value = (n, c) => (c === 'note' ? nameOf(n.path) : c === 'changed' ? n.modified : (n.values[c.slice(2)] ?? ''))
  const wanted = view.query.toLowerCase()
  const sort = ['note', 'changed', ...columns.map((c) => `p:${c}`)].includes(view.sort) ? view.sort : 'changed'
  const rows = inFolder
    .filter((n) => !wanted || `${n.path} ${Object.values(n.values).join(' ')}`.toLowerCase().includes(wanted))
    .sort((a, b) => {
      const [x, y] = [value(a, sort), value(b, sort)]
      // Notes without a value always come last.
      if (x === '' || y === '') return Number(x === '') - Number(y === '')
      return (typeof x === 'number' ? x - y : x.localeCompare(y, language, { numeric: true })) * (view.down ? -1 : 1)
    })
  if (!rows.length) return [el('p', { className: 'muted', textContent: t.none })]
  const header = (id, label) => {
    const active = sort === id
    return el('th', { ariaSort: active ? (view.down ? 'descending' : 'ascending') : 'none' }, el('button', { className: 'link', textContent: `${label}${active ? (view.down ? ' \u2193' : ' \u2191') : ''}`, onclick: () => (keep({ sort: id, down: active ? !view.down : id === 'changed' }), draw()) }))
  }
  const shown = view.all ? rows : rows.slice(0, SHOWN)
  return [
    el('p', { className: 'muted', textContent: t.count(rows.length) }),
    el('div', { className: 'card scroll' }, el('table', {},
      el('thead', {}, el('tr', {}, header('note', t.note), ...columns.map((c) => header(`p:${c}`, c)), header('changed', t.changed))),
      el('tbody', {}, ...shown.map((n) => el('tr', {}, el('td', {}, el('button', { className: 'link name', textContent: nameOf(n.path), title: n.path, onclick: () => vaultwerk.notes.open(n.path) })), ...columns.map((c) => el('td', { textContent: n.values[c] ?? '', title: n.values[c] ?? '' })), el('td', { className: 'muted', textContent: date.format(n.modified) }))))
    )),
    rows.length > shown.length ? el('button', { textContent: t.more, onclick: () => ((view.all = true), draw()) }) : null
  ].filter(Boolean)
}

function draw() {
  const result = el('div', { className: 'result' }, ...table())
  const folders = [...new Set(notes.map((n) => n.path.split('/').slice(0, -1).join('/')).flatMap((f) => f.split('/').map((_, i, parts) => parts.slice(0, i + 1).join('/'))))].filter(Boolean).sort((a, b) => a.localeCompare(b, language, { numeric: true }))
  const choice = el('select', { ariaLabel: t.folder, onchange: () => (keep({ folder: choice.value }), draw()) }, el('option', { value: '', textContent: t.all }), ...folders.map((f) => el('option', { value: f, textContent: f, selected: f === view.folder })))
  const search = el('input', { type: 'search', placeholder: t.find, ariaLabel: t.find, value: view.query, oninput: () => ((view.query = search.value), result.replaceChildren(...table())) })
  app.replaceChildren(el('h1', { textContent: t.title }), el('div', { className: 'tools' }, choice, search), result)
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
