import ExpoModulesCore
import UIKit

final class TextPointerView: ExpoView, UIPointerInteractionDelegate {
  var beamLength: CGFloat = 0

  private lazy var pointer = UIPointerInteraction(delegate: self)

  override func didMoveToSuperview() {
    super.didMoveToSuperview()
    pointer.view?.removeInteraction(pointer)
    superview?.addInteraction(pointer)
  }

  func pointerInteraction(
    _ interaction: UIPointerInteraction, styleFor region: UIPointerRegion
  ) -> UIPointerStyle? {
    UIPointerStyle(shape: .verticalBeam(length: beamLength), constrainedAxes: .vertical)
  }
}
