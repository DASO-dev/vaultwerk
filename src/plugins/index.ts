/**
 * Meldet alle mitgelieferten Plugins an. Jeder Ordner hier mit einer Datei plugin.ts ist eins.
 * Wer Plugins braucht, lädt diese Datei zuerst: Hauptprozess, jedes Fenster und die Tests.
 */
import.meta.glob('./*/plugin.ts', { eager: true })
