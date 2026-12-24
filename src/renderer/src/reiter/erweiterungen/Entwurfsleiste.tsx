import { t } from '../../../../shared/sprache'
import { setzeEntwurf, useEntwurf } from '../../zustand/theme'

/** Steht auf allen anderen Seiten, solange ein angefangenes Design zu sehen ist. */
export function Entwurfsleiste({ zumDesigner }: { zumDesigner: () => void }) {
  if (!useEntwurf()) return null
  return (
    <div className="hinweis neustart entwurfsleiste" role="status">
      {t('themes.entwurf')}
      <button onClick={zumDesigner}>{t('themes.weiterGestalten')}</button>
      <button onClick={() => setzeEntwurf(null)}>{t('themes.verwerfen')}</button>
    </div>
  )
}
