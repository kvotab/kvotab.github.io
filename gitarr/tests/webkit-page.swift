// A page in Safari's engine, for test-webkit.py: a WKWebView in a window off
// every screen, which does what it is told on stdin, a line each:
//   EVAL <id> <base64 of the body of an async function>   -> VALUE <id> <the string it gave back>
//   SIZE <width> <height>                                 -> SIZE, once the window has it
//   SHOT <path>                                           -> a picture of the page there, then SHOT
//   QUIT
// (an error comes back as VALUE <id> !<the error>). READY says that the first
// page is there. What the page posts to its handler `test` comes out at once,
// as a line SAID <it>.
//
// START.js runs in every page before any script of the page's own, however
// the page is come to. It is how the test sees to it that no sound is made and
// that no microphone is asked for.
//
//   swiftc -O webkit-page.swift -o <somewhere>/webkit-page
//   webkit-page URL START.js
import Cocoa
import WebKit

setvbuf(stdout, nil, _IOLBF, 0)

let argv = Array(CommandLine.arguments.dropFirst())
guard argv.count == 2, let url = URL(string: argv[0]), let start = try? String(contentsOfFile: argv[1], encoding: .utf8) else {
  print("usage: webkit-page URL START.js")
  exit(64)
}

// A page has its focus, and shows it, only in the window that the keyboard is
// at. This one says that it is that window, and takes the keyboard from nobody.
final class Front: NSWindow {
  override var isKeyWindow: Bool { true }
}

final class Safari: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
  let web: WKWebView
  let window: Front
  var ready = false
  var asked = Set<String>()   // the questions not answered yet

  init(_ url: URL, _ start: String) {
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    // A page with no window on a screen is not to be slowed down.
    for key in ["pageVisibilityBasedProcessSuppressionEnabled", "hiddenPageDOMTimerThrottlingEnabled", "hiddenPageDOMTimerThrottlingAutoIncreases"]
    where config.preferences.responds(to: NSSelectorFromString("_set\(key.prefix(1).uppercased())\(key.dropFirst()):")) {
      config.preferences.setValue(false, forKey: key)
    }
    config.userContentController.addUserScript(WKUserScript(source: start, injectionTime: .atDocumentStart, forMainFrameOnly: false))
    let size = NSRect(x: 0, y: 0, width: 1400, height: 900)
    web = WKWebView(frame: size, configuration: config)
    window = Front(contentRect: size.offsetBy(dx: -20000, dy: -20000), styleMask: [.borderless], backing: .buffered, defer: false)
    super.init()
    config.userContentController.add(self, contentWorld: .page, name: "test")
    web.navigationDelegate = self
    if web.responds(to: NSSelectorFromString("_setWindowOcclusionDetectionEnabled:")) { web.setValue(false, forKey: "windowOcclusionDetectionEnabled") }
    window.contentView = web
    window.orderFrontRegardless()
    window.makeFirstResponder(web)
    web.load(URLRequest(url: url))
  }

  // What stdin says, off the main thread; the page is asked on it.
  func listen() {
    Thread.detachNewThread {
      while let line = readLine(), line != "QUIT" {
        let part = line.split(separator: " ", maxSplits: 2).map(String.init)
        if part.count == 2, part[0] == "SHOT" {
          DispatchQueue.main.async { self.shot(part[1]) }
        } else if part.count == 3, part[0] == "SIZE", let w = Double(part[1]), let h = Double(part[2]) {
          DispatchQueue.main.async {
            self.window.setFrame(NSRect(x: -20000, y: -20000, width: w, height: h), display: true)
            print("SIZE")
          }
        } else if part.count == 3, part[0] == "EVAL", let data = Data(base64Encoded: part[2]), let js = String(data: data, encoding: .utf8) {
          DispatchQueue.main.async { self.eval(part[1], js) }
        }
      }
      exit(0)   // told to, or the test has gone
    }
  }

  func eval(_ id: String, _ js: String) {
    asked.insert(id)
    web.callAsyncJavaScript(js, arguments: [:], in: nil, in: .page) { result in
      guard self.asked.remove(id) != nil else { return }
      switch result {
      case .failure(let e):
        let why = (e as NSError).userInfo["WKJavaScriptExceptionMessage"] as? String ?? String(describing: e)
        print("VALUE \(id) !\(why.replacingOccurrences(of: "\n", with: " "))")
      case .success(let v): print("VALUE \(id) \(v as? String ?? "null")")
      }
    }
  }

  func shot(_ path: String) {
    web.takeSnapshot(with: WKSnapshotConfiguration()) { image, _ in
      if let tiff = image?.tiffRepresentation, let png = NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:]) {
        try? png.write(to: URL(fileURLWithPath: path))
      }
      print("SHOT")
    }
  }

  // A question put to a page just as it is left may never be answered.
  func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
    for id in asked { print("VALUE \(id) !the page was left") }
    asked.removeAll()
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    if !ready {
      ready = true
      print("READY")
      listen()
    }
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
ProcessInfo.processInfo.beginActivity(options: [.userInitiated, .latencyCritical], reason: "a test")
let safari = Safari(url, start)
DispatchQueue.main.asyncAfter(deadline: .now() + 1800) { print("SAID half an hour has gone"); exit(2) }
app.run()
