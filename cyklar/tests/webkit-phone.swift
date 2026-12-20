// A phone in Safari's engine, for test-webkit.py: a WKWebView (no window on
// any screen) loads a phone's address of cyklar.html and runs a script in the
// page (autoplay.js) that plays by itself. What the script says comes out on
// stdout as LOG lines, as it happens; at the end RESULT <what it gave back>,
// and a snapshot of the screen as a PNG.
//
// With - for the script it runs none and does what it is told on stdin, a
// line each, until QUIT:
//   EVAL <id> <base64 of the body of an async function>   -> VALUE <id> <what it gave back>
//   SHOT                                                  -> the snapshot, then SHOT
// (an error in the page comes back as VALUE <id> !<the error>).
//
// Before the page's own scripts run it is told which relay the site has
// (window.__kvotRelay): none, so that no test talks to a real one, unless
// the environment's KVOT_RELAY names one (the tests' own).
//
//   swiftc -O webkit-phone.swift -o <somewhere>/webkit-phone
//   webkit-phone URL SCRIPT.js|- OUT.png [WIDTHxHEIGHT]
import Cocoa
import WebKit

setvbuf(stdout, nil, _IOLBF, 0)

let argv = Array(CommandLine.arguments.dropFirst())
guard argv.count >= 3 else {
  print("usage: webkit-phone URL SCRIPT.js OUT.png [WxH]")
  exit(64)
}
let url = URL(string: argv[0])!
let driven = argv[1] == "-"
let script = driven ? "" : try! String(contentsOfFile: argv[1], encoding: .utf8)
let outPNG = argv[2]
var width: CGFloat = 390
var height: CGFloat = 664
if argv.count > 3 {
  let p = argv[3].split(separator: "x")
  width = CGFloat(Double(p[0])!)
  height = CGFloat(Double(p[1])!)
}

final class Phone: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
  var web: WKWebView!
  var window: NSWindow!
  var started = false

  func start() {
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    // a picture may play by itself (the stand-in for a camera, in the tests); nothing with sound may
    config.mediaTypesRequiringUserActionForPlayback = .audio
    let prefs = config.preferences
    // a page with no window on a screen is not to be slowed down
    for key in ["pageVisibilityBasedProcessSuppressionEnabled", "hiddenPageDOMTimerThrottlingEnabled", "hiddenPageDOMTimerThrottlingAutoIncreases"] {
      let sel = NSSelectorFromString("_set" + key.prefix(1).uppercased() + String(key.dropFirst()) + ":")
      if prefs.responds(to: sel) { prefs.setValue(false, forKey: key) }
    }
    if prefs.responds(to: NSSelectorFromString("_setPeerConnectionEnabled:")) { prefs.setValue(true, forKey: "peerConnectionEnabled") }
    config.userContentController.add(self, contentWorld: .page, name: "log")
    let relay = ProcessInfo.processInfo.environment["KVOT_RELAY"] ?? ""
    let quoted = String(data: try! JSONSerialization.data(withJSONObject: [relay]), encoding: .utf8)!
    config.userContentController.addUserScript(WKUserScript(source: "window.__kvotRelay = \(quoted)[0];", injectionTime: .atDocumentStart, forMainFrameOnly: true))
    web = WKWebView(frame: NSRect(x: 0, y: 0, width: width, height: height), configuration: config)
    web.customUserAgent = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1"
    web.navigationDelegate = self
    if web.responds(to: NSSelectorFromString("_setWindowOcclusionDetectionEnabled:")) { web.setValue(false, forKey: "windowOcclusionDetectionEnabled") }
    window = NSWindow(contentRect: NSRect(x: -20000, y: -20000, width: width, height: height), styleMask: [.borderless], backing: .buffered, defer: false)
    window.contentView = web
    window.orderFrontRegardless()
    print("LOAD \(url.absoluteString.prefix(80))")
    web.load(URLRequest(url: url))
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    guard !started else { return }
    started = true
    if driven {
      print("READY")
      listen()
    } else {
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { self.run() }
    }
  }

  // What stdin says, a line at a time, off the main thread; the page is asked on it.
  func listen() {
    Thread.detachNewThread {
      while let line = readLine(strippingNewline: true) {
        if line == "QUIT" { print("DONE"); exit(0) }
        if line == "SHOT" {
          DispatchQueue.main.async { self.snapshot { print("SHOT") } }
          continue
        }
        let part = line.split(separator: " ", maxSplits: 2).map(String.init)
        guard part.count == 3, part[0] == "EVAL", let data = Data(base64Encoded: part[2]), let js = String(data: data, encoding: .utf8) else { continue }
        DispatchQueue.main.async { self.eval(part[1], js) }
      }
      exit(0)   // the test has gone
    }
  }

  func eval(_ id: String, _ js: String) {
    web.callAsyncJavaScript(js, arguments: [:], in: nil, in: .page) { result in
      switch result {
      case .failure(let e): print("VALUE \(id) !\(String(describing: e).replacingOccurrences(of: "\n", with: " "))")
      case .success(let v): print("VALUE \(id) \(v as? String ?? "null")")
      }
    }
  }

  func snapshot(_ then: @escaping () -> Void) {
    web.takeSnapshot(with: WKSnapshotConfiguration()) { img, _ in
      if let img, let tiff = img.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff),
         let png = rep.representation(using: .png, properties: [:]) {
        try? png.write(to: URL(fileURLWithPath: outPNG))
      }
      then()
    }
  }

  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
    print("FAIL \(error.localizedDescription)")
    exit(3)
  }

  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
    print("FAIL \(error.localizedDescription)")
    exit(3)
  }

  func run() {
    web.callAsyncJavaScript(script, arguments: [:], in: nil, in: .page) { result in
      switch result {
      case .failure(let e): print("RESULT {\"jsError\": \"\(String(describing: e).replacingOccurrences(of: "\"", with: "'"))\"}")
      case .success(let v): print("RESULT \(v as? String ?? String(describing: v))")
      }
      self.snapshot {
        print("DONE")
        exit(0)
      }
    }
  }

  func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
    print("LOG \(m.body)")
  }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
ProcessInfo.processInfo.beginActivity(options: [.userInitiated, .latencyCritical], reason: "a test")
let phone = Phone()
phone.start()
DispatchQueue.main.asyncAfter(deadline: .now() + 400) { print("TIMEOUT"); exit(2) }
app.run()
