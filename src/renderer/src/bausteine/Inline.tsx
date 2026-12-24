import { useLayoutEffect, useRef } from 'react'
import { inlineZuDom } from '../notiz/inline'
import type { NotizKontext } from '../notiz/kontext'

/** Kurzer Markdown-Text mit Fett, Code und Links */
export function Inline({ text, kontext }: { text: string; kontext: NotizKontext }) {
  const halter = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => halter.current?.replaceChildren(inlineZuDom(text, kontext)), [text, kontext])
  return <span ref={halter} />
}
