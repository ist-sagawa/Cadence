import Foundation
import EventKit

struct CalendarInfo: Codable {
    let id: String
    let title: String
    let color: String
}

struct CalendarEvent: Codable {
    let id: String
    let title: String
    let start: String
    let end: String
    let allDay: Bool
    let calendarId: String
    let calendarTitle: String
    let color: String
}

struct CalendarsResponse: Codable {
    let calendars: [CalendarInfo]
}

struct SuccessResponse: Codable {
    let events: [CalendarEvent]
}

struct ErrorResponse: Codable {
    let error: String
}

func emitError(_ message: String, code: Int32 = 1) -> Never {
    let payload = ErrorResponse(error: message)
    let data = try! JSONEncoder().encode(payload)
    print(String(data: data, encoding: .utf8)!)
    exit(code)
}

func emitCalendars(_ calendars: [CalendarInfo]) -> Never {
    let payload = CalendarsResponse(calendars: calendars)
    let data = try! JSONEncoder().encode(payload)
    print(String(data: data, encoding: .utf8)!)
    exit(0)
}

func emitSuccess(_ events: [CalendarEvent]) -> Never {
    let payload = SuccessResponse(events: events)
    let data = try! JSONEncoder().encode(payload)
    print(String(data: data, encoding: .utf8)!)
    exit(0)
}

func hexColor(from cgColor: CGColor?) -> String {
    guard let cgColor = cgColor, let components = cgColor.components, !components.isEmpty else {
        return "#888888"
    }

    let r: CGFloat
    let g: CGFloat
    let b: CGFloat

    if components.count >= 3 {
        r = components[0]
        g = components[1]
        b = components[2]
    } else {
        r = components[0]
        g = components[0]
        b = components[0]
    }

    return String(format: "#%02X%02X%02X", Int(r * 255), Int(g * 255), Int(b * 255))
}

func requestCalendarAccess(store: EKEventStore) -> Bool {
    let semaphore = DispatchSemaphore(value: 0)
    var accessGranted = false

    if #available(macOS 14.0, *) {
        store.requestFullAccessToEvents { granted, _ in
            accessGranted = granted
            semaphore.signal()
        }
    } else {
        store.requestAccess(to: .event) { granted, _ in
            accessGranted = granted
            semaphore.signal()
        }
    }

    _ = semaphore.wait(timeout: .now() + 120)
    return accessGranted
}

let args = CommandLine.arguments
guard args.count >= 2 else {
    emitError("usage: fetch-calendar-events --list-calendars | START_DATE END_DATE")
}

let store = EKEventStore()
guard requestCalendarAccess(store: store) else {
    emitError("カレンダーへのアクセスが拒否されました。システム設定 → プライバシーとセキュリティ → カレンダー で PM（または Electron）を許可してください。", code: 2)
}

if args[1] == "--list-calendars" {
    let calendars = store.calendars(for: .event).map { calendar in
        CalendarInfo(
            id: calendar.calendarIdentifier,
            title: calendar.title,
            color: hexColor(from: calendar.cgColor)
        )
    }.sorted { $0.title.localizedStandardCompare($1.title) == .orderedAscending }

    emitCalendars(calendars)
}

guard args.count >= 3 else {
    emitError("usage: fetch-calendar-events START_DATE END_DATE (YYYY-MM-DD)")
}

let startDateStr = args[1]
let endDateStr = args[2]

let dayParser = DateFormatter()
dayParser.calendar = Calendar.current
dayParser.locale = Locale(identifier: "en_US_POSIX")
dayParser.timeZone = TimeZone.current
dayParser.dateFormat = "yyyy-MM-dd"

guard let rangeStartDay = dayParser.date(from: startDateStr),
      let rangeEndDay = dayParser.date(from: endDateStr) else {
    emitError("日付形式が不正です (YYYY-MM-DD)")
}

var calendar = Calendar.current
calendar.timeZone = TimeZone.current

guard let rangeStart = calendar.date(bySettingHour: 0, minute: 0, second: 0, of: rangeStartDay),
      let rangeEndBase = calendar.date(bySettingHour: 23, minute: 59, second: 59, of: rangeEndDay) else {
    emitError("日付範囲の計算に失敗しました")
}

let rangeEnd = rangeEndBase.addingTimeInterval(1)

let calendars = store.calendars(for: .event)
let predicate = store.predicateForEvents(withStart: rangeStart, end: rangeEnd, calendars: calendars)
let ekEvents = store.events(matching: predicate)

let dateOnlyFormatter = DateFormatter()
dateOnlyFormatter.calendar = calendar
dateOnlyFormatter.locale = Locale(identifier: "en_US_POSIX")
dateOnlyFormatter.timeZone = TimeZone.current
dateOnlyFormatter.dateFormat = "yyyy-MM-dd"

let dateTimeFormatter = DateFormatter()
dateTimeFormatter.calendar = calendar
dateTimeFormatter.locale = Locale(identifier: "en_US_POSIX")
dateTimeFormatter.timeZone = TimeZone.current
dateTimeFormatter.dateFormat = "yyyy-MM-dd'T'HH:mm:ss"

var events: [CalendarEvent] = ekEvents.map { event in
    let title = event.title?.trimmingCharacters(in: .whitespacesAndNewlines)
    let resolvedTitle = (title?.isEmpty == false) ? title! : "(予定)"
    let allDay = event.isAllDay
    let calendarId = event.calendar.calendarIdentifier
    let calendarTitle = event.calendar.title
    let color = hexColor(from: event.calendar.cgColor)

    if allDay {
        let start = dateOnlyFormatter.string(from: event.startDate)
        let end = dateOnlyFormatter.string(from: event.endDate)
        return CalendarEvent(
            id: event.eventIdentifier ?? "\(resolvedTitle)-\(start)",
            title: resolvedTitle,
            start: start,
            end: end,
            allDay: true,
            calendarId: calendarId,
            calendarTitle: calendarTitle,
            color: color
        )
    }

    return CalendarEvent(
        id: event.eventIdentifier ?? "\(resolvedTitle)-\(event.startDate.timeIntervalSince1970)",
        title: resolvedTitle,
        start: dateTimeFormatter.string(from: event.startDate),
        end: dateTimeFormatter.string(from: event.endDate),
        allDay: false,
        calendarId: calendarId,
        calendarTitle: calendarTitle,
        color: color
    )
}

events.sort { $0.start.localizedStandardCompare($1.start) == .orderedAscending }

emitSuccess(events)
