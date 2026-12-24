// Liest Termine aus dem Mac-Kalender und gibt sie als JSON aus. Schreibt nie etwas.
// Aufruf: kalender status | verbinden | lies <von> <bis>   (Zeiten als Sekunden seit 1970)
import EventKit
import Foundation

let speicher = EKEventStore()

func status() -> String {
  let stand = EKEventStore.authorizationStatus(for: .event)
  if stand == .notDetermined { return "offen" }
  // Vor macOS 14 gab es nur ganz oder gar nicht.
  if #available(macOS 14, *) { return stand == .fullAccess ? "erlaubt" : "verweigert" }
  return stand == .authorized ? "erlaubt" : "verweigert"
}

func gibAus(_ inhalt: [String: Any]) -> Never {
  let daten = try! JSONSerialization.data(withJSONObject: inhalt, options: [.sortedKeys])
  FileHandle.standardOutput.write(daten)
  exit(0)
}

let argumente = CommandLine.arguments.dropFirst()
switch argumente.first {
case "status":
  gibAus(["status": status()])

case "verbinden":
  let fertig: (Bool, Error?) -> Void = { _, fehler in
    var antwort = ["status": status()]
    if let fehler { antwort["fehler"] = fehler.localizedDescription }
    gibAus(antwort)
  }
  if #available(macOS 14, *) { speicher.requestFullAccessToEvents(completion: fertig) } else { speicher.requestAccess(to: .event, completion: fertig) }
  RunLoop.main.run()

case "lies":
  let zeiten = argumente.dropFirst().compactMap(Double.init)
  guard status() == "erlaubt", zeiten.count == 2 else { gibAus(["status": status(), "kalender": [], "termine": []]) }
  let suche = speicher.predicateForEvents(
    withStart: Date(timeIntervalSince1970: zeiten[0]), end: Date(timeIntervalSince1970: zeiten[1]), calendars: nil)
  gibAus([
    "status": "erlaubt",
    "kalender": speicher.calendars(for: .event).map {
      ["id": $0.calendarIdentifier, "name": $0.title, "konto": $0.source?.title ?? ""]
    },
    "termine": speicher.events(matching: suche).filter { $0.status != .canceled }.map {
      [
        "titel": $0.title ?? "", "von": $0.startDate.timeIntervalSince1970, "bis": $0.endDate.timeIntervalSince1970,
        "ganztags": $0.isAllDay, "kalender": $0.calendar.calendarIdentifier,
      ] as [String: Any]
    },
  ])

default:
  FileHandle.standardError.write(Data("Unbekannter Aufruf\n".utf8))
  exit(2)
}
