import AppKit

final class AppDelegate: NSObject, NSApplicationDelegate {
    private var statusItem: NSStatusItem!
    private var controllers: [String: NoteWindowController] = [:]

    func applicationDidFinishLaunching(_ notification: Notification) {
        buildMainMenu()

        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        statusItem.button?.title = "🗒"

        let menu = NSMenu()
        menu.addItem(withTitle: "New Note", action: #selector(newNote), keyEquivalent: "n")
        menu.addItem(withTitle: "Show All Notes", action: #selector(showAll), keyEquivalent: "")
        menu.addItem(.separator())
        menu.addItem(withTitle: "Quit Jotdown", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        menu.items.forEach { $0.target = self }
        statusItem.menu = menu

        let notes = NoteStore.shared.loadAll()
        if notes.isEmpty {
            openWindow(for: seedNote())
        } else {
            notes.forEach { openWindow(for: $0) }
        }
    }

    /// Standard menu bar (app name, File, Edit, Window) shown when the app is frontmost.
    private func buildMainMenu() {
        let mainMenu = NSMenu()

        let appItem = NSMenuItem()
        mainMenu.addItem(appItem)
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "About Jotdown",
                        action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Hide Jotdown", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        appMenu.addItem(withTitle: "Quit Jotdown", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = appMenu

        let fileItem = NSMenuItem()
        mainMenu.addItem(fileItem)
        let fileMenu = NSMenu(title: "File")
        let newItem = NSMenuItem(title: "New Note", action: #selector(newNote), keyEquivalent: "n")
        newItem.target = self
        fileMenu.addItem(newItem)
        let showItem = NSMenuItem(title: "Show All Notes", action: #selector(showAll), keyEquivalent: "0")
        showItem.target = self
        fileMenu.addItem(showItem)
        fileMenu.addItem(.separator())
        let exportItem = NSMenuItem(title: "Export Note as Markdown…", action: #selector(exportActiveNote), keyEquivalent: "e")
        exportItem.target = self
        fileMenu.addItem(exportItem)
        let exportAllItem = NSMenuItem(title: "Export All Notes…", action: #selector(exportAllNotes), keyEquivalent: "E")
        exportAllItem.target = self
        fileMenu.addItem(exportAllItem)
        fileItem.submenu = fileMenu

        let editItem = NSMenuItem()
        mainMenu.addItem(editItem)
        let editMenu = NSMenu(title: "Edit")
        editMenu.addItem(withTitle: "Undo", action: Selector(("undo:")), keyEquivalent: "z")
        editMenu.addItem(withTitle: "Redo", action: Selector(("redo:")), keyEquivalent: "Z")
        editMenu.addItem(.separator())
        editMenu.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editItem.submenu = editMenu

        let windowItem = NSMenuItem()
        mainMenu.addItem(windowItem)
        let windowMenu = NSMenu(title: "Window")
        windowMenu.addItem(withTitle: "Minimize", action: #selector(NSWindow.miniaturize(_:)), keyEquivalent: "m")
        windowItem.submenu = windowMenu
        NSApp.windowsMenu = windowMenu

        NSApp.mainMenu = mainMenu
    }

    @objc func newNote() {
        let note = Note.fresh()
        NoteStore.shared.saveNow(note)
        openWindow(for: note)
    }

    @objc func showAll() {
        controllers.values.forEach { $0.window?.orderFront(nil) }
    }

    /// File → Export Note as Markdown…, exports the focused (key) note,
    /// falling back to the only open note if there is exactly one.
    @objc func exportActiveNote() {
        let target = controllers.values.first { $0.window?.isKeyWindow == true }
            ?? (controllers.count == 1 ? controllers.values.first : nil)
        guard let target else {
            let alert = NSAlert()
            alert.messageText = "No note selected"
            alert.informativeText = "Click a note first, then choose Export Note as Markdown…"
            alert.runModal()
            return
        }
        target.exportMarkdown()
    }

    /// File → Export All Notes…, writes every note as a .md file into a chosen folder.
    @objc func exportAllNotes() {
        let notes = NoteStore.shared.loadAll().filter {
            !$0.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        }
        guard !notes.isEmpty else {
            let alert = NSAlert()
            alert.messageText = "Nothing to export"
            alert.informativeText = "All notes are empty."
            alert.runModal()
            return
        }
        let panel = NSOpenPanel()
        panel.canChooseFiles = false
        panel.canChooseDirectories = true
        panel.canCreateDirectories = true
        panel.prompt = "Export"
        panel.message = "Choose a folder for the exported Markdown files"
        guard panel.runModal() == .OK, let dir = panel.url else { return }

        var used = Set<String>()
        for note in notes {
            let base = note.exportFileName
            var name = base, n = 2
            while used.contains(name) { name = "\(base) \(n)"; n += 1 }
            used.insert(name)
            let url = dir.appendingPathComponent(name + ".md")
            try? note.text.data(using: .utf8)?.write(to: url, options: .atomic)
        }
        NSWorkspace.shared.open(dir)
    }

    /// Clicking the Dock icon brings all notes forward.
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        showAll()
        return true
    }

    private func openWindow(for note: Note) {
        let controller = NoteWindowController(note: note) { [weak self] closedId in
            self?.controllers.removeValue(forKey: closedId)
        }
        controllers[note.id] = controller
        controller.showWindow(nil)
    }

    private func seedNote() -> Note {
        var note = Note.fresh()
        note.text = """
        # Welcome to Jotdown
        ---
        - [ ] Click any line to edit its markdown
        - [ ] Hover over a note for the formatting toolbar and colors
        - [ ] Use the menu bar icon to create more notes
        - [x] Notes save automatically
        """
        NoteStore.shared.saveNow(note)
        return note
    }
}
