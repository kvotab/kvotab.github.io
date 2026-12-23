// Pages in Safari's engine, for test-webkit.py. Each is a WKWebView in a window
// that is on no screen, and they share a storage that is gone with the program,
// as the tabs of a browser share theirs. The program does what it is told on
// stdin, a line each, and answers every line on stdout:
//
//   <id> NEW                        a page more, and its number
//   <id> FIRST <page> <base64>      a script to run before the page's own, from the next time it is loaded
//   <id> LOAD <page> <url>          answered when it is there
//   <id> EVAL <page> <base64>       the body of an async function: the text that it gives back
//   <id> PRESS <page> <x> <y>       the mouse's left button, down and up there
//   <id> TYPE <page> <base64>       the text, a key at a time
//   <id> KEY <page> <name> [shift]  one of the keys in KEYS
//   <id> SIZE <page> <width>x<height>
//   <id> MEDIA <page> print|screen
//   <id> BLOCK <page> <regular expression, or - for none>    addresses that are not to be reached
//   <id> SHOT <page> <file.png>
//   <id> PRINT <page> <file.pdf>    to that file, with no panel and no printer
//   QUIT
//
// The answer is "<id> <text>", or "<id> !<what was wrong>". It says by itself
//
//   BOX <page> <kind>               a box of the browser's own was asked for (and answered with yes)
//   CHOOSER <page> selectSingle|selectMultiple    or the one for files (and none was chosen)
//
// and puts the files a page saves in FOLDER/saved, each whole when it is seen.
//
// Presses and keys are events of the window, as from a real mouse and keyboard,
// so that the engine does with them what it always does, and the page takes
// them for real. They reach the page a moment after the answer.
//
//   swiftc -O webkit-page.swift -o <somewhere>/webkit-page
//   webkit-page FOLDER
import Cocoa
import WebKit

setvbuf(stdout, nil, _IOLBF, 0)

guard CommandLine.arguments.count == 2 else {
  print("usage: webkit-page FOLDER")
  exit(64)
}
let folder = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
let saved = folder.appendingPathComponent("saved", isDirectory: true)
try! FileManager.default.createDirectory(at: saved, withIntermediateDirectories: true)

func say(_ id: String, _ text: String = "ok") {
  print("\(id) \(text.replacingOccurrences(of: "\n", with: " "))")
}

// A page has its focus, and shows it, only in the window the keyboard is at.
// This one says that it is that window, and takes the keyboard from nobody.
final class Front: NSWindow {
  override var isKeyWindow: Bool { true }
}

// A key's code, and the text that goes with it.
let KEYS: [String: (UInt16, String)] = [
  "Enter": (36, "\r"), "Tab": (48, "\t"), "Space": (49, " "), "Backspace": (51, "\u{7f}"), "Escape": (53, "\u{1b}"),
  "ArrowLeft": (123, "\u{F702}"), "ArrowRight": (124, "\u{F703}"), "ArrowDown": (125, "\u{F701}"), "ArrowUp": (126, "\u{F700}"),
  "Home": (115, "\u{F729}"), "End": (119, "\u{F72B}"),
]

final class Tab: NSObject, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
  let number: Int
  let web: WKWebView
  let window: Front
  var loading: String?          // the LOAD that is under way
  var asked = Set<String>()     // the questions that are not answered yet
  var coming: [ObjectIdentifier: (URL, URL)] = [:]   // files being saved: where they are, and where they are to be
  var blocked: WKContentRuleList?
  var job = ""

  init(_ number: Int, _ store: WKWebsiteDataStore) {
    let config = WKWebViewConfiguration()
    config.websiteDataStore = store
    config.applicationNameForUserAgent = "Version/26.0 Safari/605.1.15"
    // As with Safari's setting that Tab goes to everything, and not only to fields.
    config.preferences.tabFocusesLinks = true
    // A page that is on no screen is not to be slowed down for it.
    for key in ["pageVisibilityBasedProcessSuppressionEnabled", "hiddenPageDOMTimerThrottlingEnabled", "hiddenPageDOMTimerThrottlingAutoIncreases"]
    where config.preferences.responds(to: NSSelectorFromString("_set\(key.prefix(1).uppercased())\(key.dropFirst()):")) {
      config.preferences.setValue(false, forKey: key)
    }
    let frame = NSRect(x: 0, y: 0, width: 1400, height: 900)
    self.number = number
    web = WKWebView(frame: frame, configuration: config)
    window = Front(contentRect: frame.offsetBy(dx: -20000, dy: -20000), styleMask: [.borderless], backing: .buffered, defer: false)
    super.init()
    web.navigationDelegate = self
    web.uiDelegate = self
    if web.responds(to: NSSelectorFromString("_setWindowOcclusionDetectionEnabled:")) { web.setValue(false, forKey: "windowOcclusionDetectionEnabled") }
    window.appearance = NSAppearance(named: .aqua)
    window.contentView = web
    window.orderFrontRegardless()
    window.makeFirstResponder(web)
  }

  func key(_ code: UInt16, _ text: String, _ flags: NSEvent.ModifierFlags = []) {
    for kind in [NSEvent.EventType.keyDown, .keyUp] {
      window.sendEvent(NSEvent.keyEvent(with: kind, location: .zero, modifierFlags: flags, timestamp: ProcessInfo.processInfo.systemUptime,
                                        windowNumber: window.windowNumber, context: nil, characters: text, charactersIgnoringModifiers: text, isARepeat: false, keyCode: code)!)
    }
  }

  func told(_ id: String, _ what: String, _ rest: String) {
    switch what {
    case "PRESS":
      let p = rest.split(separator: " ").compactMap { Double($0) }
      let at = NSPoint(x: p[0], y: window.frame.height - p[1])
      for kind in [NSEvent.EventType.mouseMoved, .leftMouseDown, .leftMouseUp] {
        window.sendEvent(NSEvent.mouseEvent(with: kind, location: at, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
                                            context: nil, eventNumber: 0, clickCount: kind == .mouseMoved ? 0 : 1, pressure: kind == .leftMouseDown ? 1 : 0)!)
      }
      say(id)
    case "TYPE":
      guard let data = Data(base64Encoded: rest), let text = String(data: data, encoding: .utf8) else { return say(id, "!not a text") }
      for c in text { key(c == " " ? 49 : 0, String(c)) }
      say(id)
    case "KEY":
      let p = rest.split(separator: " ").map(String.init)
      guard let name = p.first, let (code, text) = KEYS[name] else { return say(id, "!no such key: \(rest)") }
      let shift = p.count > 1
      var flags: NSEvent.ModifierFlags = code > 100 ? [.function, .numericPad] : []
      if shift { flags.insert(.shift) }
      key(code, shift && name == "Tab" ? "\u{19}" : text, flags)
      say(id)
    case "FIRST":
      let scripts = web.configuration.userContentController
      scripts.removeAllUserScripts()
      if let data = Data(base64Encoded: rest), let js = String(data: data, encoding: .utf8) {
        scripts.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
      }
      say(id)
    case "LOAD":
      loading = id
      web.load(URLRequest(url: URL(string: rest)!, cachePolicy: .reloadIgnoringLocalCacheData))
    case "EVAL":
      guard let data = Data(base64Encoded: rest), let js = String(data: data, encoding: .utf8) else { return say(id, "!not a script") }
      asked.insert(id)
      web.callAsyncJavaScript(js, arguments: [:], in: nil, in: .page) { result in
        guard self.asked.remove(id) != nil else { return }
        switch result {
        case .success(let v): say(id, v as? String ?? "null")
        case .failure(let e): say(id, "!" + ((e as NSError).userInfo["WKJavaScriptExceptionMessage"] as? String ?? String(describing: e)))
        }
      }
    case "SIZE":
      let p = rest.split(separator: "x").compactMap { Double($0) }
      window.setFrame(NSRect(x: -20000, y: -20000, width: p[0], height: p[1]), display: true)
      say(id)
    case "MEDIA":
      web.mediaType = rest == "screen" ? nil : rest
      say(id)
    case "BLOCK":
      if let list = blocked { web.configuration.userContentController.remove(list) }
      blocked = nil
      if rest == "-" { return say(id) }
      let rule = String(data: try! JSONSerialization.data(withJSONObject: [["trigger": ["url-filter": rest], "action": ["type": "block"]]]), encoding: .utf8)
      WKContentRuleListStore(url: folder).compileContentRuleList(forIdentifier: "blocked", encodedContentRuleList: rule) { list, error in
        guard let list = list else { return say(id, "!\(String(describing: error))") }
        self.blocked = list
        self.web.configuration.userContentController.add(list)
        say(id)
      }
    case "SHOT":
      web.takeSnapshot(with: WKSnapshotConfiguration()) { image, error in
        guard let tiff = image?.tiffRepresentation, let png = NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:]),
              (try? png.write(to: URL(fileURLWithPath: rest))) != nil else { return say(id, "!\(String(describing: error))") }
        say(id)
      }
    case "PRINT":
      let info = NSPrintInfo()
      info.jobDisposition = .save
      info.dictionary()[NSPrintInfo.AttributeKey.jobSavingURL] = URL(fileURLWithPath: rest)
      info.paperSize = NSSize(width: 595, height: 842)
      job = id
      let paper = web.printOperation(with: info)
      paper.showsPrintPanel = false
      paper.showsProgressPanel = false
      paper.view?.frame = NSRect(origin: .zero, size: info.paperSize)
      paper.runModal(for: window, delegate: self, didRun: #selector(printed(_:success:info:)), contextInfo: nil)
    default: say(id, "!no such thing: \(what)")
    }
  }

  @objc func printed(_ paper: NSPrintOperation, success: Bool, info: UnsafeMutableRawPointer?) { say(job, success ? "ok" : "!not printed") }

  // ── Pages that come and go ──

  // A question put to a page just as it is left may never be answered.
  func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
    for id in asked { say(id, "!the page was left") }
    asked.removeAll()
  }

  func here(_ what: String) {
    if let id = loading { say(id, what) }
    loading = nil
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { here("ok") }
  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { here("!\(error.localizedDescription)") }
  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { here("!\(error.localizedDescription)") }

  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    here("!the page's process ended")
    for id in asked { say(id, "!the page's process ended") }
    asked.removeAll()
  }

  // ── Files saved, each under a hidden name until it is whole ──

  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    decisionHandler(action.shouldPerformDownload ? .download : .allow)
  }

  func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }

  func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
    let part = saved.appendingPathComponent(".\(UUID().uuidString)")
    coming[ObjectIdentifier(download)] = (part, saved.appendingPathComponent(suggestedFilename))
    completionHandler(part)
  }

  func downloadDidFinish(_ download: WKDownload) {
    if let (part, whole) = coming.removeValue(forKey: ObjectIdentifier(download)) { try? FileManager.default.moveItem(at: part, to: whole) }
  }

  // ── Boxes of the browser's own ──

  func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
    say("BOX", "\(number) alert")
    completionHandler()
  }

  func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
    say("BOX", "\(number) confirm")
    completionHandler(true)
  }

  func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
    say("BOX", "\(number) prompt")
    completionHandler(defaultText)
  }

  func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
    say("CHOOSER", "\(number) \(parameters.allowsMultipleSelection ? "selectMultiple" : "selectSingle")")
    completionHandler(nil)
  }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let activity = ProcessInfo.processInfo.beginActivity(options: [.userInitiated, .latencyCritical], reason: "a test")
let store = WKWebsiteDataStore.nonPersistent()
var tabs: [Tab] = []

@MainActor func told(_ line: String) {
  let part = line.split(separator: " ", maxSplits: 3).map(String.init)
  if part.count == 2, part[1] == "NEW" {
    tabs.append(Tab(tabs.count, store))
    return say(part[0], String(tabs.count - 1))
  }
  guard part.count >= 3, let n = Int(part[2]), tabs.indices.contains(n) else { return say(part.first ?? "?", "!not understood") }
  tabs[n].told(part[0], part[1], part.count > 3 ? part[3] : "")
}

// What stdin says, off the main thread; the pages are asked on it.
Thread.detachNewThread {
  while let line = readLine(), line != "QUIT" { DispatchQueue.main.async { told(line) } }
  exit(0)   // told to, or the test has gone
}
DispatchQueue.main.asyncAfter(deadline: .now() + 1800) { exit(2) }
app.run()
