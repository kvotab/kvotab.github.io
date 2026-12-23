// What Safari's engine prints of a page, for test-webkit.py: a WKWebView (no
// window on any screen) loads the page, runs a script in it (the body of an
// async function) and prints it on A4 to a file, with no panel and no
// printer. The Safari app has a header and a footer on each paper: here there
// is room for them, as many points high as one asks for, and nothing in it.
//
//   swiftc -O webkit-paper.swift -o <somewhere>/webkit-paper
//   webkit-paper URL SCRIPT.js OUT.pdf [POINTS]
import Cocoa
import WebKit

setvbuf(stdout, nil, _IOLBF, 0)

let argv = Array(CommandLine.arguments.dropFirst())
guard argv.count >= 3 else {
  print("usage: webkit-paper URL SCRIPT.js OUT.pdf [POINTS]")
  exit(64)
}
let script = try! String(contentsOfFile: argv[1], encoding: .utf8)
let band = argv.count > 3 ? CGFloat(Double(argv[3])!) : 0

func stop(_ why: String, _ code: Int32) -> Never { print(why); exit(code) }

final class Paper: NSObject, WKNavigationDelegate, WKUIDelegate {
  var web: WKWebView!
  var window: NSWindow!
  var begun = false

  func start() {
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    config.mediaTypesRequiringUserActionForPlayback = .all
    let size = NSRect(x: 0, y: 0, width: 1200, height: 800)
    web = WKWebView(frame: size, configuration: config)
    web.navigationDelegate = self
    web.uiDelegate = self
    window = NSWindow(contentRect: size.offsetBy(dx: -20000, dy: -20000), styleMask: [.borderless], backing: .buffered, defer: false)
    window.contentView = web
    window.orderFrontRegardless()
    web.load(URLRequest(url: URL(string: argv[0])!))
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    guard !begun else { return }
    begun = true
    web.callAsyncJavaScript(script, arguments: [:], in: nil, in: .page) { result in
      if case .failure(let e) = result { stop("FAIL \((e as NSError).userInfo["WKJavaScriptExceptionMessage"] ?? e)", 3) }
      self.toPaper()
    }
  }

  func toPaper() {
    let info = NSPrintInfo()
    info.jobDisposition = .save
    info.dictionary()[NSPrintInfo.AttributeKey.jobSavingURL] = URL(fileURLWithPath: argv[2])
    info.paperSize = NSSize(width: 595.28, height: 841.89)
    // the page's own margins are what counts then
    info.leftMargin = 0; info.rightMargin = 0; info.topMargin = 0; info.bottomMargin = 0
    let job = web.printOperation(with: info)
    job.showsPrintPanel = false
    job.showsProgressPanel = false
    job.view?.frame = NSRect(origin: .zero, size: info.paperSize)
    job.runModal(for: window, delegate: self, didRun: #selector(printed(_:success:info:)), contextInfo: nil)
  }

  @objc func printed(_ job: NSPrintOperation, success: Bool, info: UnsafeMutableRawPointer?) { stop("PRINTED \(success)", success ? 0 : 4) }

  // what the engine asks an app like Safari for
  @objc(_webViewHeaderHeight:) func header(_ webView: WKWebView) -> CGFloat { band }
  @objc(_webViewFooterHeight:) func footer(_ webView: WKWebView) -> CGFloat { band }

  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { stop("FAIL \(error.localizedDescription)", 3) }
  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { stop("FAIL \(error.localizedDescription)", 3) }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let paper = Paper()
paper.start()
DispatchQueue.main.asyncAfter(deadline: .now() + 120) { stop("TIMEOUT", 2) }
app.run()
