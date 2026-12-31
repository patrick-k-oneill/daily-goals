import ExpoModulesCore

public class TextPointerModule: Module {
  public func definition() -> ModuleDefinition {
    Name("TextPointer")

    View(TextPointerView.self) {
      Prop("beamLength") { (view: TextPointerView, beamLength: Double) in
        view.beamLength = beamLength
      }
    }
  }
}
