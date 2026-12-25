import Foundation
import UniformTypeIdentifiers

let files = FileManager.default
let home = files.homeDirectoryForCurrentUser
let viewer = home.appendingPathComponent("Applications/Solvarium What-If.app", isDirectory: true)
let name = "Open in Solvarium What-If"
let system = "/System/Library/Automator/Open Finder Items.action"
let args = CommandLine.arguments
func fail(_ reason: String) -> Never {
    FileHandle.standardError.write(Data((reason + "\n").utf8))
    exit(1)
}
guard args.count == 2, args[1].hasPrefix("/") else { fail("Pass an absolute output folder (~/Library/Services for installation).") }
guard let app = Bundle(url: viewer), app.bundleIdentifier == "io.yraveragehub.solvarium.whatif",
      let executable = app.executableURL, files.isExecutableFile(atPath: executable.path),
      let types = (app.infoDictionary?["CFBundleDocumentTypes"] as? [[String: Any]])?.first,
      let ids = types["LSItemContentTypes"] as? [String], let extensions = types["CFBundleTypeExtensions"] as? [String]
else { fail("Install Solvarium What-If in your user Applications folder first.") }
guard let meta = Bundle(path: system)?.infoDictionary,
      let principal = meta["NSPrincipalClass"] as? String,
      let version = meta["CFBundleShortVersionString"] as? String,
      meta["CFBundleIdentifier"] as? String == "com.apple.Automator.OpenFinderItems"
else { fail("The system Open Finder Items action is unavailable.") }
let root = URL(fileURLWithPath: args[1], isDirectory: true)
let output = root.appendingPathComponent(name + ".workflow", isDirectory: true)
let folder = root.appendingPathComponent(".solvarium-action-" + UUID().uuidString, isDirectory: true)
let contents = folder.appendingPathComponent("Contents", isDirectory: true)
let formats = Set(ids + extensions.compactMap { UTType(filenameExtension: $0)?.identifier }).sorted()
let info: [String: Any] = [
    "CFBundleIdentifier": "io.yraveragehub.solvarium.whatif.finder-action", "CFBundleName": name,
    "CFBundleShortVersionString": "1.0", "CFBundleVersion": "1", "CFBundleDevelopmentRegion": "en",
    "NSServices": [["NSMenuItem": ["default": name], "NSMessage": "runWorkflowAsService",
                    "NSRequiredContext": ["NSApplicationIdentifier": "com.apple.finder"], "NSSendFileTypes": formats]]
]
let io: [String: Any] = ["Container": "List", "Types": ["com.apple.cocoa.path"]]
let action: [String: Any] = [
    "ActionBundlePath": system, "ActionName": "Open Finder Items", "BundleIdentifier": "com.apple.Automator.OpenFinderItems",
    "Class Name": principal, "AMActionVersion": version, "CFBundleVersion": version, "Application": ["Finder"],
    "AMAccepts": io.merging(["Optional": false]) { a, _ in a }, "AMProvides": io, "ActionParameters": ["appPath": viewer.path],
    "AMParameterProperties": ["appPath": [:] as [String: String]], "arguments": [:] as [String: String],
    "UUID": UUID().uuidString, "InputUUID": UUID().uuidString, "OutputUUID": UUID().uuidString
]
let workflow: [String: Any] = [
    "AMDocumentVersion": "2", "actions": [["action": action]], "connectors": [:] as [String: String],
    "workflowMetaData": ["serviceApplicationBundleID": "com.apple.finder", "serviceApplicationPath": "/System/Library/CoreServices/Finder.app",
                         "serviceInputTypeIdentifier": "com.apple.Automator.fileSystemObject", "serviceOutputTypeIdentifier": "com.apple.Automator.nothing",
                         "serviceProcessesInput": 0, "workflowTypeIdentifier": "com.apple.Automator.servicesMenu"]
]
if files.fileExists(atPath: output.path) { fail("Quick Action already exists. Nothing was replaced.") }
do {
    try files.createDirectory(at: contents, withIntermediateDirectories: true)
    defer { try? files.removeItem(at: folder) }
    for (file, value) in [("Info.plist",info), ("document.wflow",workflow)] {
        let data = try PropertyListSerialization.data(fromPropertyList: value, format: .xml, options: 0)
        try data.write(to: contents.appendingPathComponent(file), options: .withoutOverwriting)
    }
    try files.moveItem(at: folder, to: output)
    print("Created \(name) for \(extensions.count) extensions. No default was changed.")
} catch { fail(error.localizedDescription) }
