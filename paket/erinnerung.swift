// Meldet sich über die Erinnerungen-App. iCloud überträgt sie aufs iPhone, dort klingelt sie zur fälligen Minute.
// Aufruf: erinnerung verbinden | zeige <Titel> <Notiz>
// Schreibt nur in die eigene Liste „Vaultwerk“ und hakt dort nur alte eigene Meldungen ab.
import EventKit
import Foundation

let LISTE = "Vaultwerk"
let ANFANG = "Claude "
let speicher = EKEventStore()

func gibAus(_ status: String) -> Never {
  let daten = try! JSONSerialization.data(withJSONObject: ["status": status])
  FileHandle.standardOutput.write(daten)
  exit(0)
}

func darf() -> Bool {
  let stand = EKEventStore.authorizationStatus(for: .reminder)
  // Vor macOS 14 gab es nur ganz oder gar nicht.
  if #available(macOS 14, *) { return stand == .fullAccess }
  return stand == .authorized
}

/// Die eigene Liste, beim ersten Mal neu im selben Konto wie die Standardliste
func liste() throws -> EKCalendar? {
  if let da = speicher.calendars(for: .reminder).first(where: { $0.title == LISTE && $0.allowsContentModifications }) { return da }
  guard let konto = speicher.defaultCalendarForNewReminders()?.source else { return nil }
  let neu = EKCalendar(for: .reminder, eventStore: speicher)
  neu.title = LISTE
  neu.source = konto
  try speicher.saveCalendar(neu, commit: true)
  return neu
}

let argumente = Array(CommandLine.arguments.dropFirst())
switch argumente.first {
case "verbinden":
  let fertig: (Bool, Error?) -> Void = { _, _ in gibAus(darf() ? "erlaubt" : "verweigert") }
  if #available(macOS 14, *) { speicher.requestFullAccessToReminders(completion: fertig) } else { speicher.requestAccess(to: .reminder, completion: fertig) }
  RunLoop.main.run()

case "zeige":
  guard argumente.count == 3 else { exit(2) }
  guard darf() else { gibAus("verweigert") }
  do {
    guard let liste = try liste() else { gibAus("ohneListe") }
    // Nur auf dem Mac gespeichert käme sie nie auf dem Handy an.
    guard liste.source.sourceType != .local else { gibAus("ohneICloud") }
    let e = EKReminder(eventStore: speicher)
    e.title = argumente[1].hasPrefix(ANFANG) ? argumente[1] : ANFANG + argumente[1]
    e.notes = argumente[2]
    e.calendar = liste
    // Volle Minute mit etwas Vorlauf, damit iCloud sie vorher aufs iPhone bringt
    let faellig = Date(timeIntervalSince1970: ((Date().timeIntervalSince1970 + 40) / 60).rounded(.up) * 60)
    e.dueDateComponents = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: faellig)
    e.addAlarm(EKAlarm(absoluteDate: faellig))
    try speicher.save(e, commit: true)

    let alte = speicher.predicateForIncompleteReminders(
      withDueDateStarting: nil, ending: Date().addingTimeInterval(-600), calendars: [liste])
    speicher.fetchReminders(matching: alte) { gefunden in
      for a in gefunden ?? [] where a.title?.hasPrefix(ANFANG) == true {
        a.isCompleted = true
        try? speicher.save(a, commit: false)
      }
      try? speicher.commit()
      gibAus("erlaubt")
    }
    RunLoop.main.run()
  } catch {
    FileHandle.standardError.write(Data("\(error.localizedDescription)\n".utf8))
    exit(1)
  }

default:
  exit(2)
}
