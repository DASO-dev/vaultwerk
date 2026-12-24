import { execFile } from 'node:child_process'

/**
 * Läuft in osascript und öffnet den Druckdialog von macOS mit PDFKit.
 * Der Dialog von Electron erscheint nur, wenn schon ein Drucker eingerichtet ist.
 */
const skript = `
ObjC.import('AppKit')
ObjC.import('Quartz')
function run([pfad, name]) {
  const app = $.NSApplication.sharedApplication
  app.setActivationPolicy($.NSApplicationActivationPolicyAccessory)
  const pdf = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(pfad))
  if (pdf.isNil()) throw new Error('PDF nicht lesbar')
  const info = $.NSPrintInfo.sharedPrintInfo.copy
  const druck = pdf.printOperationForPrintInfoScalingModeAutoRotate(info, $.kPDFPrintPageScaleToFit, true)
  druck.jobTitle = name
  app.activateIgnoringOtherApps(true)
  druck.runOperation
}`

/** Öffnet den Druckdialog. Fertig, wenn der Dialog geschlossen ist, auch nach Abbrechen. */
export function druckePdf(datei: string, name: string): Promise<void> {
  return new Promise((fertig, fehler) => {
    execFile('/usr/bin/osascript', ['-l', 'JavaScript', '-e', skript, datei, name], (e) => (e ? fehler(e) : fertig()))
  })
}
