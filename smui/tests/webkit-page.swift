// Pages in Safari's engine, for test-webkit.py. Each is a WKWebView in a window
// that is on no screen, with a storage of its own that is gone with it. The
// program does what it is told on stdin, a line each, and answers every line on
// stdout:
//
//   <id> NEW                          a page more, and its number
//   <id> FIRST <page> <base64>        a script to run before the page's own, whenever it is loaded
//   <id> LOAD <page> <url>            answered when it is there
//   <id> RELOAD <page>                likewise
//   <id> EVAL <page> <base64>         the body of an async function: the text that it gives back
//   <id> MOUSE <page> move|down|drag|up <x> <y> <clicks> <what is held>
//   <id> WHEEL <page> <x> <y> <across> <down>
//   <id> KEY <page> <code> <base64 of its character> <base64 of the character without Ctrl> <what is held: a sum of 1 Alt, 2 Ctrl, 4 Command, 8 Shift>
//   <id> DO <page> <command>          copy, cut, paste, selectAll, undo or redo, as the Edit menu does it
//   <id> SIZE <page> <width>x<height>
//   <id> ZOOM <page> <factor>         as the View menu zooms: 3 is the 300 % where Safari ends
//   <id> CLIP <page> text|html        what is on the clipboard, in base64: this program's own, whichever page is asked
//   <id> SHOT <page> <file.png>
//   <id> CLOSE <page>
//   QUIT
//
// The answer is "<id> <text>", or "<id> !<what was wrong>". It says by itself
//
//   BOX <page> <kind>                 a box of the browser's own was asked for (and answered with no)
//
// Presses, keys and the wheel are events of the page's window, as from a real
// mouse and keyboard, so that the engine does with them what it always does and
// the page takes them for real; nobody else's mouse or keyboard is touched.
// They reach the page a moment after the answer. A key that nothing takes makes
// no sound. What a page copies goes to a clipboard that is this program's own
// and is gone with it.
//
//   swiftc -O webkit-page.swift -o <somewhere>/webkit-page
import Cocoa
import WebKit

setvbuf(stdout, nil, _IOLBF, 0)

func say(_ id: String, _ text: String = "ok") {
  print("\(id) \(text.replacingOccurrences(of: "\n", with: " "))")
}

/// What is held down, as Chrome's protocol counts it.
func held(_ n: Int) -> NSEvent.ModifierFlags {
  [n & 1 != 0 ? .option : [], n & 2 != 0 ? .control : [], n & 4 != 0 ? .command : [], n & 8 != 0 ? .shift : []]
}

func words(_ base64: String) -> String? { Data(base64Encoded: base64).flatMap { String(data: $0, encoding: .utf8) } }

// The engine asks AppKit for the clipboard by its name, and here that name leads
// to another one. And at every event of the mouse it asks which buttons are
// down, of the real mouse: with somebody at work at the computer, a release made
// here would be none to the page. Here the answer is of the mouse made here.
let clipboard = NSPasteboard.withUniqueName()
var buttons = 0
extension NSPasteboard {
  @objc class func own_general() -> NSPasteboard { clipboard }
  // The two have changed places: this calls AppKit's.
  @objc class func own_named(_ name: String) -> NSPasteboard { name == NSPasteboard.Name.general.rawValue ? clipboard : own_named(name) }
}
extension NSEvent {
  @objc class func own_buttons() -> Int { buttons }
}
func exchange(_ kind: AnyClass, _ theirs: String, _ mine: Selector) {
  method_exchangeImplementations(class_getClassMethod(kind, NSSelectorFromString(theirs))!, class_getClassMethod(kind, mine)!)
}
exchange(NSPasteboard.self, "generalPasteboard", #selector(NSPasteboard.own_general))
exchange(NSPasteboard.self, "pasteboardWithName:", #selector(NSPasteboard.own_named(_:)))
exchange(NSEvent.self, "pressedMouseButtons", #selector(NSEvent.own_buttons))
guard NSPasteboard.general.name == clipboard.name, NSPasteboard(name: .general).name == clipboard.name, clipboard.name != .general else { exit(3) }

// A page has its focus, and shows it, only in the window the keyboard is at.
// This one says that it is that window, and takes the keyboard from nobody. A
// key or a command that comes back from the page unused ends here: the system
// would answer it with its alert sound.
final class Front: NSWindow {
  override var isKeyWindow: Bool { true }
  override var canBecomeKey: Bool { false }
  override func keyDown(with event: NSEvent) {}
  override func keyUp(with event: NSEvent) {}
  override func noResponder(for eventSelector: Selector) {}
  override func doCommand(by selector: Selector) {}
}

final class Tab: NSObject, WKNavigationDelegate, WKUIDelegate {
  let number: Int
  let web: WKWebView
  let window: Front
  var loading: String?          // the LOAD or RELOAD that is under way
  var asked = Set<String>()     // the questions that are not answered yet

  init(_ number: Int) {
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    config.applicationNameForUserAgent = "Version/26.0 Safari/605.1.15"
    config.mediaTypesRequiringUserActionForPlayback = .all
    // As with Safari's setting that Tab goes to everything, and not only to fields.
    config.preferences.tabFocusesLinks = true
    // A page that is on no screen is not to be slowed down for it.
    for key in ["pageVisibilityBasedProcessSuppressionEnabled", "hiddenPageDOMTimerThrottlingEnabled", "hiddenPageDOMTimerThrottlingAutoIncreases"]
    where config.preferences.responds(to: NSSelectorFromString("_set\(key.prefix(1).uppercased())\(key.dropFirst()):")) {
      config.preferences.setValue(false, forKey: key)
    }
    let frame = NSRect(x: 0, y: 0, width: 1500, height: 950)
    self.number = number
    web = WKWebView(frame: frame, configuration: config)
    window = Front(contentRect: frame.offsetBy(dx: -20000, dy: -20000), styleMask: [.borderless], backing: .buffered, defer: false)
    super.init()
    window.isReleasedWhenClosed = false
    window.acceptsMouseMovedEvents = true
    web.navigationDelegate = self
    web.uiDelegate = self
    if web.responds(to: NSSelectorFromString("_setWindowOcclusionDetectionEnabled:")) { web.setValue(false, forKey: "windowOcclusionDetectionEnabled") }
    window.appearance = NSAppearance(named: .aqua)
    window.contentView = web
    window.orderFrontRegardless()
    window.makeFirstResponder(web)
  }

  func told(_ id: String, _ what: String, _ rest: String) {
    let part = rest.split(separator: " ", omittingEmptySubsequences: false).map(String.init)
    let now = ProcessInfo.processInfo.systemUptime
    switch what {
    case "MOUSE":
      let kinds: [String: NSEvent.EventType] = ["move": .mouseMoved, "down": .leftMouseDown, "drag": .leftMouseDragged, "up": .leftMouseUp]
      guard part.count == 5, let kind = kinds[part[0]], let x = Double(part[1]), let y = Double(part[2]), let clicks = Int(part[3]), let mods = Int(part[4]) else { return say(id, "!not understood: \(rest)") }
      buttons = kind == .leftMouseDown || kind == .leftMouseDragged ? 1 : 0
      let event = NSEvent.mouseEvent(with: kind, location: NSPoint(x: x, y: window.frame.height - y), modifierFlags: held(mods), timestamp: now, windowNumber: window.windowNumber,
                                     context: nil, eventNumber: 0, clickCount: clicks, pressure: kind == .leftMouseDown || kind == .leftMouseDragged ? 1 : 0)!
      if kind == .mouseMoved { over(event) } else { window.sendEvent(event) }
    case "WHEEL":
      let p = part.compactMap { Double($0) }
      guard p.count == 4, let wheel = CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 2, wheel1: Int32(-p[3]), wheel2: Int32(-p[2]), wheel3: 0) else { return say(id, "!not understood: \(rest)") }
      // Made so it knows no window, and what it says of its place on the screen is then taken for a place in ours.
      wheel.location = CGPoint(x: p[0], y: NSScreen.screens[0].frame.height - (window.frame.height - p[1]))
      guard let event = NSEvent(cgEvent: wheel) else { return say(id, "!no wheel") }
      web.scrollWheel(with: event)
    case "KEY":
      guard part.count == 4, let code = UInt16(part[0]), let text = words(part[1]), let bare = words(part[2]), let mods = Int(part[3]) else { return say(id, "!not understood: \(rest)") }
      var flags = held(mods)
      if let c = bare.unicodeScalars.first, c.value >= 0xF700, c.value < 0xF800 { flags.insert(.function) }
      for kind in [NSEvent.EventType.keyDown, .keyUp] {
        window.sendEvent(NSEvent.keyEvent(with: kind, location: .zero, modifierFlags: flags, timestamp: now, windowNumber: window.windowNumber,
                                          context: nil, characters: text, charactersIgnoringModifiers: bare, isARepeat: false, keyCode: code)!)
      }
    case "DO":
      let command = NSSelectorFromString("\(rest):")
      guard ["copy", "cut", "paste", "selectAll", "undo", "redo"].contains(rest), web.responds(to: command) else { return say(id, "!no such command: \(rest)") }
      web.perform(command, with: nil)
    case "FIRST":
      let scripts = web.configuration.userContentController
      scripts.removeAllUserScripts()
      if let js = words(rest) { scripts.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true)) }
    case "LOAD":
      loading = id
      web.load(URLRequest(url: URL(string: rest)!, cachePolicy: .reloadIgnoringLocalCacheData))
      return
    case "RELOAD":
      loading = id
      web.reloadFromOrigin()
      return
    case "EVAL":
      guard let js = words(rest) else { return say(id, "!not a script") }
      asked.insert(id)
      web.callAsyncJavaScript(js, arguments: [:], in: nil, in: .page) { result in
        guard self.asked.remove(id) != nil else { return }
        switch result {
        case .success(let v): say(id, v as? String ?? "null")
        case .failure(let e): say(id, "!" + ((e as NSError).userInfo["WKJavaScriptExceptionMessage"] as? String ?? String(describing: e)))
        }
      }
      return
    case "SIZE":
      let p = rest.split(separator: "x").compactMap { Double($0) }
      window.setFrame(NSRect(x: -20000, y: -20000, width: p[0], height: p[1]), display: true)
    case "ZOOM":
      web.pageZoom = CGFloat(Double(rest) ?? 1)
    case "CLIP":
      return say(id, (clipboard.data(forType: rest == "html" ? .html : .string) ?? Data()).base64EncodedString())
    case "SHOT":
      web.takeSnapshot(with: WKSnapshotConfiguration()) { image, error in
        guard let tiff = image?.tiffRepresentation, let png = NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:]),
              (try? png.write(to: URL(fileURLWithPath: rest))) != nil else { return say(id, "!\(String(describing: error))") }
        say(id)
      }
      return
    case "CLOSE":
      web.navigationDelegate = nil
      web.uiDelegate = nil
      web.load(URLRequest(url: URL(string: "about:blank")!))
      window.contentView = nil
      window.close()
    default: return say(id, "!no such thing: \(what)")
    }
    say(id)
  }

  // The mouse moved over the page: told to whoever watches the page's area for it, as the system tells them.
  func over(_ event: NSEvent) {
    var told = false
    func ask(_ view: NSView) {
      for area in view.trackingAreas where area.options.contains(.mouseMoved) {
        guard let owner = area.owner as? NSObject, owner.responds(to: #selector(NSResponder.mouseMoved(with:))) else { continue }
        owner.perform(#selector(NSResponder.mouseMoved(with:)), with: event)
        told = true
      }
      view.subviews.forEach(ask)
    }
    ask(web)
    if !told { web.mouseMoved(with: event) }
  }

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

  // Boxes of the browser's own: none is to come.
  func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
    say("BOX", "\(number) alert")
    completionHandler()
  }

  func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
    say("BOX", "\(number) confirm")
    completionHandler(false)
  }

  func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
    say("BOX", "\(number) prompt")
    completionHandler(nil)
  }
}

// What is typed stays as it is typed, whatever this Mac makes of quotes and dashes; for this program's time only.
UserDefaults.standard.register(defaults: ["WebAutomaticQuoteSubstitutionEnabled": false, "WebAutomaticDashSubstitutionEnabled": false, "WebAutomaticTextReplacementEnabled": false])
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let activity = ProcessInfo.processInfo.beginActivity(options: [.userInitiated, .latencyCritical], reason: "a test")
var tabs: [Int: Tab] = [:]
var made = 0

@MainActor func told(_ line: String) {
  // Each thing told is an event to the application too, as a reader's press or key is one: a step of undo is what one event did.
  app.postEvent(NSEvent.otherEvent(with: .applicationDefined, location: .zero, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime,
                                   windowNumber: 0, context: nil, subtype: 0, data1: 0, data2: 0)!, atStart: false)
  let part = line.split(separator: " ", maxSplits: 3).map(String.init)
  if part.count == 2, part[1] == "NEW" {
    tabs[made] = Tab(made)
    say(part[0], String(made))
    made += 1
    return
  }
  guard part.count >= 3, let n = Int(part[2]), let tab = tabs[n] else { return say(part.first ?? "?", "!not understood") }
  tab.told(part[0], part[1], part.count > 3 ? part[3] : "")
  if part[1] == "CLOSE" { tabs[n] = nil }
}

// What stdin says, off the main thread; the pages are asked on it.
Thread.detachNewThread {
  while let line = readLine(), line != "QUIT" { DispatchQueue.main.async { told(line) } }
  exit(0)   // told to, or the test has gone
}
DispatchQueue.main.asyncAfter(deadline: .now() + 3600) { exit(2) }
app.run()
