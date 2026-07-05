import Foundation

struct Note: Codable, Identifiable {
    var id: String
    var text: String
    var color: String
    var x: Double
    var y: Double
    var width: Double
    var height: Double
    var collapsed: Bool
    var pinned: Bool

    // pinned was added later; default it so pre-existing note files decode.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        text = try c.decode(String.self, forKey: .text)
        color = try c.decode(String.self, forKey: .color)
        x = try c.decode(Double.self, forKey: .x)
        y = try c.decode(Double.self, forKey: .y)
        width = try c.decode(Double.self, forKey: .width)
        height = try c.decode(Double.self, forKey: .height)
        collapsed = try c.decode(Bool.self, forKey: .collapsed)
        pinned = try c.decodeIfPresent(Bool.self, forKey: .pinned) ?? false
    }

    init(id: String, text: String, color: String, x: Double, y: Double,
         width: Double, height: Double, collapsed: Bool, pinned: Bool = false) {
        self.id = id; self.text = text; self.color = color
        self.x = x; self.y = y; self.width = width; self.height = height
        self.collapsed = collapsed; self.pinned = pinned
    }

    static func fresh() -> Note {
        Note(
            id: UUID().uuidString,
            text: "",
            color: "yellow",
            x: 120 + Double.random(in: 0...240),
            y: 120 + Double.random(in: 0...160),
            width: 320,
            height: 280,
            collapsed: false
        )
    }

    /// Export file name derived from the first line: heading markup stripped,
    /// path-hostile characters replaced, capped at 60 chars, never empty.
    var exportFileName: String {
        let first = text.split(separator: "\n", maxSplits: 1).first.map(String.init) ?? ""
        var name = first
            .replacingOccurrences(of: "^#+\\s*", with: "", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        name = name.components(separatedBy: CharacterSet(charactersIn: "/\\:")).joined(separator: "-")
        if name.count > 60 { name = String(name.prefix(60)) }
        return name.isEmpty ? "Note" : name
    }
}

/// Persists each note as one JSON file in Application Support, and keeps a
/// plain markdown mirror alongside so the text is never trapped in the app.
final class NoteStore {
    static let shared = NoteStore()

    private let dir: URL
    private let mirrorDir: URL
    private var saveTimers: [String: Timer] = [:]

    private init() {
        let appSupport = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        let base = appSupport.appendingPathComponent("Jotdown", isDirectory: true)

        // One-time migration: the app was previously named MarkStickies.
        let legacy = appSupport.appendingPathComponent("MarkStickies", isDirectory: true)
        if !FileManager.default.fileExists(atPath: base.path),
           FileManager.default.fileExists(atPath: legacy.path) {
            try? FileManager.default.moveItem(at: legacy, to: base)
        }

        dir = base.appendingPathComponent("notes", isDirectory: true)
        mirrorDir = base.appendingPathComponent("markdown", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try? FileManager.default.createDirectory(at: mirrorDir, withIntermediateDirectories: true)
    }

    func loadAll() -> [Note] {
        guard let files = try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil) else {
            return []
        }
        return files.filter { $0.pathExtension == "json" }.compactMap { url in
            guard let data = try? Data(contentsOf: url) else { return nil }
            return try? JSONDecoder().decode(Note.self, from: data)
        }
    }

    /// Debounced save so keystroke-level updates don't hammer the disk.
    func save(_ note: Note) {
        saveTimers[note.id]?.invalidate()
        saveTimers[note.id] = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: false) { [weak self] _ in
            self?.write(note)
        }
    }

    func saveNow(_ note: Note) {
        saveTimers[note.id]?.invalidate()
        saveTimers[note.id] = nil
        write(note)
    }

    func delete(_ note: Note) {
        saveTimers[note.id]?.invalidate()
        saveTimers[note.id] = nil
        try? FileManager.default.removeItem(at: jsonURL(note.id))
        try? FileManager.default.removeItem(at: mdURL(note.id))
    }

    private func write(_ note: Note) {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        if let data = try? encoder.encode(note) {
            try? data.write(to: jsonURL(note.id), options: .atomic)
        }
        try? note.text.data(using: .utf8)?.write(to: mdURL(note.id), options: .atomic)
    }

    private func jsonURL(_ id: String) -> URL { dir.appendingPathComponent(id + ".json") }
    private func mdURL(_ id: String) -> URL { mirrorDir.appendingPathComponent(id + ".md") }
}
