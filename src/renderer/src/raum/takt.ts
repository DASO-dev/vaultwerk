/** So lange nach der letzten Bedienung wird jedes Bild gezeichnet, damit sich alles flüssig anfühlt. */
const FLUESSIG = 2000
/** Danach bewegt sich das Bild noch eine Weile von selbst, mit weniger Bildern. */
const NACHLAUF = 15_000
/** Pause zwischen zwei Bildern im Nachlauf, zusammen gut 30 Bilder pro Sekunde */
export const PAUSE = 25

export interface Umstand {
  /** Ist das Fenster gerade im Vordergrund? */
  vorn: boolean
  /** Im Vollbild schaut jemand zu, auch ohne die Maus zu bewegen. */
  vollbild: boolean
  /** Bewegt sich die Kamera noch? */
  gleitet: boolean
}

/**
 * Entscheidet, wie oft eine 3D-Ansicht zeichnet. Ein Bild, das sich ohne Ende dreht, kostet sonst Akku, auch wenn
 * niemand hinsieht. Nach einer Weile wird die Bewegung langsamer, bleibt stehen, und es wird nichts mehr gezeichnet.
 */
export class Takt {
  /** 1: Alles bewegt sich, 0: Es steht. Dazwischen läuft die Bewegung weich aus oder an. */
  tempo = 1

  constructor(private geweckt: number) {}

  wecke(jetzt: number): void {
    this.geweckt = jetzt
  }

  schritt(jetzt: number, dt: number, { vorn, vollbild, gleitet }: Umstand): 'fluessig' | 'sparsam' | 'steht' {
    const seit = jetzt - this.geweckt
    const ruht = !vollbild && seit > (vorn ? NACHLAUF : FLUESSIG)
    this.tempo += ((ruht ? 0 : 1) - this.tempo) * (1 - Math.exp(-dt * 3))
    if (ruht && this.tempo < 0.02) this.tempo = 0
    if (seit < FLUESSIG) return 'fluessig'
    return this.tempo === 0 && !gleitet ? 'steht' : 'sparsam'
  }
}
