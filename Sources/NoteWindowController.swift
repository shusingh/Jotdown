import AppKit
import WebKit
import UniformTypeIdentifiers

/// Borderless windows refuse keyboard focus by default; notes must accept it to be editable.
final class NoteWindow: NSWindow {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { true }
}

/// A borderless, floating sticky window hosting the markdown editor in a WKWebView.
final class NoteWindowController: NSWindowController, NSWindowDelegate, WKScriptMessageHandler {
    private var note: Note
    private let onClose: (String) -> Void
    private var webView: WKWebView!
    private var expandedHeight: CGFloat

    private static let barHeight: CGFloat = 26

    init(note: Note, onClose: @escaping (String) -> Void) {
        self.note = note
        self.onClose = onClose
        self.expandedHeight = note.height

        let height = note.collapsed ? Self.barHeight : note.height
        // Convert stored top-left origin to AppKit's bottom-left coordinates.
        let screenHeight = NSScreen.main?.frame.height ?? 900
        let frame = NSRect(x: note.x, y: screenHeight - note.y - height, width: note.width, height: height)

        let window = NoteWindow(
            contentRect: frame,
            styleMask: [.borderless, .resizable],
            backing: .buffered,
            defer: false
        )
        window.isMovableByWindowBackground = false
        // Normal level by default, like Apple Stickies: notes layer with other
        // apps' windows (.floating for all notes was tried, too intrusive).
        // A pinned note is raised to .statusBar so it stays above windowed
        // apps on the desktop. (Deliberately NOT over other apps' full-screen
        // Spaces, that would need NSPanel and was rejected as a bad tradeoff.)
        window.level = note.pinned ? .statusBar : .normal
        window.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        window.isOpaque = false
        window.backgroundColor = .clear
        window.hasShadow = true
        window.minSize = NSSize(width: 220, height: Self.barHeight)

        super.init(window: window)
        window.delegate = self

        let config = WKWebViewConfiguration()
        config.userContentController.add(self, name: "bridge")
        webView = WKWebView(frame: window.contentView!.bounds, configuration: config)
        webView.autoresizingMask = [.width, .height]
        webView.setValue(false, forKey: "drawsBackground")
        window.contentView!.addSubview(webView)

        if let url = Bundle.module.url(forResource: "note", withExtension: "html") {
            webView.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
        }
    }

    required init?(coder: NSCoder) { fatalError() }

    // MARK: - JS -> Swift bridge

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any],
              let type = body["type"] as? String else { return }

        switch type {
        case "ready":
            pushNoteToJS()
        case "text":
            if let text = body["value"] as? String {
                note.text = text
                NoteStore.shared.save(note)
            }
        case "color":
            if let color = body["value"] as? String {
                note.color = color
                NoteStore.shared.save(note)
            }
        case "dragBar":
            if let dx = body["dx"] as? Double, let dy = body["dy"] as? Double, let window {
                var origin = window.frame.origin
                origin.x += dx
                origin.y -= dy // web y grows downward
                window.setFrameOrigin(origin)
            }
        case "collapse":
            toggleCollapse()
        case "pin":
            note.pinned.toggle()
            window?.level = note.pinned ? .statusBar : .normal
            if note.pinned { window?.orderFront(nil) }
            NoteStore.shared.save(note)
        case "close":
            requestClose()
        case "openURL":
            if let raw = body["value"] as? String, let url = URL(string: raw) {
                NSWorkspace.shared.open(url)
            }
        default:
            break
        }
    }

    // MARK: - Close / save / export

    /// Closing a note deletes it (like Apple Stickies), so a non-empty note
    /// prompts first: save its markdown to a file, just discard, or cancel.
    private func requestClose() {
        guard !note.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            deleteAndClose()
            return
        }
        guard let window else { return }
        let alert = NSAlert()
        alert.messageText = "Do you want to save this note before closing it?"
        alert.informativeText = "Closing a note deletes it. You can save its contents as a Markdown file first."
        alert.alertStyle = .warning
        alert.addButton(withTitle: "Save…")           // first = default (Return)
        alert.addButton(withTitle: "Cancel")           // second (Escape)
        alert.addButton(withTitle: "Delete Note")      // third
        window.makeKeyAndOrderFront(nil)
        alert.beginSheetModal(for: window) { [weak self] response in
            guard let self else { return }
            switch response {
            case .alertFirstButtonReturn:
                self.exportMarkdown { saved in
                    if saved { self.deleteAndClose() }
                    // save cancelled -> keep the note open
                }
            case .alertThirdButtonReturn:
                self.deleteAndClose()
            default:
                break // Cancel: keep the note
            }
        }
    }

    private func deleteAndClose() {
        NoteStore.shared.delete(note)
        window?.close()
    }

    /// File → Export Note as Markdown…, and the save path of the close prompt.
    /// Calls completion(true) once the file is written, false if cancelled.
    func exportMarkdown(completion: ((Bool) -> Void)? = nil) {
        guard let window else { completion?(false); return }
        let panel = NSSavePanel()
        panel.allowedContentTypes = [UTType(filenameExtension: "md") ?? .plainText]
        panel.nameFieldStringValue = note.exportFileName + ".md"
        panel.canCreateDirectories = true
        panel.isExtensionHidden = false
        panel.beginSheetModal(for: window) { [weak self] response in
            guard let self else { completion?(false); return }
            guard response == .OK, let url = panel.url else { completion?(false); return }
            do {
                try self.note.text.data(using: .utf8)?.write(to: url, options: .atomic)
                completion?(true)
            } catch {
                let alert = NSAlert(error: error)
                alert.runModal()
                completion?(false)
            }
        }
    }

    private func pushNoteToJS() {
        let payload: [String: Any] = [
            "text": note.text,
            "color": note.color,
            "collapsed": note.collapsed,
            "pinned": note.pinned
        ]
        if let data = try? JSONSerialization.data(withJSONObject: payload),
           let json = String(data: data, encoding: .utf8) {
            webView.evaluateJavaScript("window.loadNote(\(json))")
        }
    }

    private func toggleCollapse() {
        guard let window else { return }
        note.collapsed.toggle()
        var frame = window.frame
        let top = frame.maxY
        if note.collapsed {
            expandedHeight = frame.height
            frame.size.height = Self.barHeight
        } else {
            frame.size.height = expandedHeight
        }
        frame.origin.y = top - frame.height // keep the title bar pinned in place
        window.setFrame(frame, display: true, animate: true)
        persistFrame()
    }

    // MARK: - Window delegate

    func windowDidMove(_ notification: Notification) { persistFrame() }

    func windowDidResize(_ notification: Notification) {
        if !note.collapsed { expandedHeight = window?.frame.height ?? expandedHeight }
        persistFrame()
    }

    func windowWillClose(_ notification: Notification) {
        webView.configuration.userContentController.removeScriptMessageHandler(forName: "bridge")
        onClose(note.id)
    }

    private func persistFrame() {
        guard let window else { return }
        let screenHeight = NSScreen.main?.frame.height ?? 900
        note.x = window.frame.origin.x
        note.y = screenHeight - window.frame.maxY
        note.width = window.frame.width
        note.height = note.collapsed ? expandedHeight : window.frame.height
        NoteStore.shared.save(note)
    }
}
