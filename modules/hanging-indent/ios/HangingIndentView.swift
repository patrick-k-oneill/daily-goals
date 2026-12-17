import CoreText
import ExpoModulesCore
import UIKit

final class HangingIndentView: ExpoView, NSTextContentStorageDelegate {
  let onTextHeightChange = EventDispatcher()

  var markers: [String] = [] {
    didSet { redrawText() }
  }

  private weak var textView: UITextView?
  private var textObserver: NSObjectProtocol?
  private var reportedHeight: CGFloat = 0
  private var isReportScheduled = false

  deinit {
    stopObservingText()
  }

  override func mountChildComponentView(_ childComponentView: UIView, index: Int) {
    super.mountChildComponentView(childComponentView, index: index)
    if let textView = HangingIndentView.textView(in: childComponentView) {
      attach(to: textView)
    }
  }

  override func unmountChildComponentView(_ childComponentView: UIView, index: Int) {
    if let textView, textView.isDescendant(of: childComponentView) {
      detach()
    }
    super.unmountChildComponentView(childComponentView, index: index)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    scheduleHeightReport()
  }

  func textContentStorage(
    _ textContentStorage: NSTextContentStorage, textParagraphWith range: NSRange
  ) -> NSTextParagraph? {
    guard let text = textContentStorage.textStorage?.attributedSubstring(from: range),
      let marker = markers.first(where: { text.string.hasPrefix($0) })
    else { return nil }

    let inheritedStyle = text.attribute(.paragraphStyle, at: 0, effectiveRange: nil)
    let style = NSMutableParagraphStyle()
    style.setParagraphStyle(inheritedStyle as? NSParagraphStyle ?? .default)
    style.headIndent = width(of: marker, in: text)

    let indented = NSMutableAttributedString(attributedString: text)
    indented.addAttribute(
      .paragraphStyle, value: style, range: NSRange(location: 0, length: indented.length))
    return NSTextParagraph(attributedString: indented)
  }

  private static func textView(in view: UIView) -> UITextView? {
    if let textView = view as? UITextView { return textView }
    return view.subviews.lazy.compactMap { textView(in: $0) }.first
  }

  private var contentStorage: NSTextContentStorage? {
    textView?.textLayoutManager?.textContentManager as? NSTextContentStorage
  }

  private func attach(to textView: UITextView) {
    detach()
    self.textView = textView
    contentStorage?.delegate = self
    textObserver = NotificationCenter.default.addObserver(
      forName: NSTextStorage.didProcessEditingNotification, object: textView.textStorage,
      queue: nil
    ) { [weak self] _ in
      self?.scheduleHeightReport()
    }
    redrawText()
  }

  private func detach() {
    stopObservingText()
    if contentStorage?.delegate === self {
      contentStorage?.delegate = nil
    }
    textView = nil
  }

  private func stopObservingText() {
    textObserver.map(NotificationCenter.default.removeObserver)
    textObserver = nil
  }

  private func redrawText() {
    guard let contentStorage, let textStorage = contentStorage.textStorage else { return }
    contentStorage.performEditingTransaction {
      textStorage.edited(
        .editedAttributes, range: NSRange(location: 0, length: textStorage.length),
        changeInLength: 0)
    }
  }

  private func width(of marker: String, in text: NSAttributedString) -> CGFloat {
    let range = NSRange(location: 0, length: (marker as NSString).length)
    let line = CTLineCreateWithAttributedString(text.attributedSubstring(from: range))
    return CTLineGetTypographicBounds(line, nil, nil, nil)
  }

  private func scheduleHeightReport() {
    guard !isReportScheduled else { return }
    isReportScheduled = true
    DispatchQueue.main.async { [weak self] in
      self?.isReportScheduled = false
      self?.reportHeight()
    }
  }

  private func reportHeight() {
    guard let textView, textView.bounds.width > 0 else { return }
    let fitting = CGSize(width: textView.bounds.width, height: .greatestFiniteMagnitude)
    let height = textView.sizeThatFits(fitting).height
    guard height != reportedHeight else { return }
    reportedHeight = height
    onTextHeightChange(["height": height])
  }
}
