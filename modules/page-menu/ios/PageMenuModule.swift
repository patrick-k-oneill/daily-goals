import ExpoModulesCore

public class PageMenuModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PageMenu")
    Events("command")

    OnStartObserving {
      PageMenu.shared.onCommand = { [weak self] command in
        self?.sendEvent("command", ["command": command.rawValue])
      }
    }

    OnStopObserving {
      PageMenu.shared.onCommand = nil
    }

    Function("isSupported") { () -> Bool in
      PageMenu.isSupported
    }

    Function("setCanTurnForward") { (canTurnForward: Bool) in
      DispatchQueue.main.async {
        PageMenu.shared.setCanTurnForward(canTurnForward)
      }
    }
  }
}
