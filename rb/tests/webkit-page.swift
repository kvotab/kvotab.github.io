// Pages in Safari's engine, for webkit.py. Each is a WKWebView in a window that
// is on no screen, and they share a storage of their own, as the tabs of a
// browser do. The program does what it is told on stdin, a line each, and
// answers every line on stdout:
//
//   <id> NEW                        a page more, and its number
//   <id> CLOSE <page>
//   <id> FIRST <page> <base64>      a script to run before the page's own, from the next time it is loaded
//   <id> LOAD <page> <url>          answered when it is there
//   <id> RELOAD <page>              and when it is there again
//   <id> EVAL <page> <base64>       the body of an async function: the text that it gives back
//   <id> SIZE <page> <width>x<height>
//   <id> MOUSE <page> move|down|up <x> <y> left|right|none <clicks> <modifiers>
//   <id> WHEEL <page> <x> <y> <across> <down>      turned there, by so many px
//   <id> KEY <page> <code> <modifiers> <base64>    a key down and up: its code on a Mac, and its text
//   <id> TYPE <page> <base64>       the text, a key at a time
//   <id> FILES <page> <base64>      a JSON list of paths, for the next box for files that the page opens
//   <id> DROP <page> <x> <y> <base64>    a JSON list of paths, files and folders, dropped there as from the Finder
//   <id> SHOT <page> <file.png>
//   <id> PRINT <page> <file.pdf>    on A4, as the browser's Print would, with no panel and no printer
//   <id> LIGHT <page> dark|light    the theme of the computer, which the page may follow
//
// (modifiers: the sum of 1 for Alt, 2 for Ctrl, 4 for Cmd and 8 for Shift)
//
// The answer is "<id> <text>", or "<id> !<what was wrong>". Presses and keys
// are events of the window, as from a real mouse and keyboard, so that the
// engine does with them what it always does; they reach the page a moment after
// the answer. The program ends when its stdin does. The engine holds on to the
// storage as long as the program runs: run once more, with "forget", it takes
// the storage away.
//
//   swiftc -O webkit-page.swift -o <somewhere>/webkit-page
//   webkit-page <a UUID, which names the storage> [forget]
import Cocoa
import WebKit

setvbuf(stdout, nil, _IOLBF, 0)

guard let kept = CommandLine.arguments.dropFirst().first.flatMap({ UUID(uuidString: $0) }) else {
  print("usage: webkit-page <UUID> [forget]")
  exit(64)
}

func say(_ id: String, _ text: String = "ok") {
  print("\(id) \(text.replacingOccurrences(of: "\n", with: " "))")
}

func text(_ base64: String) -> String? {
  Data(base64Encoded: base64).flatMap { String(data: $0, encoding: .utf8) }
}

func paths(_ base64: String) -> [String] {
  (try? JSONSerialization.jsonObject(with: Data(base64Encoded: base64) ?? Data())) as? [String] ?? []
}

func modifiers(_ sum: String) -> NSEvent.ModifierFlags {
  let n = Int(sum) ?? 0
  var flags: NSEvent.ModifierFlags = []
  if n & 1 != 0 { flags.insert(.option) }
  if n & 2 != 0 { flags.insert(.control) }
  if n & 4 != 0 { flags.insert(.command) }
  if n & 8 != 0 { flags.insert(.shift) }
  return flags
}

// A page has its focus, and shows it, only in the window the keyboard is at.
// This one says that it is that window, and takes the keyboard from nobody.
final class Front: NSWindow {
  override var isKeyWindow: Bool { true }
}

// The engine's own menu would hold the program until somebody chose from it.
final class Page: WKWebView {
  override func willOpenMenu(_ menu: NSMenu, with event: NSEvent) { menu.removeAllItems() }
}

// Files on their way over a page, as they come from the Finder.
final class Brought: NSObject, NSDraggingInfo {
  static var last = 0
  let draggingPasteboard = NSPasteboard.withUniqueName()
  let draggingLocation: NSPoint
  let draggingDestinationWindow: NSWindow?
  let draggingSequenceNumber: Int
  let draggingSourceOperationMask = NSDragOperation.copy
  let draggedImage: NSImage? = nil
  let draggingSource: Any? = nil
  let springLoadingHighlight = NSSpringLoadingHighlight.none
  var draggedImageLocation: NSPoint { draggingLocation }
  var draggingFormation = NSDraggingFormation.none
  var animatesToDestination = false
  var numberOfValidItemsForDrop: Int

  init(_ files: [String], _ at: NSPoint, _ window: NSWindow) {
    Brought.last += 1
    draggingSequenceNumber = Brought.last
    draggingLocation = at
    draggingDestinationWindow = window
    numberOfValidItemsForDrop = files.count
    super.init()
    draggingPasteboard.clearContents()
    draggingPasteboard.writeObjects(files.map { NSURL(fileURLWithPath: $0) })
    draggingPasteboard.setPropertyList(files, forType: NSPasteboard.PasteboardType("NSFilenamesPboardType"))
  }

  func slideDraggedImage(to screenPoint: NSPoint) {}
  func resetSpringLoading() {}
  func enumerateDraggingItems(options: NSDraggingItemEnumerationOptions = [], for view: NSView?, classes: [AnyClass],
                              searchOptions: [NSPasteboard.ReadingOptionKey: Any] = [:],
                              using block: @escaping (NSDraggingItem, Int, UnsafeMutablePointer<ObjCBool>) -> Void) {}
}

final class Tab: NSObject, WKNavigationDelegate, WKUIDelegate {
  let web: Page
  let window: Front
  var loading: String?          // the LOAD that is under way
  var asked = Set<String>()     // the questions that are not answered yet
  var files: [URL] = []         // for the next box for files
  var printing: String?         // the PRINT that is under way

  init(_ store: WKWebsiteDataStore) {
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
    let frame = NSRect(x: 0, y: 0, width: 1400, height: 1000)
    web = Page(frame: frame, configuration: config)
    window = Front(contentRect: frame.offsetBy(dx: -20000, dy: -20000), styleMask: [.borderless], backing: .buffered, defer: false)
    super.init()
    web.navigationDelegate = self
    web.uiDelegate = self
    if web.responds(to: NSSelectorFromString("_setWindowOcclusionDetectionEnabled:")) { web.setValue(false, forKey: "windowOcclusionDetectionEnabled") }
    window.appearance = NSAppearance(named: .aqua)
    // Not in steps, as a window comes and goes: on a locked screen the thread of
    // each such step is never done, and after 64 of them no page is loaded.
    window.animationBehavior = .none
    window.contentView = web
    window.acceptsMouseMovedEvents = true
    window.orderFrontRegardless()
    window.makeFirstResponder(web)
  }

  func close() {
    web.stopLoading()
    window.contentView = nil
    window.orderOut(nil)
  }

  /// A place in the page, counted from its top left corner, as one in the window.
  func place(_ x: String, _ y: String) -> NSPoint {
    NSPoint(x: Double(x) ?? 0, y: window.frame.height - (Double(y) ?? 0))
  }

  /// A move goes to what follows the mouse for the engine: the window sends it only where the real one is.
  func moved(_ event: NSEvent) {
    let move = #selector(NSResponder.mouseMoved(with:))
    let follower = web.trackingAreas.lazy.compactMap { $0.owner as? NSObject }.first { $0 !== self.web && $0.responds(to: move) }
    (follower ?? web).perform(move, with: event)
  }

  func key(_ code: UInt16, _ text: String, _ flags: NSEvent.ModifierFlags, _ kinds: [NSEvent.EventType] = [.keyDown, .keyUp], again: Bool = false) {
    for kind in kinds {
      window.sendEvent(NSEvent.keyEvent(with: kind, location: .zero, modifierFlags: flags, timestamp: ProcessInfo.processInfo.systemUptime,
                                        windowNumber: window.windowNumber, context: nil, characters: text, charactersIgnoringModifiers: text, isARepeat: again && kind == .keyDown, keyCode: code)!)
    }
  }

  func told(_ id: String, _ what: String, _ p: [String]) {
    // What a hand does comes through the program's queue of events, and a step of undo ends when the next one is
    // taken from it. These are handed to the window past the queue: so an empty one is put there for each.
    if ["MOUSE", "KEY", "PUT", "TYPE", "UNDO", "REDO"].contains(what) {
      app.postEvent(NSEvent.otherEvent(with: .applicationDefined, location: .zero, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime,
                                       windowNumber: 0, context: nil, subtype: 0, data1: 0, data2: 0)!, atStart: false)
    }
    switch (what, p.count) {
    case ("CLOSE", _):
      close()
      say(id)
    case ("FIRST", 1):
      let scripts = web.configuration.userContentController
      scripts.removeAllUserScripts()
      if let js = text(p[0]) { scripts.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true)) }
      say(id)
    case ("LOAD", 1):
      loading = id
      web.load(URLRequest(url: URL(string: p[0])!, cachePolicy: .reloadIgnoringLocalCacheData))
    case ("RELOAD", _):
      loading = id
      web.reloadFromOrigin()
    case ("EVAL", 1):
      guard let js = text(p[0]) else { return say(id, "!not a script") }
      asked.insert(id)
      web.callAsyncJavaScript(js, arguments: [:], in: nil, in: .page) { result in
        guard self.asked.remove(id) != nil else { return }
        switch result {
        case .success(let v): say(id, v as? String ?? "null")
        case .failure(let e): say(id, "!" + ((e as NSError).userInfo["WKJavaScriptExceptionMessage"] as? String ?? String(describing: e)))
        }
      }
    case ("SIZE", 1):
      let size = p[0].split(separator: "x").compactMap { Double($0) }
      window.setFrame(NSRect(x: -20000, y: -20000, width: size[0], height: size[1]), display: true)
      say(id)
    case ("MOUSE", 6):
      let right = p[3] == "right"
      let kind: NSEvent.EventType = p[0] == "down" ? (right ? .rightMouseDown : .leftMouseDown) : p[0] == "up" ? (right ? .rightMouseUp : .leftMouseUp)
        : right ? .rightMouseDragged : p[3] == "left" ? .leftMouseDragged : .mouseMoved
      let event = NSEvent.mouseEvent(with: kind, location: place(p[1], p[2]), modifierFlags: modifiers(p[5]), timestamp: ProcessInfo.processInfo.systemUptime,
                                     windowNumber: window.windowNumber, context: nil, eventNumber: 0, clickCount: Int(p[4]) ?? 0, pressure: p[0] == "down" ? 1 : 0)!
      if kind == .mouseMoved { moved(event) } else { window.sendEvent(event) }
      say(id)
    case ("WHEEL", 4):
      guard let across = Double(p[2]), let by = Double(p[3]),
            let wheel = CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 2, wheel1: Int32(-by), wheel2: Int32(-across), wheel3: 0) else { return say(id, "!no wheel") }
      // (made so it knows no window, and what it says of its place on the screen is taken for a place in ours)
      wheel.location = CGPoint(x: Double(p[0]) ?? 0, y: NSScreen.screens[0].frame.height - (window.frame.height - (Double(p[1]) ?? 0)))
      guard let event = NSEvent(cgEvent: wheel) else { return say(id, "!no wheel") }
      web.scrollWheel(with: event)
      say(id)
    case ("KEY", 4):
      let its = text(p[2]) ?? ""
      var flags = modifiers(p[1])
      if let c = its.unicodeScalars.first, (0xF700...0xF8FF).contains(c.value) { flags.insert(.function) }
      key(UInt16(p[0]) ?? 0, its, flags, p[3] == "up" ? [.keyUp] : [.keyDown], again: p[3] == "again")
      say(id)
    case ("UNDO", _):
      if let m = web.undoManager, m.canUndo { m.undo(); say(id, "yes") } else { say(id, "no") }
    case ("REDO", _):
      if let m = web.undoManager, m.canRedo { m.redo(); say(id, "yes") } else { say(id, "no") }
    case ("PUT", 1):
      guard let taker = (web as AnyObject) as? NSTextInputClient else { return say(id, "!takes no text") }
      taker.insertText(text(p[0]) ?? "", replacementRange: NSRange(location: NSNotFound, length: 0))
      say(id)
    case ("TYPE", 1):
      for c in text(p[0]) ?? "" { key(c == " " ? 49 : 0, String(c), []) }
      say(id)
    case ("FILES", 1):
      files = paths(p[0]).map { URL(fileURLWithPath: $0) }
      say(id)
    case ("DROP", 3):
      let brought = Brought(paths(p[2]), place(p[0], p[1]), window)
      _ = web.draggingEntered(brought)
      // The page says a moment later whether it takes them.
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) {
        _ = self.web.draggingUpdated(brought)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) {
          say(id, self.web.prepareForDragOperation(brought) && self.web.performDragOperation(brought) ? "ok" : "!not taken")
        }
      }
    case ("SHOT", 1):
      web.takeSnapshot(with: WKSnapshotConfiguration()) { image, error in
        guard let tiff = image?.tiffRepresentation, let png = NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:]),
              (try? png.write(to: URL(fileURLWithPath: p[0]))) != nil else { return say(id, "!\(String(describing: error))") }
        say(id)
      }
    case ("PRINT", 1):
      let info = NSPrintInfo()
      info.jobDisposition = .save
      info.dictionary()[NSPrintInfo.AttributeKey.jobSavingURL] = URL(fileURLWithPath: p[0])
      info.paperSize = NSSize(width: 595.28, height: 841.89)
      let job = web.printOperation(with: info)
      job.showsPrintPanel = false
      job.showsProgressPanel = false
      job.view?.frame = NSRect(origin: .zero, size: info.paperSize)
      printing = id
      job.runModal(for: window, delegate: self, didRun: #selector(printed(_:success:info:)), contextInfo: nil)
    case ("LIGHT", 1):
      window.appearance = NSAppearance(named: p[0] == "dark" ? .darkAqua : .aqua)
      say(id)
    default: say(id, "!not understood")
    }
  }

  @objc func printed(_ job: NSPrintOperation, success: Bool, info: UnsafeMutableRawPointer?) {
    if let id = printing { say(id, success ? "ok" : "!nothing was printed") }
    printing = nil
  }

  // ── Pages that come and go ──

  func left(_ how: String) {
    for id in asked { say(id, how) }
    asked.removeAll()
  }

  func here(_ how: String) {
    if let id = loading { say(id, how) }
    loading = nil
  }

  // (a question put to a page just as it is left may never be answered)
  func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) { left("!the page was left") }
  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { here("ok") }
  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { here("!\(error.localizedDescription)") }
  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { here("!\(error.localizedDescription)") }
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    here("!the page's process ended")
    left("!the page's process ended")
  }

  // A file the page saves goes nowhere: what the tests ask of one they take before it is saved.
  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    decisionHandler(action.shouldPerformDownload ? .cancel : .allow)
  }

  func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
    completionHandler(files.isEmpty ? nil : files)
    files = []
  }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let activity = ProcessInfo.processInfo.beginActivity(options: [.userInitiated, .latencyCritical], reason: "a test")
var store: WKWebsiteDataStore?
var tabs: [Tab?] = []

@MainActor func told(_ line: String) {
  let p = line.split(separator: " ", omittingEmptySubsequences: false).map(String.init)
  if p.count == 2, p[1] == "NEW" {
    // (one that keeps nothing refuses a page the files of its own that navigator.storage gives it)
    if store == nil { store = WKWebsiteDataStore(forIdentifier: kept) }
    tabs.append(Tab(store!))
    return say(p[0], String(tabs.count - 1))
  }
  guard p.count >= 3, let n = Int(p[2]), tabs.indices.contains(n), let tab = tabs[n] else { return say(p[0], "!no such page") }
  tab.told(p[0], p[1], Array(p.dropFirst(3)))
  if p[1] == "CLOSE" { tabs[n] = nil }
}

if CommandLine.arguments.count > 2 {
  // (the engine is not ready for this before something of it has been made)
  store = WKWebsiteDataStore.nonPersistent()
  WKWebsiteDataStore.remove(forIdentifier: kept) { error in exit(error == nil ? 0 : 1) }
} else {
  // What stdin says, off the main thread; the pages are asked on it.
  Thread.detachNewThread {
    while let line = readLine() { DispatchQueue.main.async { told(line) } }
    exit(0)
  }
}
app.run()
