// Pages in Safari's engine, for webkit.py. Each is a WKWebView in a window that
// is on no screen. The program does what it is told on stdin, a line each, and
// answers every line on stdout:
//
//   <id> NEW <a UUID> [through=<host>:<port>] [private]     a page more, and its number: in the storage of that name, which
//                                   is on the disk, or private: in memory alone, as that of a private window. through: a
//                                   proxy that all it asks for goes to (by CONNECT, also what is not https)
//   <id> CLOSE <page>
//   <id> EMPTY <a UUID>             everything in the storage of that name goes, once no page uses it any more
//   <id> FIRST <page> <base64>      a script to run before the page's own, from the next time it is loaded
//   <id> LOAD <page> <url>          answered when it is there
//   <id> RELOAD <page>              and when it is there again
//   <id> STALE <page>               what the engine itself keeps of the network goes (not what the page keeps)
//   <id> EVAL <page> <base64>       the body of an async function: the text that it gives back
//   <id> SIZE <page> <width>x<height>
//   <id> MOUSE <page> move|down|up <x> <y> left|right|none <clicks> <held>
//   <id> WHEEL <page> <x> <y> <across> <down>
//   <id> KEY <page> <code> <held> <base64> down|up|again    a key by its code on a Mac, and its text
//   <id> PUT <page> <base64>        a text all at once, as an input method hands it over
//   <id> MARK <page> <base64>       a text still being put together, as after a dead key (PUT ends it)
//   <id> DO <page> undo|redo|copy|cut|paste|selectAll       as the Edit menu does it
//   <id> FILES <page> <base64>      a JSON list of paths, for the box for files that the page has opened, or else the
//                                   next one; [] gives the box up
//   <id> DRAG <page> enter|over|leave|drop <x> <y> <base64> what is dragged there, as JSON: { "files": [paths] },
//                                   { "text": "..." }, or { } for what the page itself has begun to drag
//   <id> SAVES <page> <folder | ->  where the files go that the page saves: nowhere until it is told
//   <id> SHOT <page> <file.png> [<x> <y> <width> <height> <scale>]
//   <id> PRINT <page> <file.pdf>    on A4, as the browser's Print would, with no panel and no printer
//   <id> MEDIA <page> print|-       shown on the screen as it is on paper, or as it is again
//
// (held: the sum of 1 for Alt, 2 for Ctrl, 4 for Cmd and 8 for Shift)
//
// The answer is "<id> <text>", or "<id> !<what was wrong>". It says by itself
//
//   BOX <page> <kind>               a box of the browser's own was asked for, and answered with yes; but one for
//                                   files, with no files told of before, is open until FILES comes
//   DRAGGED <page>                  the page has begun a drag: it goes on by DRAG with { }
//   MENU <items>                    a menu of the engine's own would have opened. "Paste" is what Safari asks
//                                   when a page reads the clipboard: here the answer is yes
//   OPENED <page> <url>             a window was asked for (and none opened)
//
// Presses, keys and the wheel are events of the window, as from a real mouse and
// keyboard, so that the engine does with them what it always does; they reach
// the page a moment after the answer. The clipboard and what is dragged are the
// program's own: those of the person at the computer are not touched.
//
// The program ends when its stdin does. The engine holds on to a storage as long
// as the program runs: run once more, with "forget", it takes them away.
//
//   swiftc -O webkit-page.swift -o <somewhere>/pylab-webkit-page
//   pylab-webkit-page -AppleShowScrollBars Always|WhenScrolling     (bars that take room, or lie over what scrolls)
//   pylab-webkit-page forget <UUID> ...
import Cocoa
import Network
import WebKit

setvbuf(stdout, nil, _IOLBF, 0)

func say(_ id: String, _ text: String = "ok") {
  print("\(id) \(text.replacingOccurrences(of: "\n", with: " "))")
}

func text(_ base64: String) -> String? {
  Data(base64Encoded: base64).flatMap { String(data: $0, encoding: .utf8) }
}

func json(_ base64: String) -> Any? {
  Data(base64Encoded: base64).flatMap { try? JSONSerialization.jsonObject(with: $0) }
}

func held(_ sum: String) -> NSEvent.ModifierFlags {
  let n = Int(sum) ?? 0
  return [n & 1 != 0 ? .option : [], n & 2 != 0 ? .control : [], n & 4 != 0 ? .command : [], n & 8 != 0 ? .shift : []]
}

// ── A clipboard, a mouse and menus of its own ──
//
// The engine asks AppKit for the clipboard, and for the board of what is dragged,
// by their names: here those names lead to others, which are gone with the
// program. At every event of the mouse it asks which buttons are down, of the
// real one: here the answer is of the one made here. And a menu that it opens
// would open on somebody's screen: none does.
let clipboard = NSPasteboard.withUniqueName()
let dragboard = NSPasteboard.withUniqueName()
var pressed = 0

extension NSPasteboard {
  @objc class func own_general() -> NSPasteboard { clipboard }
  // (the two have changed places: this calls AppKit's)
  @objc class func own_named(_ name: String) -> NSPasteboard {
    name == NSPasteboard.Name.general.rawValue ? clipboard : name == NSPasteboard.Name.drag.rawValue ? dragboard : own_named(name)
  }
}

extension NSEvent {
  @objc class func own_pressed() -> Int { pressed }
}

extension NSMenu {
  @objc class func own_popUp(_ menu: NSMenu, with event: NSEvent, for view: NSView) {
    say("MENU", menu.items.map(\.title).joined(separator: " | "))
    // The question whether the page may read the clipboard, which has this one item. It is answered in the next turn of
    // the program: the engine is still at work on asking it.
    if menu.items.count == 1, let paste = menu.items.first, let action = paste.action, let target = paste.target as? NSObject {
      DispatchQueue.main.async { target.perform(action, with: paste) }
    }
  }
}

func exchange(_ kind: AnyClass, _ theirs: String, _ mine: Selector) {
  method_exchangeImplementations(class_getClassMethod(kind, NSSelectorFromString(theirs))!, class_getClassMethod(kind, mine)!)
}
exchange(NSPasteboard.self, "generalPasteboard", #selector(NSPasteboard.own_general))
exchange(NSPasteboard.self, "pasteboardWithName:", #selector(NSPasteboard.own_named(_:)))
exchange(NSEvent.self, "pressedMouseButtons", #selector(NSEvent.own_pressed))
exchange(NSMenu.self, "popUpContextMenu:withEvent:forView:", #selector(NSMenu.own_popUp(_:with:for:)))
guard NSPasteboard.general.name == clipboard.name, NSPasteboard(name: .general).name == clipboard.name, NSPasteboard(name: .drag).name == dragboard.name else {
  print("there is no clipboard but the real one")
  exit(4)
}

// ── Pages ──

// A page has its focus, and shows it, only in the window the keyboard is at.
// This one says that it is that window, and takes the keyboard from nobody. A
// key that comes back from the page unused ends here: the system would answer
// it with its alert sound.
final class Front: NSWindow {
  override var isKeyWindow: Bool { true }
  override var canBecomeKey: Bool { false }
  override func keyDown(with event: NSEvent) {}
  override func keyUp(with event: NSEvent) {}
  override func noResponder(for eventSelector: Selector) {}
  override func doCommand(by selector: Selector) {}
}

final class Page: WKWebView {
  var dragged: () -> Void = {}
  // A drag that the page begins would be the system's, with the real mouse: none is begun, whichever of AppKit's two ways
  // the engine takes. What it carries is on the board already.
  override func beginDraggingSession(with items: [NSDraggingItem], event: NSEvent, source: any NSDraggingSource) -> NSDraggingSession {
    dragged()
    return NSDraggingSession()
  }
  // (the older way, which Swift lets nobody override)
  static let older: Void = {
    let way = NSSelectorFromString("dragImage:at:offset:event:pasteboard:source:slideBack:")
    let begun: @convention(block) (Page, NSImage, NSPoint, NSSize, NSEvent, NSPasteboard, AnyObject, Bool) -> Void = { page, _, _, _, _, _, _, _ in page.dragged() }
    class_addMethod(Page.self, way, imp_implementationWithBlock(begun), method_getTypeEncoding(class_getInstanceMethod(NSView.self, way)!))
  }()
}

// Something on its way over a page: files as they come from the Finder, a text, or what the page itself has begun to drag.
final class Brought: NSObject, NSDraggingInfo {
  static var last = 0
  let draggingPasteboard: NSPasteboard
  var draggingLocation = NSPoint.zero
  let draggingDestinationWindow: NSWindow?
  let draggingSequenceNumber: Int
  let draggingSourceOperationMask: NSDragOperation
  let draggedImage: NSImage? = nil
  let draggingSource: Any?
  let springLoadingHighlight = NSSpringLoadingHighlight.none
  var draggedImageLocation: NSPoint { draggingLocation }
  var draggingFormation = NSDraggingFormation.none
  var animatesToDestination = false
  var numberOfValidItemsForDrop = 1

  init(_ what: [String: Any], over window: NSWindow, from page: Page) {
    Brought.last += 1
    draggingSequenceNumber = Brought.last
    draggingDestinationWindow = window
    let own = what.isEmpty
    draggingPasteboard = own ? dragboard : NSPasteboard.withUniqueName()
    draggingSource = own ? page : nil
    draggingSourceOperationMask = own ? [.copy, .move, .link, .generic] : .copy
    super.init()
    if own { return }
    draggingPasteboard.clearContents()
    if let files = what["files"] as? [String], !files.isEmpty {
      numberOfValidItemsForDrop = files.count
      draggingPasteboard.writeObjects(files.map { NSURL(fileURLWithPath: $0) })
      draggingPasteboard.setPropertyList(files, forType: NSPasteboard.PasteboardType("NSFilenamesPboardType"))
    }
    if let words = what["text"] as? String { draggingPasteboard.setString(words, forType: .string) }
  }

  func slideDraggedImage(to screenPoint: NSPoint) {}
  func resetSpringLoading() {}
  func enumerateDraggingItems(options: NSDraggingItemEnumerationOptions = [], for view: NSView?, classes: [AnyClass],
                              searchOptions: [NSPasteboard.ReadingOptionKey: Any] = [:],
                              using block: @escaping (NSDraggingItem, Int, UnsafeMutablePointer<ObjCBool>) -> Void) {}
}

final class Tab: NSObject, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
  let number: Int
  let web: Page
  let window: Front
  var loading: String?          // the LOAD that is under way
  var asked = Set<String>()     // the questions that are not answered yet
  var files: [URL] = []         // for the next box for files
  var box: (([URL]?) -> Void)?  // what an open one waits for
  var brought: Brought?         // what is over the page now
  var dragging = false          // a drag that the page began
  var down = 0                  // the buttons of the mouse made here
  var saves: URL?
  var printing: String?         // the PRINT that is under way
  var coming: [ObjectIdentifier: (URL, URL)] = [:]   // files being saved: where they are, and where they are to be

  init(_ number: Int, _ store: WKWebsiteDataStore) {
    let config = WKWebViewConfiguration()
    config.websiteDataStore = store
    config.applicationNameForUserAgent = "Version/27.2 Safari/605.1.15"
    config.mediaTypesRequiringUserActionForPlayback = .all
    // As with Safari's setting that Tab goes to everything, and not only to fields.
    config.preferences.tabFocusesLinks = true
    config.preferences.isElementFullscreenEnabled = false
    // As Safari does: a window that no press asked for is not opened.
    config.preferences.javaScriptCanOpenWindowsAutomatically = false
    // A page that is on no screen is not to be slowed down for it.
    for key in ["pageVisibilityBasedProcessSuppressionEnabled", "hiddenPageDOMTimerThrottlingEnabled", "hiddenPageDOMTimerThrottlingAutoIncreases"]
    where config.preferences.responds(to: NSSelectorFromString("_set\(key.prefix(1).uppercased())\(key.dropFirst()):")) {
      config.preferences.setValue(false, forKey: key)
    }
    let frame = NSRect(x: 0, y: 0, width: 1500, height: 950)
    _ = Page.older
    self.number = number
    web = Page(frame: frame, configuration: config)
    window = Front(contentRect: frame.offsetBy(dx: -20000, dy: -20000), styleMask: [.borderless], backing: .buffered, defer: false)
    super.init()
    web.navigationDelegate = self
    web.uiDelegate = self
    web.dragged = { [unowned self] in
      dragging = true
      say("DRAGGED", String(number))
    }
    if web.responds(to: NSSelectorFromString("_setWindowOcclusionDetectionEnabled:")) { web.setValue(false, forKey: "windowOcclusionDetectionEnabled") }
    window.appearance = NSAppearance(named: .aqua)
    // Not in steps, as a window comes and goes: on a locked screen the thread of
    // each such step is never done, and after 64 of them no page is loaded.
    window.animationBehavior = .none
    window.isReleasedWhenClosed = false
    window.contentView = web
    window.acceptsMouseMovedEvents = true
    window.orderFrontRegardless()
    window.makeFirstResponder(web)
  }

  func close() {
    files = []
    pick()
    web.navigationDelegate = nil
    web.uiDelegate = nil
    web.stopLoading()
    window.contentView = nil
    window.close()
    // Not left to the page's own end: a question that it never answers holds it, as it holds the question, and then its
    // process with all its memory (600 MB, for one that has loaded Python) would last as long as this program.
    let shut = NSSelectorFromString("_close")
    if web.responds(to: shut) { web.perform(shut) }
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

  /// The page's own drag is over: it is told so, as the system tells it, wherever it ended.
  func ended(_ at: NSPoint, _ how: NSDragOperation) {
    guard dragging else { return }
    dragging = false
    brought = nil
    let over = NSSelectorFromString("draggedImage:endedAt:operation:")
    guard web.responds(to: over) else { return }
    typealias Ended = @convention(c) (AnyObject, Selector, NSImage, NSPoint, UInt) -> Void
    unsafeBitCast(web.method(for: over), to: Ended.self)(web, over, NSImage(), window.convertPoint(toScreen: at), how.rawValue)
  }

  func told(_ id: String, _ what: String, _ p: [String]) {
    // What a hand does comes through the program's queue of events, and a step of undo ends when the next one is
    // taken from it. What is told here goes past the queue: so an empty event is put there each time.
    app.postEvent(NSEvent.otherEvent(with: .applicationDefined, location: .zero, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime,
                                     windowNumber: 0, context: nil, subtype: 0, data1: 0, data2: 0)!, atStart: false)
    switch (what, p.count) {
    case ("CLOSE", _):
      close()
      say(id)
    case ("FIRST", 1):
      let scripts = web.configuration.userContentController
      scripts.removeAllUserScripts()
      if let js = text(p[0]) { scripts.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: false)) }
      say(id)
    case ("LOAD", 1):
      loading = id
      web.load(URLRequest(url: URL(string: p[0])!, cachePolicy: .reloadIgnoringLocalCacheData))
    case ("RELOAD", _):
      loading = id
      web.reload()
    case ("STALE", _):
      web.configuration.websiteDataStore.removeData(ofTypes: [WKWebsiteDataTypeDiskCache, WKWebsiteDataTypeMemoryCache], modifiedSince: .distantPast) { say(id) }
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
      let right = p[3] == "right", at = place(p[1], p[2])
      if p[0] == "down" { down |= right ? 2 : 1 }
      if p[0] == "up" { down &= right ? ~2 : ~1 }
      // (while the page's own drag is under way, the system has the mouse, and the page gets nothing of it)
      if dragging {
        if p[0] == "up" { ended(at, []) }
        return say(id)
      }
      let kind: NSEvent.EventType = p[0] == "down" ? (right ? .rightMouseDown : .leftMouseDown) : p[0] == "up" ? (right ? .rightMouseUp : .leftMouseUp)
        : down & 1 != 0 ? .leftMouseDragged : down & 2 != 0 ? .rightMouseDragged : .mouseMoved
      let event = NSEvent.mouseEvent(with: kind, location: at, modifierFlags: held(p[5]), timestamp: ProcessInfo.processInfo.systemUptime,
                                     windowNumber: window.windowNumber, context: nil, eventNumber: 0, clickCount: kind == .mouseMoved ? 0 : Int(p[4]) ?? 0, pressure: down != 0 ? 1 : 0)!
      pressed = down
      if kind == .mouseMoved { moved(event) } else { window.sendEvent(event) }
      say(id)
    case ("WHEEL", 4):
      guard let across = Double(p[2]), let by = Double(p[3]),
            let wheel = CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 2, wheel1: Int32(-by), wheel2: Int32(-across), wheel3: 0) else { return say(id, "!no wheel") }
      // Made so it knows no window, and what it says of its place on the screen is then taken for a place in ours.
      wheel.location = CGPoint(x: Double(p[0]) ?? 0, y: NSScreen.screens[0].frame.height - (window.frame.height - (Double(p[1]) ?? 0)))
      guard let event = NSEvent(cgEvent: wheel) else { return say(id, "!no wheel") }
      web.scrollWheel(with: event)
      say(id)
    case ("KEY", 4):
      let its = text(p[2]) ?? ""
      var flags = held(p[1])
      if let c = its.unicodeScalars.first, (0xF700...0xF8FF).contains(c.value) { flags.insert(.function) }
      // (a letter with Ctrl is the control character on a keyboard, and the letter only beside it)
      var typed = its
      if flags.contains(.control), let c = its.lowercased().unicodeScalars.first, its.count == 1, ("a"..."z").contains(c) { typed = String(UnicodeScalar(c.value - 96)!) }
      let kind = p[3] == "flag" ? NSEvent.EventType.flagsChanged : p[3] == "up" ? .keyUp : .keyDown
      window.sendEvent(NSEvent.keyEvent(with: kind, location: .zero, modifierFlags: flags, timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
                                        context: nil, characters: typed, charactersIgnoringModifiers: its, isARepeat: p[3] == "again", keyCode: UInt16(p[0]) ?? 0)!)
      say(id)
    case ("PUT", 1), ("MARK", 1):
      guard let taker = (web as AnyObject) as? NSTextInputClient else { return say(id, "!takes no text") }
      let given = text(p[0]) ?? "", here = NSRange(location: NSNotFound, length: 0)
      if what == "PUT" { taker.insertText(given, replacementRange: here) } else { taker.setMarkedText(given, selectedRange: NSRange(location: (given as NSString).length, length: 0), replacementRange: here) }
      say(id)
    case ("DO", 1):
      if p[0] == "undo" || p[0] == "redo" {
        guard let m = web.undoManager, p[0] == "undo" ? m.canUndo : m.canRedo else { return say(id, "no") }
        if p[0] == "undo" { m.undo() } else { m.redo() }
        return say(id, "yes")
      }
      let command = NSSelectorFromString("\(p[0]):")
      guard ["copy", "cut", "paste", "selectAll"].contains(p[0]), web.responds(to: command) else { return say(id, "!no such command: \(p[0])") }
      web.perform(command, with: nil)
      say(id)
    case ("FILES", 1):
      files = (json(p[0]) as? [String] ?? []).map { URL(fileURLWithPath: $0) }
      if box != nil { pick() }
      say(id)
    case ("DRAG", 4):
      let at = place(p[1], p[2])
      if p[0] == "enter" || brought == nil {
        brought = Brought(json(p[3]) as? [String: Any] ?? [:], over: window, from: web)
        brought!.draggingLocation = at
        _ = web.draggingEntered(brought!)
        if p[0] == "enter" { return say(id) }
      }
      let it = brought!
      it.draggingLocation = at
      switch p[0] {
      case "leave":
        web.draggingExited(it)
        brought = nil
        say(id)
      case "drop":
        // The page says a moment after each move over it whether it takes what comes: asked again until it does.
        func drop(_ left: Int) {
          let how = web.draggingUpdated(it)
          if how.isEmpty, left > 0 { return DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) { drop(left - 1) } }
          let taken = !how.isEmpty && web.prepareForDragOperation(it) && web.performDragOperation(it)
          if !taken { web.draggingExited(it) }
          brought = nil
          ended(at, taken ? how : [])
          say(id, taken ? "ok" : "!not taken")
        }
        drop(40)
      default:
        _ = web.draggingUpdated(it)
        say(id)
      }
    case ("SAVES", 1):
      saves = p[0] == "-" ? nil : URL(fileURLWithPath: p[0], isDirectory: true)
      say(id)
    case ("SHOT", 1), ("SHOT", 6):
      let how = WKSnapshotConfiguration()
      if p.count == 6 {
        let n = p[1...].compactMap { Double($0) }
        how.rect = NSRect(x: n[0], y: n[1], width: n[2], height: n[3])
        how.snapshotWidth = NSNumber(value: n[2] * n[4] / Double(window.backingScaleFactor))
      }
      web.takeSnapshot(with: how) { image, error in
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
    case ("MEDIA", 1):
      web.mediaType = p[0] == "-" ? nil : p[0]
      say(id)
    default: say(id, "!not understood: \(what)")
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
    say("BOX", "\(number) crash")
    here("!the page's process ended")
    left("!the page's process ended")
  }

  // ── Files saved, each under a hidden name until it is whole ──

  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    decisionHandler(action.shouldPerformDownload ? (saves == nil ? .cancel : .download) : .allow)
  }

  func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }

  func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
    guard let saves else { return completionHandler(nil) }
    let part = saves.appendingPathComponent(".\(UUID().uuidString)")
    coming[ObjectIdentifier(download)] = (part, saves.appendingPathComponent(suggestedFilename))
    completionHandler(part)
  }

  func downloadDidFinish(_ download: WKDownload) {
    if let (part, whole) = coming.removeValue(forKey: ObjectIdentifier(download)) { try? FileManager.default.moveItem(at: part, to: whole) }
  }

  // ── What the browser itself would show ──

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

  @objc(_webView:runBeforeUnloadConfirmPanelWithMessage:initiatedByFrame:completionHandler:)
  func leaving(_ webView: WKWebView, _ message: String, _ frame: WKFrameInfo, _ completionHandler: @escaping (Bool) -> Void) {
    say("BOX", "\(number) beforeunload")
    completionHandler(true)
  }

  func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
    pick()
    box = completionHandler
    if files.isEmpty { say("BOX", "\(number) files") } else { pick() }
  }

  /// The box for files that is open is answered with those told of, or given up.
  func pick() {
    guard let answer = box else { return }
    box = nil
    answer(files.isEmpty ? nil : files)
    files = []
  }

  func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
    say("OPENED", "\(number) \(action.request.url?.absoluteString ?? "")")
    return nil
  }
}

// What is typed stays as it is typed, whatever this Mac makes of quotes and dashes, and nothing is said of a button the
// mouse rests on: it would be said on somebody's screen. For this program's time only. (webkit.py asks for the quotes as
// a Mac makes them with "smart" as the last word.)
let smart = CommandLine.arguments.last == "smart"
UserDefaults.standard.register(defaults: ["WebAutomaticQuoteSubstitutionEnabled": smart, "WebAutomaticDashSubstitutionEnabled": smart, "WebAutomaticTextReplacementEnabled": smart,
                                          "NSInitialToolTipDelay": 1 << 30])
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let activity = ProcessInfo.processInfo.beginActivity(options: [.userInitiated, .latencyCritical], reason: "a test")
// Any other menu, a list's for one, is shut as it opens.
NotificationCenter.default.addObserver(forName: NSMenu.didBeginTrackingNotification, object: nil, queue: nil) { note in
  guard let menu = note.object as? NSMenu else { return }
  say("MENU", menu.items.map(\.title).joined(separator: " | "))
  menu.cancelTrackingWithoutAnimation()
}
var stores: [String: WKWebsiteDataStore] = [:]
var tabs: [Tab?] = []

@MainActor func told(_ line: String) {
  let p = line.split(separator: " ", omittingEmptySubsequences: false).map(String.init)
  if p.count >= 3, p[1] == "NEW" {
    let store = stores[p[2]] ?? (p.last == "private" ? .nonPersistent() : WKWebsiteDataStore(forIdentifier: UUID(uuidString: p[2])!))
    stores[p[2]] = store
    if let to = p.first(where: { $0.hasPrefix("through=") })?.dropFirst(8).split(separator: ":"), to.count == 2, let port = NWEndpoint.Port(String(to[1])) {
      store.proxyConfigurations = [ProxyConfiguration(httpCONNECTProxy: .hostPort(host: NWEndpoint.Host(String(to[0])), port: port))]
    }
    tabs.append(Tab(tabs.count, store))
    return say(p[0], String(tabs.count - 1))
  }
  if p.count == 3, p[1] == "EMPTY" {
    guard let store = stores.removeValue(forKey: p[2]) else { return say(p[0]) }
    return store.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast) { say(p[0]) }
  }
  guard p.count >= 3, let n = Int(p[2]), tabs.indices.contains(n), let tab = tabs[n] else { return say(p[0], "!no such page") }
  tab.told(p[0], p[1], Array(p.dropFirst(3)))
  if p[1] == "CLOSE" { tabs[n] = nil }
}

if CommandLine.arguments.count > 2, CommandLine.arguments[1] == "forget" {
  // (the engine is not ready for this before something of it has been made)
  let some = WKWebsiteDataStore.nonPersistent()
  var left = CommandLine.arguments.dropFirst(2).compactMap { UUID(uuidString: $0) }
  func next() {
    guard let one = left.popLast() else { exit(withExtendedLifetime(some) { 0 }) }
    WKWebsiteDataStore.remove(forIdentifier: one) { error in
      if error != nil { exit(1) }
      next()
    }
  }
  next()
} else {
  // What stdin says, off the main thread; the pages are asked on it.
  Thread.detachNewThread {
    while let line = readLine() { DispatchQueue.main.async { told(line) } }
    exit(0)
  }
}
app.run()
