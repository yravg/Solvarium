import AppKit
import UniformTypeIdentifiers

final class Viewer: NSObject, NSApplicationDelegate {
    private var pending = 0
    private var receivedOpen = false

    private func alert(_ message: String) {
        let alert = NSAlert()
        alert.messageText = "Solvarium What-If"
        alert.informativeText = message
        alert.runModal()
    }

    func application(_ sender: NSApplication, open urls: [URL]) {
        receivedOpen = true
        for url in urls where url.isFileURL {
            let task = Process()
            task.executableURL = Bundle.main.bundleURL.appendingPathComponent("Contents/MacOS/solv-whatif")
            task.arguments = [url.path]
            task.standardOutput = FileHandle.nullDevice
            task.standardError = FileHandle.nullDevice
            task.terminationHandler = { child in
                let code = child.terminationStatus
                DispatchQueue.main.async {
                    self.pending -= 1
                    if code == 2 {
                        self.alert("Choose a readable Excel, XER, SLV, CSV, XML or P6XML file up to 50 MiB.")
                    } else if code != 0 {
                        self.alert("Could not start the private viewer. Check your default browser and try again.")
                    }
                    if self.pending == 0 { NSApp.terminate(nil) }
                }
            }
            do {
                try task.run()
                pending += 1
            } catch {
                alert("The viewer helper could not be started. Check the application bundle.")
            }
        }
        if pending == 0 { sender.terminate(nil) }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        if receivedOpen { return }
        let picker = NSOpenPanel()
        picker.title = "Solvarium What-If"
        picker.allowedContentTypes = ["xlsx", "xlsm", "xer", "slv", "csv", "xml", "p6xml"].compactMap { UTType(filenameExtension: $0) }
        if picker.runModal() == .OK { application(NSApp, open: picker.urls) }
        else { NSApp.terminate(nil) }
    }
}

let viewer = Viewer()
let app = NSApplication.shared
app.delegate = viewer
app.run()
