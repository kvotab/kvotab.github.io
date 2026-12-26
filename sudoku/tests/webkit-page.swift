// Pages in Safari's engine, for test-webkit.py. Each is a WKWebView in a window
// that is on no screen, and they share a storage that is gone with the program,
// as the tabs of a browser share theirs. The program does what it is told on
// stdin, a line each, and answers every line on stdout:
//
//   <id> NEW                          a page more, and its number
//   <id> FIRST <page> <base64>        a script to run before the page's own, from the next time it is loaded
//   <id> LOAD <page> <url>            answered when it is there
//   <id> EVAL <page> <base64>         the body of an async function: the text that it gives back
//   <id> MOUSE <page> move|drag|down|up <x> <y> <modifiers>      (the left button)
//   <id> KEY <page> down|up <modifiers> <one of KEYS>
//   <id> SIZE <page> <width>x<height>
//   <id> FILE <page> <path>           what the chooser of files that the page has opened is answered with
//   <id> SHOT <page> <file.png>
//   <id> CLOSE <page>
//   QUIT
//
// The answer is "<id> <text>", or "<id> !<what was wrong>". It says by itself
//
//   SAID <page> <text>                what the page posts to its handler `test`
//   BOX <page> <kind>                 a box of the browser's own was asked for (and answered with no)
//   CHOOSER <page>                    a chooser of files was opened: nothing is shown, and FILE answers it
//
// Presses and keys are events of the window, as from a real mouse and keyboard,
// so that the engine does with them what it always does, and the page takes
// them for real; they reach it a moment after the answer. (There is no right
// button: a menu that the page did not refuse would open on somebody's screen.)
//
// AppKit reads the last argument as a setting of the system's: scroll bars that
// lie over what scrolls, as on a phone and a tablet.
//
//   swiftc -O webkit-page.swift -o <somewhere>/webkit-page
//   webkit-page -AppleShowScrollBars WhenScrolling
import Cocoa
import WebKit

setvbuf(stdout, nil, _IOLBF, 0)

func say(_ id: String, _ text: String = "ok") {
  print("\(id) \(text.replacingOccurrences(of: "\n", with: " "))")
}

// At every event of the mouse the engine asks AppKit which buttons are down, of
// the real one: a release made here while somebody works at the computer with a
// button down would be no release to the page. Here the answer is of the mouse
// made here.
var pressed = 0
extension NSEvent {
  @objc class func own_pressed() -> Int { pressed }
}
method_exchangeImplementations(class_getClassMethod(NSEvent.self, NSSelectorFromString("pressedMouseButtons"))!,
                               class_getClassMethod(NSEvent.self, #selector(NSEvent.own_pressed))!)

// A page has its focus, and shows it, only in the window that the keyboard is
// at. This one says that it is that window, and takes the keyboard from nobody.
final class Front: NSWindow {
  override var isKeyWindow: Bool { true }
}

// A key's code, the text that goes with it, and the text with Shift.
var KEYS: [String: (UInt16, String, String)] = [
  "Space": (49, " ", " "), "Enter": (36, "\r", "\r"), "Tab": (48, "\t", "\u{19}"), "Escape": (53, "\u{1b}", "\u{1b}"), "Backspace": (51, "\u{7f}", "\u{7f}"),
  "ArrowLeft": (123, "\u{F702}", "\u{F702}"), "ArrowRight": (124, "\u{F703}", "\u{F703}"), "ArrowDown": (125, "\u{F701}", "\u{F701}"), "ArrowUp": (126, "\u{F700}", "\u{F700}"),
  "Home": (115, "\u{F729}", "\u{F729}"), "End": (119, "\u{F72B}", "\u{F72B}"),
  "c": (8, "c", "C"), "h": (4, "h", "H"), "n": (45, "n", "N"), "p": (35, "p", "P"), "y": (16, "y", "Y"), "z": (6, "z", "Z"), "?": (44, "?", "?"),
]
for (digit, (code, shifted)) in zip("123456789", [(18, "!"), (19, "@"), (20, "#"), (21, "$"), (23, "%"), (22, "^"), (26, "&"), (28, "*"), (25, "(")] as [(UInt16, String)]) {
  KEYS[String(digit)] = (code, String(digit), shifted)
}

/// The modifiers as Chrome's protocol counts them: Alt 1, Ctrl 2, Command 4, Shift 8.
func modifiers(_ s: String) -> NSEvent.ModifierFlags {
  let n = Int(s) ?? 0
  return [n & 1 > 0 ? .option : [], n & 2 > 0 ? .control : [], n & 4 > 0 ? .command : [], n & 8 > 0 ? .shift : []]
}

final class Tab: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
  let number: Int
  let web: WKWebView
  let window: Front
  var loading: String?          // the LOAD that is under way
  var asked = Set<String>()     // the questions that are not answered yet
  var chosen: (([URL]?) -> Void)?   // the chooser that waits for its file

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
    let frame = NSRect(x: 0, y: 0, width: 1280, height: 800)
    self.number = number
    web = WKWebView(frame: frame, configuration: config)
    window = Front(contentRect: frame.offsetBy(dx: -20000, dy: -20000), styleMask: [.borderless], backing: .buffered, defer: false)
    super.init()
    config.userContentController.add(self, contentWorld: .page, name: "test")
    web.navigationDelegate = self
    web.uiDelegate = self
    if web.responds(to: NSSelectorFromString("_setWindowOcclusionDetectionEnabled:")) { web.setValue(false, forKey: "windowOcclusionDetectionEnabled") }
    window.isReleasedWhenClosed = false
    window.appearance = NSAppearance(named: .aqua)
    window.contentView = web
    window.orderFrontRegardless()
    window.makeFirstResponder(web)
  }

  func told(_ id: String, _ what: String, _ rest: String) {
    let p = rest.split(separator: " ").map(String.init)
    switch what {
    case "FIRST":
      let scripts = web.configuration.userContentController
      scripts.removeAllUserScripts()
      if let data = Data(base64Encoded: rest), let js = String(data: data, encoding: .utf8) {
        scripts.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
      }
      say(id)
    case "LOAD":
      guard let url = URL(string: rest) else { return say(id, "!no address: \(rest)") }
      // the page's own address with something else after its # loads nothing
      let same = url.fragment != nil && web.url?.absoluteString.components(separatedBy: "#")[0] == rest.components(separatedBy: "#")[0]
      loading = same ? nil : id
      web.load(URLRequest(url: url))
      if same { say(id) }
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
    case "MOUSE":
      guard p.count == 4, let x = Double(p[1]), let y = Double(p[2]), let kind = ["move": NSEvent.EventType.mouseMoved, "drag": .leftMouseDragged, "down": .leftMouseDown, "up": .leftMouseUp][p[0]] else {
        return say(id, "!not a place: \(rest)")
      }
      let event = NSEvent.mouseEvent(with: kind, location: NSPoint(x: x, y: window.frame.height - y), modifierFlags: modifiers(p[3]), timestamp: ProcessInfo.processInfo.systemUptime,
                                     windowNumber: window.windowNumber, context: nil, eventNumber: 0, clickCount: kind == .mouseMoved ? 0 : 1, pressure: kind == .leftMouseDown || kind == .leftMouseDragged ? 1 : 0)!
      if kind == .leftMouseDown { pressed = 1 } else if kind == .leftMouseUp { pressed = 0 }
      if kind == .mouseMoved {
        // a mouse that only moves comes to the engine by the area it watches, and to the area's owner
        for area in web.trackingAreas where area.options.contains(.mouseMoved) {
          _ = (area.owner as? NSObject)?.perform(#selector(NSResponder.mouseMoved(with:)), with: event)
        }
      } else {
        window.sendEvent(event)
      }
      say(id)
    case "KEY":
      guard p.count == 3, let (code, plain, shifted) = KEYS[p[2]] else { return say(id, "!no such key: \(rest)") }
      var flags = modifiers(p[1])
      let text = flags.contains(.shift) ? shifted : plain
      // with Ctrl a letter's text is the control character
      let typed = flags.contains(.control) && plain.count == 1 && plain >= "a" && plain <= "z" ? String(UnicodeScalar(plain.unicodeScalars.first!.value - 96)!) : text
      if code > 100 { flags.formUnion(code > 120 ? [.function, .numericPad] : .function) }
      window.sendEvent(NSEvent.keyEvent(with: p[0] == "down" ? .keyDown : .keyUp, location: .zero, modifierFlags: flags, timestamp: ProcessInfo.processInfo.systemUptime,
                                        windowNumber: window.windowNumber, context: nil, characters: typed, charactersIgnoringModifiers: text, isARepeat: false, keyCode: code)!)
      say(id)
    case "SIZE":
      let s = rest.split(separator: "x").compactMap { Double($0) }
      window.setContentSize(NSSize(width: s[0], height: s[1]))
      say(id)
    case "FILE":
      guard let answer = chosen else { return say(id, "!no chooser of files is open") }
      chosen = nil
      answer([URL(fileURLWithPath: rest)])
      say(id)
    case "SHOT":
      web.takeSnapshot(with: WKSnapshotConfiguration()) { image, error in
        guard let tiff = image?.tiffRepresentation, let png = NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:]),
              (try? png.write(to: URL(fileURLWithPath: rest))) != nil else { return say(id, "!\(String(describing: error))") }
        say(id)
      }
    case "CLOSE":
      web.stopLoading()
      window.close()
      window.contentView = nil
      say(id)
    default: say(id, "!no such thing: \(what)")
    }
  }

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

  func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { say("SAID", "\(number) \(String(describing: m.body))") }

  // ── Boxes of the browser's own ──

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

  func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
    chosen?(nil)
    chosen = completionHandler
    say("CHOOSER", "\(number)")
  }

  // The camera and the microphone are not asked for on somebody's screen.
  func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
    decisionHandler(.deny)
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
