// Tags for Vaultwerk. Reads notes, never changes one.
const words = {
  en: { title: 'Tags', count: (n) => (n === 1 ? '1 tag' : `${n} tags`), find: 'Search tags', none: 'No tags yet', noneText: 'Write a tag such as #idea anywhere in a note, or add tags to its properties.', notes: (n) => (n === 1 ? '1 note' : `${n} notes`), choose: 'Choose a tag to see its notes.', noMatch: 'No tag matches.' },
  de: { title: 'Tags', count: (n) => (n === 1 ? '1 Tag' : `${n} Tags`), find: 'Tags suchen', none: 'Noch keine Tags', noneText: 'Schreib irgendwo in einer Notiz ein Tag wie #idee oder trag Tags in die Eigenschaften ein.', notes: (n) => (n === 1 ? '1 Notiz' : `${n} Notizen`), choose: 'Wähle ein Tag, um seine Notizen zu sehen.', noMatch: 'Kein Tag passt dazu.' }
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
let tags = new Map()
let chosen = ''
let query = ''

function tagsIn(text) {
  const top = /^---\r?\n([^]*?)\r?\n---(?:\r?\n|$)/.exec(text)
  const found = new Set()
  const add = (tag) => {
    const clean = tag.trim().replace(/^["'#]+|["']+$/g, '')
    if (/^[\p{L}\p{N}_/-]+$/u.test(clean) && /[^\d]/.test(clean)) found.add(clean)
  }
  const lines = top?.[1].split(/\r?\n/) ?? []
  const at = lines.findIndex((l) => /^tags?\s*:/i.test(l))
  if (at >= 0) {
    for (const x of lines[at].replace(/^tags?\s*:/i, '').replace(/[[\]]/g, '').split(/[,\s]+/)) add(x)
    for (const l of lines.slice(at + 1)) {
      const item = /^\s*-\s+(.+)$/.exec(l)
      if (!item) break
      add(item[1])
    }
  }
  const body = text.slice(top?.[0].length ?? 0).replace(/(```|~~~)[^]*?\1/g, '').replace(/`[^`\n]*`/g, '').replace(/\]\([^)]*\)|https?:\S+|\[\[[^\]]*\]\]/g, ' ')
  for (const m of body.matchAll(/(?<=^|[\s(])#([\p{L}\p{N}_/-]+)/gu)) add(m[1])
  return found
}

async function load() {
  const list = (await vaultwerk.notes.list()).sort((a, b) => b.modified - a.modified)
  const texts = await Promise.all(list.map(async (n) => [n.path, (await vaultwerk.notes.read(n.path).catch(() => null))?.text ?? '']))
  const all = new Map()
  // #Idea and #idea are the same tag. The first spelling wins.
  for (const [path, text] of texts) {
    for (const tag of new Map([...tagsIn(text)].map((x) => [x.toLowerCase(), x])).values()) {
      const entry = all.get(tag.toLowerCase()) ?? { tag, paths: [] }
      entry.paths.push(path)
      all.set(tag.toLowerCase(), entry)
    }
  }
  tags = new Map([...all].sort((a, b) => b[1].paths.length - a[1].paths.length || a[0].localeCompare(b[0], language)))
  if (!tags.has(chosen)) chosen = ''
}

function cloud() {
  const most = Math.max(...[...tags.values()].map((x) => x.paths.length))
  const shown = [...tags].filter(([key]) => key.includes(query.toLowerCase().replace(/^#/, '')))
  if (!shown.length) return [el('p', { className: 'muted', textContent: t.noMatch })]
  return shown.map(([key, x]) => {
    const b = el('button', { ariaPressed: String(key === chosen), title: t.notes(x.paths.length), onclick: () => ((chosen = key === chosen ? '' : key), draw()) }, `#${x.tag}`, el('span', { className: 'muted', textContent: ` ${x.paths.length}` }))
    b.style.fontSize = `${Math.round(13 + 9 * Math.sqrt(x.paths.length / most))}px`
    return b
  })
}

function draw() {
  const head = el('header', {}, el('h1', { textContent: t.title }), el('p', { className: 'muted', textContent: t.count(tags.size) }))
  if (!tags.size) return app.replaceChildren(head, el('div', { className: 'card empty' }, el('h2', { textContent: t.none }), el('p', { className: 'muted', textContent: t.noneText })))
  const box = el('div', { className: 'cloud' }, ...cloud())
  const search = el('input', { type: 'search', placeholder: t.find, ariaLabel: t.find, value: query, oninput: () => ((query = search.value), box.replaceChildren(...cloud())) })
  const entry = tags.get(chosen)
  const notes = entry
    ? el('section', { className: 'card' }, el('h2', { textContent: `#${entry.tag}` }), el('ul', {}, ...entry.paths.map((p) => el('li', {}, el('button', { className: 'link', textContent: nameOf(p), title: p, onclick: () => vaultwerk.notes.open(p) })))))
    : el('p', { className: 'muted', textContent: t.choose })
  app.replaceChildren(head, el('div', { className: 'tools' }, search), box, notes)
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
