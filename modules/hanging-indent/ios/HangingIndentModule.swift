import ExpoModulesCore

public class HangingIndentModule: Module {
  public func definition() -> ModuleDefinition {
    Name("HangingIndent")

    View(HangingIndentView.self) {
      Events("onTextHeightChange")

      Prop("markers") { (view: HangingIndentView, markers: [String]) in
        view.markers = markers
      }
    }
  }
}
