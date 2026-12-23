// A page in Safari's engine, for test-webkit.py: a WKWebView in a window that
// is on no screen, with storage of its own that is gone with it. A script is
// run in every page before the page's own (what test-webkit.py puts first). It
// then does what it is told on stdin, a line each:
//
//   LOAD <url>
//   EVAL <id> <base64: the body of an async function> -> VALUE <id> <the text it gave back>, or VALUE <id> !<the error>
//   MOUSE move|down|up <x> <y> <modifiers> <clicks>   -> DONE   (the left button; moved while it is down, it drags)
//   KEY down|up <modifiers> <one of KEYS>             -> DONE
//   TYPE <base64: a text>                             -> DONE   (a key at a time)
//   WHEEL <x> <y> <by>                                -> DONE
//   SIZE <width>x<height>                             -> DONE
//   SHOT <path of the PNG to write>                   -> DONE
//   PRINT <path of the PDF to write>                  -> DONE, or DONE !not printed: to that file, with no panel and no printer
//   CLIP                                              -> DONE <JSON: { kind of text: base64 }>: what was copied since it was asked for last
//   QUIT
//
// What the page posts to its handler `test` comes out at once, as SAID <it>.
//
// Presses, keys and the wheel are events of the window, as from a real mouse
// and keyboard, so that the engine does with them what it always does, and the
// page takes them for real; they reach it a moment after DONE. (A list, a
// <select>, is not to be pressed: its menu is the system's, and would open on
// somebody's screen.) What the page copies goes to a clipboard of the
// program's own: the one of the person at the computer is not touched.
//
// AppKit reads the last argument as a setting of the system's: scroll bars that
// take room, as with a mouse at the computer, or lie over what scrolls.
//
//   swiftc -O webkit-page.swift -o <somewhere>/webkit-page
//   webkit-page FIRST.js WIDTHxHEIGHT -AppleShowScrollBars Always|WhenScrolling
import Cocoa
import WebKit

setvbuf(stdout, nil, _IOLBF, 0)

let argv = Array(CommandLine.arguments.dropFirst())
guard argv.count == 4 else {
  print("usage: webkit-page FIRST.js WIDTHxHEIGHT -AppleShowScrollBars Always|WhenScrolling")
  exit(64)
}
let first = try! String(contentsOfFile: argv[0], encoding: .utf8)

func size(_ s: String) -> NSSize {
  let p = s.split(separator: "x").compactMap { Double($0) }
  return NSSize(width: p[0], height: p[1])
}

// ── A clipboard and a mouse of its own ──
//
// The engine asks AppKit for the clipboard by its name; here that name leads
// to another one, which is gone with the program. And at every event of the
// mouse it asks which buttons are down, of the real one: a release made here
// while somebody works at the computer with a button down would be no release
// to the page. Here the answer is of the mouse made here.
let own = NSPasteboard.withUniqueName()
var pressed = 0
extension NSPasteboard {
  @objc class func own_general() -> NSPasteboard { own }
  // (the two have changed places: this calls AppKit's)
  @objc class func own_named(_ name: String) -> NSPasteboard { name == NSPasteboard.Name.general.rawValue ? own : own_named(name) }
}
extension NSEvent {
  @objc class func own_pressed() -> Int { pressed }
}
func exchange(_ kind: AnyClass, _ theirs: String, _ mine: Selector) {
  method_exchangeImplementations(class_getClassMethod(kind, NSSelectorFromString(theirs))!, class_getClassMethod(kind, mine)!)
}
exchange(NSPasteboard.self, "generalPasteboard", #selector(NSPasteboard.own_general))
exchange(NSPasteboard.self, "pasteboardWithName:", #selector(NSPasteboard.own_named(_:)))
exchange(NSEvent.self, "pressedMouseButtons", #selector(NSEvent.own_pressed))
guard NSPasteboard.general.name == own.name, NSPasteboard(name: .general).name == own.name, own.name != .general else {
  print("SAID there is no clipboard but the real one")
  exit(4)
}

// ── Keys ──

// A key's code, and the text that goes with it.
let KEYS: [String: (UInt16, String)] = [
  "Enter": (36, "\r"), "Tab": (48, "\t"), "Escape": (53, "\u{1b}"), "Delete": (117, "\u{F728}"), "/": (44, "/"),
  "ArrowLeft": (123, "\u{F702}"), "ArrowRight": (124, "\u{F703}"), "ArrowDown": (125, "\u{F701}"), "ArrowUp": (126, "\u{F700}"),
  "Home": (115, "\u{F729}"), "End": (119, "\u{F72B}"), "Space": (49, " "),
]
/// The modifiers as Chrome's protocol counts them: Alt 1, Ctrl 2, Command 4, Shift 8.
func modifiers(_ s: String) -> NSEvent.ModifierFlags {
  let n = Int(s) ?? 0
  return [n & 1 > 0 ? .option : [], n & 2 > 0 ? .control : [], n & 4 > 0 ? .command : [], n & 8 > 0 ? .shift : []]
}

// A page has its focus, and shows it, only in the window that the keyboard is
// at. This one says that it is that window, and takes the keyboard from nobody.
final class Front: NSWindow {
  override var isKeyWindow: Bool { true }
}

final class Tab: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
  let web: WKWebView
  let window: Front
  var asked = Set<String>()   // the questions not answered yet

  override init() {
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    config.applicationNameForUserAgent = "Version/26.0 Safari/605.1.15"
    // As with Safari's setting that Tab goes to everything, and not only to fields.
    config.preferences.tabFocusesLinks = true
    config.userContentController.addUserScript(WKUserScript(source: first, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    // A page that is on no screen is not to be slowed down for it.
    for key in ["pageVisibilityBasedProcessSuppressionEnabled", "hiddenPageDOMTimerThrottlingEnabled", "hiddenPageDOMTimerThrottlingAutoIncreases"]
    where config.preferences.responds(to: NSSelectorFromString("_set\(key.prefix(1).uppercased())\(key.dropFirst()):")) {
      config.preferences.setValue(false, forKey: key)
    }
    let frame = NSRect(origin: .zero, size: size(argv[1]))
    web = WKWebView(frame: frame, configuration: config)
    window = Front(contentRect: NSRect(origin: NSPoint(x: -20000, y: -20000), size: frame.size), styleMask: [.borderless], backing: .buffered, defer: false)
    super.init()
    config.userContentController.add(self, contentWorld: .page, name: "test")
    web.navigationDelegate = self
    if web.responds(to: NSSelectorFromString("_setWindowOcclusionDetectionEnabled:")) { web.setValue(false, forKey: "windowOcclusionDetectionEnabled") }
    window.appearance = NSAppearance(named: .aqua)
    window.contentView = web
    window.orderFrontRegardless()
    window.makeFirstResponder(web)
    print("READY")
    Thread.detachNewThread { self.listen() }
  }

  // What stdin says, off the main thread; the page is asked on it.
  func listen() {
    while let line = readLine(strippingNewline: true), line != "QUIT" {
      let part = line.split(separator: " ", maxSplits: 1).map(String.init)
      DispatchQueue.main.async { self.told(part[0], part.count > 1 ? part[1] : "") }
    }
    exit(0)   // told to, or the test has gone
  }

  func key(_ kind: NSEvent.EventType, _ code: UInt16, _ text: String, _ flags: NSEvent.ModifierFlags) {
    window.sendEvent(NSEvent.keyEvent(with: kind, location: .zero, modifierFlags: flags, timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
                                      context: nil, characters: text, charactersIgnoringModifiers: text, isARepeat: false, keyCode: code)!)
  }

  func told(_ what: String, _ rest: String) {
    let p = rest.split(separator: " ").map(String.init)
    switch what {
    case "LOAD":
      web.load(URLRequest(url: URL(string: rest)!))
    case "MOUSE":
      let kind: NSEvent.EventType = p[0] == "down" ? .leftMouseDown : p[0] == "up" ? .leftMouseUp : pressed == 1 ? .leftMouseDragged : .mouseMoved
      let event = NSEvent.mouseEvent(with: kind, location: NSPoint(x: Double(p[1])!, y: window.frame.height - Double(p[2])!), modifierFlags: modifiers(p[3]), timestamp: ProcessInfo.processInfo.systemUptime,
                                     windowNumber: window.windowNumber, context: nil, eventNumber: 0, clickCount: kind == .mouseMoved ? 0 : Int(p[4])!, pressure: kind == .leftMouseDown || kind == .leftMouseDragged ? 1 : 0)!
      if kind == .leftMouseDown || kind == .leftMouseUp { pressed = kind == .leftMouseDown ? 1 : 0 }
      if kind == .mouseMoved {
        // (a plain movement goes to whoever follows the mouse over the view: an object of the engine's own, not the view)
        let moved = #selector(NSResponder.mouseMoved(with:))
        for o in Set(web.trackingAreas.compactMap { $0.owner as? NSObject } + [web]) where o.responds(to: moved) { o.perform(moved, with: event) }
      } else { window.sendEvent(event) }
      print("DONE")
    case "KEY":
      let (code, text) = KEYS[p[2]]!
      var flags = modifiers(p[1])
      if code > 100 { flags.formUnion(code > 120 ? [.function, .numericPad] : .function) }
      key(p[0] == "down" ? .keyDown : .keyUp, code, code == 48 && flags.contains(.shift) ? "\u{19}" : text, flags)
      print("DONE")
    case "TYPE":
      for c in String(data: Data(base64Encoded: rest)!, encoding: .utf8)! {
        for kind in [NSEvent.EventType.keyDown, .keyUp] { key(kind, c == "\n" ? 36 : c == " " ? 49 : 0, c == "\n" ? "\r" : String(c), []) }
      }
      print("DONE")
    case "WHEEL":
      // (a wheel's event is made of one for the whole screen; the engine takes its place for one in the window)
      let wheel = CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 1, wheel1: Int32(-Double(p[2])!), wheel2: 0, wheel3: 0)!
      wheel.location = CGPoint(x: Double(p[0])!, y: NSScreen.screens[0].frame.height - (window.frame.height - Double(p[1])!))
      web.scrollWheel(with: NSEvent(cgEvent: wheel)!)
      print("DONE")
    case "SIZE":
      window.setContentSize(size(rest))
      print("DONE")
    case "SHOT":
      web.takeSnapshot(with: WKSnapshotConfiguration()) { image, _ in
        if let tiff = image?.tiffRepresentation, let png = NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:]) {
          try? png.write(to: URL(fileURLWithPath: rest))
        }
        print("DONE")
      }
    case "PRINT":
      let info = NSPrintInfo()
      info.jobDisposition = .save
      info.dictionary()[NSPrintInfo.AttributeKey.jobSavingURL] = URL(fileURLWithPath: rest)
      info.paperSize = NSSize(width: 595, height: 842)
      (info.leftMargin, info.rightMargin, info.topMargin, info.bottomMargin) = (18, 18, 18, 18)
      let job = web.printOperation(with: info)
      job.showsPrintPanel = false
      job.showsProgressPanel = false
      job.view?.frame = NSRect(origin: .zero, size: info.paperSize)
      job.runModal(for: window, delegate: self, didRun: #selector(printed(_:success:info:)), contextInfo: nil)
    case "CLIP":
      var kinds: [String: String] = [:]
      for (name, type) in [("text", NSPasteboard.PasteboardType.string), ("html", .html)] { if let data = own.data(forType: type) { kinds[name] = data.base64EncodedString() } }
      own.clearContents()
      print("DONE \(String(data: try! JSONSerialization.data(withJSONObject: kinds), encoding: .utf8)!)")
    case "EVAL":
      guard p.count == 2, let data = Data(base64Encoded: p[1]), let js = String(data: data, encoding: .utf8) else { return }
      let id = p[0]
      asked.insert(id)
      web.callAsyncJavaScript(js, arguments: [:], in: nil, in: .page) { result in
        guard self.asked.remove(id) != nil else { return }
        switch result {
        case .success(let v): print("VALUE \(id) \(v as? String ?? "null")")
        case .failure(let e):
          let why = (e as NSError).userInfo["WKJavaScriptExceptionMessage"] as? String ?? String(describing: e)
          print("VALUE \(id) !\(why.replacingOccurrences(of: "\n", with: " "))")
        }
      }
    default: break
    }
  }

  @objc func printed(_ job: NSPrintOperation, success: Bool, info: UnsafeMutableRawPointer?) { print(success ? "DONE" : "DONE !not printed") }

  // A question put to a page just as it is left may never be answered.
  func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
    for id in asked { print("VALUE \(id) !the page was left") }
    asked.removeAll()
  }

  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
    // A page left before it had come (NSURLErrorCancelled) is no failure.
    if (error as NSError).code != NSURLErrorCancelled { print("SAID \(error.localizedDescription)") }
  }

  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    print("SAID the page's process ended")
    exit(3)
  }

  func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
    print("SAID \(String(describing: m.body).replacingOccurrences(of: "\n", with: " "))")
  }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let activity = ProcessInfo.processInfo.beginActivity(options: [.userInitiated, .latencyCritical], reason: "a test")
let tab = Tab()
DispatchQueue.main.asyncAfter(deadline: .now() + 1800) { print("SAID half an hour has gone"); exit(2) }
app.run()
