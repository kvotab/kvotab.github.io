// A page in Safari's engine, for test-webkit.py: a WKWebView in a window that
// is on no screen, with storage of its own that is gone with it. A script is
// run in every page before the page's own (the stand-ins of driver.py, so that
// nothing reaches the clipboard, the printer or a folder). It then does what
// it is told on stdin, a line each, and says so on stdout:
//
//   LOAD <url>                                        LOADED, or FAIL <why>
//   EVAL <id> <base64: the body of an async function> VALUE <id> <the text it gave back>, or VALUE <id> !<the error>
//   SIZE <width>x<height>                             SIZED
//   SHOT <path of the PNG to write>                   SHOT
//   PRINT <path of the PDF to write>                  PRINTED true, or false: to that file, with no panel and no printer
//   QUIT
//
//   swiftc -O webkit-page.swift -o <somewhere>/webkit-page
//   webkit-page FIRST.js WIDTHxHEIGHT [dark]
import Cocoa
import WebKit

setvbuf(stdout, nil, _IOLBF, 0)

let argv = Array(CommandLine.arguments.dropFirst())
guard argv.count >= 2 else {
  print("usage: webkit-page FIRST.js WIDTHxHEIGHT [dark]")
  exit(64)
}
let first = try! String(contentsOfFile: argv[0], encoding: .utf8)

func size(_ s: String) -> NSSize {
  let p = s.split(separator: "x").compactMap { Double($0) }
  return NSSize(width: p[0], height: p[1])
}

final class Tab: NSObject, WKNavigationDelegate {
  var web: WKWebView!
  var window: NSWindow!

  func start() {
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    config.applicationNameForUserAgent = "Version/26.0 Safari/605.1.15"
    config.userContentController.addUserScript(WKUserScript(source: first, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    // A page that is on no screen is not to be slowed down for it.
    let prefs = config.preferences
    for key in ["pageVisibilityBasedProcessSuppressionEnabled", "hiddenPageDOMTimerThrottlingEnabled", "hiddenPageDOMTimerThrottlingAutoIncreases"] {
      let set = NSSelectorFromString("_set" + key.prefix(1).uppercased() + String(key.dropFirst()) + ":")
      if prefs.responds(to: set) { prefs.setValue(false, forKey: key) }
    }
    let frame = NSRect(origin: .zero, size: size(argv[1]))
    web = WKWebView(frame: frame, configuration: config)
    web.navigationDelegate = self
    if web.responds(to: NSSelectorFromString("_setWindowOcclusionDetectionEnabled:")) { web.setValue(false, forKey: "windowOcclusionDetectionEnabled") }
    window = NSWindow(contentRect: NSRect(origin: NSPoint(x: -20000, y: -20000), size: frame.size), styleMask: [.borderless], backing: .buffered, defer: false)
    window.appearance = NSAppearance(named: argv.dropFirst(2).contains("dark") ? .darkAqua : .aqua)
    window.contentView = web
    window.orderFrontRegardless()
    print("READY")
    Thread.detachNewThread { self.listen() }
  }

  // What stdin says, off the main thread; the page is asked on it.
  func listen() {
    while let line = readLine(strippingNewline: true), line != "QUIT" {
      let part = line.split(separator: " ", maxSplits: 1).map(String.init)
      guard part.count == 2 else { continue }
      DispatchQueue.main.async { self.told(part[0], part[1]) }
    }
    exit(0)
  }

  func told(_ what: String, _ rest: String) {
    switch what {
    case "LOAD":
      web.load(URLRequest(url: URL(string: rest)!))
    case "SIZE":
      window.setContentSize(size(rest))
      print("SIZED")
    case "SHOT":
      web.takeSnapshot(with: WKSnapshotConfiguration()) { image, _ in
        if let tiff = image?.tiffRepresentation, let png = NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:]) {
          try? png.write(to: URL(fileURLWithPath: rest))
        }
        print("SHOT")
      }
    case "PRINT":
      let info = NSPrintInfo()
      info.jobDisposition = .save
      info.dictionary()[NSPrintInfo.AttributeKey.jobSavingURL] = URL(fileURLWithPath: rest)
      info.paperSize = NSSize(width: 595, height: 842)
      let job = web.printOperation(with: info)
      job.showsPrintPanel = false
      job.showsProgressPanel = false
      job.view?.frame = NSRect(origin: .zero, size: info.paperSize)
      job.runModal(for: window, delegate: self, didRun: #selector(printed(_:success:info:)), contextInfo: nil)
    case "EVAL":
      let part = rest.split(separator: " ", maxSplits: 1).map(String.init)
      guard part.count == 2, let data = Data(base64Encoded: part[1]), let js = String(data: data, encoding: .utf8) else { return }
      web.callAsyncJavaScript(js, arguments: [:], in: nil, in: .page) { result in
        switch result {
        case .success(let v): print("VALUE \(part[0]) \(v as? String ?? "null")")
        case .failure(let e):
          let why = (e as NSError).userInfo["WKJavaScriptExceptionMessage"] as? String ?? String(describing: e)
          print("VALUE \(part[0]) !\(why.replacingOccurrences(of: "\n", with: " "))")
        }
      }
    default: break
    }
  }

  @objc func printed(_ job: NSPrintOperation, success: Bool, info: UnsafeMutableRawPointer?) { print("PRINTED \(success)") }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { print("LOADED") }
  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { print("FAIL \(error.localizedDescription)") }
  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { print("FAIL \(error.localizedDescription)") }
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { print("FAIL the page’s process has gone") }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let activity = ProcessInfo.processInfo.beginActivity(options: [.userInitiated, .latencyCritical], reason: "a test")
let tab = Tab()
tab.start()
app.run()
