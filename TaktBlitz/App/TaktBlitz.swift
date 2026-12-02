import Foundation
import SwiftUI

@main
struct TaktBlitzApp: App {
    @StateObject private var store = TimeStore()

    var body: some Scene {
        WindowGroup {
            MainView(store: store)
                .preferredColorScheme(.dark)
        }
    }
}

struct WorkArea: Identifiable, Codable {
    var id = UUID()
    var name: String
    var colour: Int
    var archived = false
}

struct Stamp: Identifiable, Codable {
    var id = UUID()
    var area: UUID
    var start: Date
    var end: Date?

    func duration(in interval: DateInterval, now: Date) -> TimeInterval {
        max(0, min(end ?? now, interval.end).timeIntervalSince(max(start, interval.start)))
    }
}

struct TimeData: Codable {
    var alias = ""
    var areas: [WorkArea] = []
    var stamps: [Stamp] = []
}

final class TimeStore: ObservableObject {
    @Published private(set) var data = TimeData()
    @Published var error: String?
    private let file: URL
    private var readable = true

    init() {
        file = URL.applicationSupportDirectory.appending(path: "TaktBlitz", directoryHint: .isDirectory)
            .appending(path: "zeiten.json")
        do {
            data = try JSONDecoder().decode(TimeData.self, from: Data(contentsOf: file))
        } catch let failure as CocoaError where failure.code == .fileReadNoSuchFile {
            // The first successful save creates the file.
        } catch {
            readable = false
            self.error = "Die gespeicherten Daten konnten nicht geladen werden. Öffne die App erneut."
        }
    }

    var active: Stamp? { data.stamps.last(where: { $0.end == nil }) }
    var availableAreas: [WorkArea] { data.areas.filter { !$0.archived } }

    @discardableResult
    func save(_ change: (inout TimeData) -> Void) -> Bool {
        guard readable else {
            error = "Die gespeicherten Daten sind momentan nicht verfügbar."
            return false
        }
        var next = data
        change(&next)
        do {
            let folder = file.deletingLastPathComponent()
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            var localFolder = folder
            var values = URLResourceValues()
            values.isExcludedFromBackup = true
            try localFolder.setResourceValues(values)
            try JSONEncoder().encode(next).write(to: file, options: .atomic)
            data = next
            return true
        } catch {
            self.error = "Speichern fehlgeschlagen. Versuch es erneut."
            return false
        }
    }

    func start(_ area: WorkArea) {
        guard active == nil, availableAreas.contains(where: { $0.id == area.id }) else { return }
        save { $0.stamps.append(Stamp(area: area.id, start: .now)) }
    }

    func stop() {
        guard let index = data.stamps.lastIndex(where: { $0.end == nil }) else { return }
        let now = Date.now
        guard now >= data.stamps[index].start else {
            error = "Die Gerätezeit liegt vor dem Einstempelzeitpunkt. Prüfe Datum und Uhrzeit."
            return
        }
        save { $0.stamps[index].end = now }
    }
}

enum Period: String, CaseIterable, Identifiable {
    case day = "Tag", week = "Woche", month = "Monat", year = "Jahr"
    var id: Self { self }

    var component: Calendar.Component {
        switch self {
        case .day: return .day
        case .week: return .weekOfYear
        case .month: return .month
        case .year: return .year
        }
    }

    func interval(at date: Date) -> DateInterval {
        calendar.dateInterval(of: component, for: date) ?? DateInterval(start: date, duration: 0)
    }

    func label(_ range: DateInterval) -> String {
        let last = range.end.addingTimeInterval(-1)
        switch self {
        case .day: return range.start.formatted(.dateTime.weekday(.wide).day().month(.wide).year().locale(swiss))
        case .week:
            let format = Date.FormatStyle().day().month(.abbreviated).locale(swiss)
            return "\(range.start.formatted(format)) – \(last.formatted(format)) \(calendar.component(.year, from: last))"
        case .month: return range.start.formatted(.dateTime.month(.wide).year().locale(swiss))
        case .year: return String(calendar.component(.year, from: range.start))
        }
    }
}

private let swiss = Locale(identifier: "de_CH")
private var calendar: Calendar {
    var value = Calendar(identifier: .gregorian)
    value.locale = swiss
    value.timeZone = .autoupdatingCurrent
    value.firstWeekday = 2
    value.minimumDaysInFirstWeek = 4
    return value
}
private let lime = Color(red: 0.83, green: 0.99, blue: 0.32)
private let violet = Color(red: 0.73, green: 0.64, blue: 1)
private let night = Color(red: 0.08, green: 0.065, blue: 0.15)
private let panel = Color(red: 0.15, green: 0.125, blue: 0.25)
private let palette: [Color] = [lime, violet, .cyan, .orange, .pink, .mint]

private func duration(_ seconds: TimeInterval, clock: Bool = false) -> String {
    let time = Int(max(0, seconds))
    if clock {
        return String(format: "%02d:%02d:%02d", time / 3600, time / 60 % 60, time % 60)
    }
    return "\(time / 3600) h \(String(format: "%02d", time / 60 % 60)) min"
}

struct MainView: View {
    @ObservedObject var store: TimeStore
    @State private var alias = ""
    @State private var selection: UUID?
    @State private var tab = Tab.clock
    @State private var period = Period.day
    @State private var offset = 0
    @State private var editor: WorkArea?

    enum Tab: String, CaseIterable {
        case clock = "Stempeln", report = "Übersicht", areas = "Bereiche"

        var icon: String {
            switch self {
            case .clock: return "stopwatch"
            case .report: return "chart.bar.xaxis"
            case .areas: return "square.grid.2x2"
            }
        }
    }

    var body: some View {
        VStack(spacing: 0) {
            if store.data.alias.isEmpty {
                welcome
            } else {
                ScrollView {
                    VStack(alignment: .leading, spacing: 24) {
                        switch tab {
                        case .clock: clockView
                        case .report: reportView
                        case .areas: areaView
                        }
                    }
                    .frame(maxWidth: 560)
                    .padding(20)
                    .frame(maxWidth: .infinity)
                }
                tabBar
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(night.ignoresSafeArea())
        .tint(lime)
        .sheet(item: $editor) { area in
            AreaEditor(store: store, initial: area) { saved in
                if tab == .clock { selection = saved.id }
            }
            .preferredColorScheme(.dark)
        }
        .alert("TaktBlitz", isPresented: Binding(
            get: { store.error != nil },
            set: { if !$0 { store.error = nil } }
        )) {
            Button("OK") { store.error = nil }
        } message: {
            Text(store.error ?? "")
        }
    }

    var welcome: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                Image(systemName: "stopwatch.fill")
                    .font(.system(size: 64, weight: .bold))
                    .foregroundStyle(lime)
                    .accessibilityHidden(true)
                Text("TaktBlitz").font(.system(size: 52, weight: .black, design: .rounded))
                Text("Deine Arbeitszeit, auf Knopfdruck.").font(.title3).foregroundStyle(violet)
                VStack(alignment: .leading, spacing: 10) {
                    Text("Wie möchtest du hier heissen?").font(.headline)
                    TextField("Pseudonym", text: $alias)
                        .textContentType(.nickname)
                        .autocorrectionDisabled()
                        .submitLabel(.go)
                        .onSubmit(saveAlias)
                        .padding(16)
                        .background(panel, in: RoundedRectangle(cornerRadius: 16))
                }
                action("Los geht’s", icon: "bolt.fill", enabled: !alias.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty) {
                    saveAlias()
                }
                Text("Deine Zeiten werden auf diesem iPhone gespeichert.")
                    .font(.footnote).foregroundStyle(.secondary)
            }
            .frame(maxWidth: 460)
            .padding(24)
            .padding(.top, 40)
            .frame(maxWidth: .infinity)
        }
        .scrollDismissesKeyboard(.interactively)
    }

    func saveAlias() {
        let name = alias.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty else { return }
        store.save { $0.alias = name }
    }

    var tabBar: some View {
        HStack(spacing: 6) {
            ForEach(Tab.allCases, id: \.self) { item in
                Button {
                    tab = item
                } label: {
                    Label(item.rawValue, systemImage: item.icon)
                        .labelStyle(VerticalLabel())
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(tab == item ? lime : .secondary)
                        .frame(maxWidth: .infinity, minHeight: 58)
                        .background(tab == item ? lime.opacity(0.10) : .clear, in: RoundedRectangle(cornerRadius: 16))
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(tab == item ? .isSelected : [])
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
        .background(panel.ignoresSafeArea(edges: .bottom))
    }

    var clockView: some View {
        VStack(alignment: .leading, spacing: 20) {
            header("Hoi, \(store.data.alias)!", subtitle: "TaktBlitz")
            TimelineView(.periodic(from: .now, by: 1)) { context in
                let current = store.active
                VStack(spacing: 12) {
                    Image(systemName: current == nil ? "stopwatch" : "bolt.fill")
                        .font(.system(size: 28, weight: .bold))
                        .accessibilityHidden(true)
                    Text(current == nil ? "Bereit zum Einstempeln" : "Eingestempelt")
                        .font(.callout.weight(.semibold))
                    Text(duration(current.map { context.date.timeIntervalSince($0.start) } ?? 0, clock: true))
                        .font(.system(size: 60, weight: .black, design: .rounded))
                        .monospacedDigit()
                        .minimumScaleFactor(0.4)
                        .lineLimit(1)
                    if let current, let area = store.data.areas.first(where: { $0.id == current.area }) {
                        Text(area.name).font(.headline)
                        Text("Seit \(current.start.formatted(.dateTime.hour().minute().locale(swiss)))")
                            .font(.footnote)
                    }
                }
                .foregroundStyle(current == nil ? violet : lime)
                .frame(maxWidth: .infinity)
                .padding(24)
                .background(
                    LinearGradient(colors: [panel, night], startPoint: .topLeading, endPoint: .bottomTrailing),
                    in: RoundedRectangle(cornerRadius: 26)
                )
                .overlay(RoundedRectangle(cornerRadius: 26).strokeBorder(violet.opacity(0.25)))
            }
            if store.active != nil {
                action("Ausstempeln", icon: "stop.fill", colour: violet) {
                    store.stop()
                    if store.active == nil { selection = nil }
                }
            } else {
                Text("Arbeitsbereich wählen").font(.headline)
                ForEach(store.availableAreas) { area in
                    Button {
                        selection = area.id
                    } label: {
                        HStack {
                            areaLabel(area)
                            Spacer()
                            Image(systemName: selection == area.id ? "checkmark.circle.fill" : "circle")
                                .foregroundStyle(selection == area.id ? lime : .secondary)
                                .accessibilityHidden(true)
                        }
                        .padding(14)
                        .frame(minHeight: 48)
                        .background(panel, in: RoundedRectangle(cornerRadius: 14))
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(selection == area.id ? .isSelected : [])
                }
                Button("Bereich hinzufügen", systemImage: "plus.circle") { addArea() }
                    .frame(minHeight: 44)
                let chosen = store.availableAreas.first { $0.id == selection }
                action("Einstempeln", icon: "bolt.fill", enabled: chosen != nil) {
                    if let chosen { store.start(chosen) }
                }
            }
            TimelineView(.periodic(from: .now, by: 15)) { context in
                let today = Period.day.interval(at: context.date)
                let total = store.data.stamps.reduce(0.0) { $0 + $1.duration(in: today, now: context.date) }
                Button {
                    period = .day
                    offset = 0
                    tab = .report
                } label: {
                    HStack {
                        Text("Heute erfasst")
                        Spacer()
                        Text(duration(total)).bold().monospacedDigit()
                        Image(systemName: "chevron.right").accessibilityHidden(true)
                    }
                    .font(.subheadline)
                    .padding(16)
                    .background(panel, in: RoundedRectangle(cornerRadius: 14))
                }
                .buttonStyle(.plain)
            }
        }
    }

    var reportView: some View {
        VStack(alignment: .leading, spacing: 18) {
            header("Übersicht", subtitle: "Arbeitszeit")
            HStack(spacing: 4) {
                ForEach(Period.allCases) { item in
                    Button {
                        if period != item {
                            period = item
                            offset = 0
                        }
                    } label: {
                        Text(item.rawValue).font(.subheadline.weight(.semibold))
                            .foregroundStyle(period == item ? night : .white)
                            .frame(maxWidth: .infinity, minHeight: 44)
                            .background(period == item ? lime : .clear, in: RoundedRectangle(cornerRadius: 11))
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(period == item ? .isSelected : [])
                }
            }
            .padding(4)
            .background(panel, in: RoundedRectangle(cornerRadius: 15))

            TimelineView(.periodic(from: .now, by: 1)) { context in
                let now = context.date
                let current = period.interval(at: now)
                let anchor = calendar.date(byAdding: period.component, value: offset, to: current.start) ?? now
                let range = period.interval(at: anchor)
                let entries = store.data.stamps.reversed().filter {
                    $0.start < range.end && $0.start <= now && (($0.end ?? now) > range.start || $0.start >= range.start)
                }
                let totals = entries.reduce(into: [UUID: TimeInterval]()) { totals, entry in
                    totals[entry.area, default: 0] += entry.duration(in: range, now: now)
                }
                let total = totals.values.reduce(0, +)
                VStack(alignment: .leading, spacing: 16) {
                    HStack {
                        arrow("chevron.left", label: "Vorheriger Zeitraum") { offset -= 1 }
                        Text(period.label(range))
                            .font(.subheadline.weight(.semibold))
                            .multilineTextAlignment(.center)
                            .frame(maxWidth: .infinity)
                        arrow("chevron.right", label: "Nächster Zeitraum") { offset += 1 }
                            .disabled(offset == 0)
                    }
                    if offset != 0 {
                        Button("Zum aktuellen Zeitraum") { offset = 0 }
                            .font(.subheadline).frame(minHeight: 44)
                    }
                    VStack(alignment: .leading, spacing: 6) {
                        Text("Gesamtzeit").font(.subheadline).foregroundStyle(violet)
                        Text(duration(total))
                            .font(.system(size: 42, weight: .black, design: .rounded))
                            .monospacedDigit().foregroundStyle(lime)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(20)
                    .background(panel, in: RoundedRectangle(cornerRadius: 22))
                    if entries.isEmpty {
                        Text("Für diesen Zeitraum gibt es noch keine Stempelzeiten.").foregroundStyle(.secondary)
                    } else {
                        Text("Nach Bereich").font(.headline)
                        ForEach(store.data.areas.filter { totals[$0.id] != nil }) { area in
                            let seconds = totals[area.id, default: 0]
                            VStack(spacing: 7) {
                                HStack {
                                    areaLabel(area)
                                    Spacer()
                                    Text(duration(seconds)).monospacedDigit()
                                }
                                if total > 0 {
                                    ProgressView(value: seconds, total: total)
                                        .tint(palette[area.colour])
                                        .accessibilityHidden(true)
                                }
                            }
                            .padding(12)
                            .background(panel, in: RoundedRectangle(cornerRadius: 12))
                        }
                        Text("Stempelzeiten").font(.headline)
                        LazyVStack(spacing: 0) {
                            ForEach(entries) { entry in
                                HStack {
                                    VStack(alignment: .leading, spacing: 4) {
                                        Text(store.data.areas.first { $0.id == entry.area }?.name ?? "Arbeitsbereich")
                                            .font(.subheadline.weight(.semibold))
                                        Text(stampLabel(entry))
                                            .font(.caption).foregroundStyle(.secondary)
                                    }
                                    Spacer()
                                    Text(duration(entry.duration(in: range, now: now)))
                                        .font(.subheadline.monospacedDigit())
                                }
                                .padding(.vertical, 10)
                                Divider()
                            }
                        }
                    }
                }
            }
        }
    }

    func stampLabel(_ entry: Stamp) -> String {
        let date = Date.FormatStyle().day().month().hour().minute().locale(swiss)
        let start = entry.start.formatted(date)
        guard let end = entry.end else { return "\(start) · läuft" }
        let endText = calendar.isDate(entry.start, inSameDayAs: end)
            ? end.formatted(.dateTime.hour().minute().locale(swiss)) : end.formatted(date)
        return "\(start) – \(endText)"
    }

    var areaView: some View {
        VStack(alignment: .leading, spacing: 16) {
            header("Bereiche", subtitle: "Einstellungen")
            action("Bereich hinzufügen", icon: "plus") { addArea() }
            if store.data.areas.isEmpty {
                Text("Lege deinen ersten Arbeitsbereich an.").foregroundStyle(.secondary)
            }
            ForEach(store.data.areas) { area in
                Button {
                    editor = area
                } label: {
                    HStack {
                        VStack(alignment: .leading, spacing: 4) {
                            areaLabel(area)
                            if area.archived {
                                Text("Archiviert").font(.caption).foregroundStyle(.secondary)
                            }
                        }
                        Spacer()
                        Image(systemName: "pencil")
                            .foregroundStyle(violet).accessibilityHidden(true)
                    }
                    .padding(16)
                    .background(panel, in: RoundedRectangle(cornerRadius: 14))
                }
                .buttonStyle(.plain)
            }
        }
    }

    func addArea() {
        editor = WorkArea(name: "", colour: store.data.areas.count % palette.count)
    }

    func areaLabel(_ area: WorkArea) -> some View {
        Label {
            Text(area.name).multilineTextAlignment(.leading)
        } icon: {
            Circle().fill(palette[area.colour]).frame(width: 10, height: 10)
        }
    }

    func header(_ title: String, subtitle: String) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(subtitle).font(.subheadline.weight(.heavy)).foregroundStyle(lime)
            Text(title).font(.system(.largeTitle, design: .rounded, weight: .black))
                .accessibilityAddTraits(.isHeader)
        }
    }

    func arrow(_ icon: String, label: String, perform: @escaping () -> Void) -> some View {
        Button(action: perform) {
            Image(systemName: icon)
                .frame(width: 44, height: 44)
                .background(panel, in: RoundedRectangle(cornerRadius: 12))
        }
        .accessibilityLabel(label)
    }

    func action(_ title: String, icon: String, colour: Color = lime, enabled: Bool = true, perform: @escaping () -> Void) -> some View {
        Button(action: perform) {
            Label(title, systemImage: icon)
                .font(.headline.weight(.heavy))
                .frame(maxWidth: .infinity, minHeight: 54)
                .foregroundStyle(enabled ? night : Color.secondary)
                .background(enabled ? colour : panel, in: RoundedRectangle(cornerRadius: 16))
        }
        .buttonStyle(.plain)
        .disabled(!enabled)
    }
}

struct VerticalLabel: LabelStyle {
    func makeBody(configuration: Configuration) -> some View {
        VStack(spacing: 5) {
            configuration.icon.font(.system(size: 20, weight: .semibold))
            configuration.title
        }
    }
}

struct AreaEditor: View {
    @ObservedObject var store: TimeStore
    @Environment(\.dismiss) private var dismiss
    @State private var area: WorkArea
    @State private var saveFailed = false
    private let onSave: (WorkArea) -> Void

    init(store: TimeStore, initial: WorkArea, onSave: @escaping (WorkArea) -> Void) {
        self.store = store
        _area = State(initialValue: initial)
        self.onSave = onSave
    }

    var body: some View {
        let name = area.name.trimmingCharacters(in: .whitespacesAndNewlines)
        let exists = store.data.areas.contains { $0.id == area.id }
        let duplicate = store.data.areas.contains { $0.id != area.id && $0.name.compare(name, options: .caseInsensitive, locale: swiss) == .orderedSame }
        NavigationStack {
            Form {
                Section("Name") {
                    TextField("z. B. Projektarbeit", text: $area.name)
                    if duplicate {
                        Text("Diesen Namen gibt es bereits.").foregroundStyle(.orange)
                    }
                }
                Section("Farbe") {
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 44))]) {
                        ForEach(palette.indices, id: \.self) { index in
                            Button { area.colour = index } label: {
                                Circle().fill(palette[index])
                                    .frame(width: 32, height: 32)
                                    .overlay {
                                        if area.colour == index {
                                            Image(systemName: "checkmark").bold().foregroundStyle(night)
                                        }
                                    }
                                    .frame(width: 44, height: 44)
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel(["Limette", "Violett", "Türkis", "Orange", "Pink", "Mint"][index])
                            .accessibilityAddTraits(area.colour == index ? .isSelected : [])
                        }
                    }
                }
                if exists, store.active?.area != area.id {
                    Section {
                        Toggle("Archiviert", isOn: $area.archived)
                    } footer: {
                        Text("Archivierte Bereiche bleiben in der Übersicht sichtbar.")
                    }
                }
                if saveFailed {
                    Text("Der Bereich konnte nicht gespeichert werden.").foregroundStyle(.orange)
                }
            }
            .navigationTitle(exists ? "Bereich bearbeiten" : "Neuer Bereich")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Abbrechen") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Speichern") {
                        area.name = name
                        let saved = area
                        if store.save({ data in
                            if let index = data.areas.firstIndex(where: { $0.id == saved.id }) {
                                data.areas[index] = saved
                            } else {
                                data.areas.append(saved)
                            }
                        }) {
                            onSave(saved)
                            dismiss()
                        } else {
                            saveFailed = true
                            store.error = nil
                        }
                    }
                    .disabled(name.isEmpty || duplicate)
                }
            }
        }
        .tint(lime)
    }
}
