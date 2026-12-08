// A phone in Safari's engine, for test-webkit.py: a WKWebView (no window on
// any screen) loads a phone's address of cyklar.html and runs a script in the
// page (autoplay.js) that plays by itself. What the script says comes out on
// stdout as LOG lines, as it happens; at the end RESULT <what it gave back>,
// and a snapshot of the screen as a PNG.
//
//   swiftc -O webkit-phone.swift -o <somewhere>/webkit-phone
//   webkit-phone URL SCRIPT.js OUT.png [WIDTHxHEIGHT]
import Cocoa
import WebKit

setvbuf(stdout, nil, _IOLBF, 0)

let argv = Array(CommandLine.arguments.dropFirst())
guard argv.count >= 3 else {
  print("usage: webkit-phone URL SCRIPT.js OUT.png [WxH]")
  exit(64)
}
let url = URL(string: argv[0])!
let script = try! String(contentsOfFile: argv[1], encoding: .utf8)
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
    config.mediaTypesRequiringUserActionForPlayback = .all
    let prefs = config.preferences
    // a page with no window on a screen is not to be slowed down
    for key in ["pageVisibilityBasedProcessSuppressionEnabled", "hiddenPageDOMTimerThrottlingEnabled", "hiddenPageDOMTimerThrottlingAutoIncreases"] {
      let sel = NSSelectorFromString("_set" + key.prefix(1).uppercased() + String(key.dropFirst()) + ":")
      if prefs.responds(to: sel) { prefs.setValue(false, forKey: key) }
    }
    if prefs.responds(to: NSSelectorFromString("_setPeerConnectionEnabled:")) { prefs.setValue(true, forKey: "peerConnectionEnabled") }
    config.userContentController.add(self, contentWorld: .page, name: "log")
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
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { self.run() }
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
      self.web.takeSnapshot(with: WKSnapshotConfiguration()) { img, _ in
        if let img, let tiff = img.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff),
           let png = rep.representation(using: .png, properties: [:]) {
          try? png.write(to: URL(fileURLWithPath: outPNG))
        }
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
