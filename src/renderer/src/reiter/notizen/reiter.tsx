import type { Reiteransicht } from '../verzeichnis'
import { Notizen } from './Notizen'

export default { Ansicht: ({ vault, beiLink, notizen }) => <Notizen vault={vault} beiLink={beiLink} {...notizen} />, voll: true } satisfies Reiteransicht
