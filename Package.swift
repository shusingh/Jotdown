// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "Jotdown",
    platforms: [.macOS(.v13)],
    targets: [
        .executableTarget(
            name: "Jotdown",
            path: "Sources",
            resources: [
                .copy("Resources/note.html"),
                .copy("Resources/editor.js")
            ]
        )
    ]
)
