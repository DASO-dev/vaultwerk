import { Fragment, type ReactNode } from 'react'
import { t, type Text } from '../../../shared/sprache'

/** Satz mit eingebauten Teilen, zum Beispiel einem Link. Wo sie stehen, bestimmt die Sprache. */
export function Satz({ text, n, teile }: { text: Text; n?: number; teile: Record<string, ReactNode> }) {
  return t(text, n === undefined ? {} : { n })
    .split(/\{(\w+)\}/)
    .map((stueck, i) => <Fragment key={i}>{i % 2 ? teile[stueck] : stueck}</Fragment>)
}
