// Broken links for Vaultwerk. Creates a missing note only when you ask for it, and never changes an existing one.
const words = {
  en: { title: 'Broken links', count: (n) => (n === 1 ? '1 missing note' : `${n} missing notes`), none: 'Every link has a target', noneText: 'As soon as a link points to a note that does not exist, it shows up here.', inNotes: 'Linked in', create: 'Create note', created: (n) => `${n} is there now.`, failed: 'The note could not be created.', more: (n) => `and ${n} more` },
  de: { title: 'Tote Links', count: (n) => (n === 1 ? '1 fehlende Notiz' : `${n} fehlende Notizen`), none: 'Jeder Link hat ein Ziel', noneText: 'Sobald ein Link auf eine Notiz zeigt, die es nicht gibt, steht er hier.', inNotes: 'Verlinkt in', create: 'Notiz anlegen', created: (n) => `${n} gibt es jetzt.`, failed: 'Die Notiz ließ sich nicht anlegen.', more: (n) => `und ${n} weitere` }
}
const SHOWN = 5
const app = document.getElementById('app')
const el = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props)
  e.append(...children.filter((c) => c !== null))
  return e
}
const nameOf = (path) => path.split('/').at(-1).replace(/\.md$/i, '')
const { language } = await vaultwerk.info()
const t = words[language] ?? words.en
const same = (text) => text.normalize('NFC').toLowerCase()
let missing = []

function aliases(text) {
  const lines = (/^---\r?\n([^]*?)\r?\n---/.exec(text)?.[1] ?? '').split(/\r?\n/)
  const at = lines.findIndex((l) => /^alias(?:es)?\s*:/i.test(l))
  if (at < 0) return []
  const found = lines[at].replace(/^alias(?:es)?\s*:/i, '').replace(/^\s*\[|\]\s*$/g, '').split(',')
  for (const l of lines.slice(at + 1)) {
    const item = /^\s*-\s+(.+)$/.exec(l)
    if (!item) break
    found.push(item[1])
  }
  return found.map((x) => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean)
}

async function load() {
  const list = await vaultwerk.notes.list()
  const notes = await Promise.all(list.map(async (n) => ({ path: n.path, text: (await vaultwerk.notes.read(n.path).catch(() => null))?.text ?? '' })))
  const known = new Set(notes.flatMap((n) => {
    const parts = same(n.path.replace(/\.md$/i, '')).split('/')
    return [...parts.map((_, i) => parts.slice(i).join('/')), ...aliases(n.text).map(same)]
  }))
  const found = new Map()
  for (const { path, text } of notes) {
    const body = text.replace(/(```|~~~)[^]*?\1/g, '').replace(/`[^`\n]*`/g, '')
    for (const m of body.matchAll(/\[\[([^\]|#^\\]+)[^\]]*\]\]/g)) {
      const target = m[1].trim().replace(/\.md$/i, '').replace(/^\.?\//, '')
      // Images and other files are not in the list of notes. Placeholders in templates are no links.
      if (!target || /\.(?!md$)[a-z0-9]{2,5}$/i.test(target) || /[{}<>:?*"]/.test(target) || known.has(same(target))) continue
      const entry = found.get(same(target)) ?? { target, from: new Set() }
      entry.from.add(path)
      found.set(same(target), entry)
    }
  }
  missing = [...found.values()].map((x) => ({ target: x.target, from: [...x.from] })).sort((a, b) => b.from.length - a.from.length || a.target.localeCompare(b.target, language))
}

async function create(item) {
  // A link without a folder gets its note next to the first one that mentions it.
  const folder = item.from[0].split('/').slice(0, -1).join('/')
  const path = item.target.includes('/') ? `${item.target}.md` : `${folder ? `${folder}/` : ''}${item.target}.md`
  const ok = await vaultwerk.notes.create(path, `# ${nameOf(path)}\n\n`).then((r) => r.ok, () => false)
  await vaultwerk.notify(ok ? t.created(nameOf(path)) : t.failed)
  if (ok) await vaultwerk.notes.open(path)
}

function draw() {
  const head = el('header', {}, el('h1', { textContent: t.title }), el('p', { className: 'muted', textContent: missing.length ? t.count(missing.length) : '' }))
  if (!missing.length) return app.replaceChildren(head, el('div', { className: 'card empty' }, el('h2', { textContent: t.none }), el('p', { className: 'muted', textContent: t.noneText })))
  app.replaceChildren(head, el('ul', { className: 'card' }, ...missing.map((x) => el('li', {},
    el('div', {}, el('strong', { textContent: x.target }), el('p', { className: 'muted' }, `${t.inNotes} `, ...x.from.slice(0, SHOWN).flatMap((p, i) => [i ? ', ' : '', el('button', { className: 'link', textContent: nameOf(p), title: p, onclick: () => vaultwerk.notes.open(p) })]), x.from.length > SHOWN ? ` ${t.more(x.from.length - SHOWN)}` : '')),
    el('button', { textContent: t.create, onclick: () => create(x) })
  ))))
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
