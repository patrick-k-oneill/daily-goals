import ObjectiveC
import UIKit

enum PageCommand: String, CaseIterable {
  case newGoal
  case today
  case previousDay
  case nextDay

  var action: Selector {
    switch self {
    case .newGoal: Selector(("dailyGoalsNewGoal:"))
    case .today: Selector(("dailyGoalsToday:"))
    case .previousDay: Selector(("dailyGoalsPreviousDay:"))
    case .nextDay: Selector(("dailyGoalsNextDay:"))
    }
  }
}

final class PageMenu {
  static let shared = PageMenu()
  static let isSupported =
    ProcessInfo.processInfo.isiOSAppOnMac || ProcessInfo.processInfo.isMacCatalystApp
    || UIDevice.current.userInterfaceIdiom == .pad

  var onCommand: ((PageCommand) -> Void)?

  private var canTurnForward = false
  private var isInstalled = false

  func install(on appDelegate: UIApplicationDelegate?) {
    guard PageMenu.isSupported, !isInstalled,
      let appDelegate, let appDelegateClass = object_getClass(appDelegate)
    else { return }
    isInstalled = true
    for command in PageCommand.allCases {
      addAction(sending: command, to: appDelegateClass)
    }
    extendBuildMenu(of: appDelegateClass)
    UIMenuSystem.main.setNeedsRebuild()
  }

  func setCanTurnForward(_ canTurnForward: Bool) {
    guard canTurnForward != self.canTurnForward else { return }
    self.canTurnForward = canTurnForward
    UIMenuSystem.main.setNeedsRebuild()
  }

  private func build(with builder: UIMenuBuilder) {
    guard builder.system == .main else { return }
    let newGoal = inline([keyCommand("New Goal", .newGoal, input: "n", modifierFlags: .command)])
    if builder.menu(for: .newScene) != nil {
      builder.replace(menu: .newScene, with: newGoal)
    } else if builder.menu(for: .file) != nil {
      builder.insertChild(newGoal, atStartOfMenu: .file)
    }
    builder.remove(menu: .format)
    guard builder.menu(for: .view) != nil else { return }
    let forward: UIMenuElement.Attributes = canTurnForward ? [] : .disabled
    let turns = inline([
      keyCommand("Go to Today", .today, input: "t", modifierFlags: .command, attributes: forward),
      keyCommand("Previous Day", .previousDay, input: UIKeyCommand.inputLeftArrow),
      keyCommand("Next Day", .nextDay, input: UIKeyCommand.inputRightArrow, attributes: forward),
    ])
    builder.insertChild(turns, atStartOfMenu: .view)
  }

  private func inline(_ children: [UIMenuElement]) -> UIMenu {
    UIMenu(title: "", options: .displayInline, children: children)
  }

  private func keyCommand(
    _ title: String,
    _ command: PageCommand,
    input: String,
    modifierFlags: UIKeyModifierFlags = [],
    attributes: UIMenuElement.Attributes = []
  ) -> UIKeyCommand {
    UIKeyCommand(
      title: title,
      action: command.action,
      input: input,
      modifierFlags: modifierFlags,
      attributes: attributes
    )
  }

  private func addAction(sending command: PageCommand, to appDelegateClass: AnyClass) {
    let send: @convention(block) (AnyObject, AnyObject?) -> Void = { [weak self] _, _ in
      self?.onCommand?(command)
    }
    class_addMethod(appDelegateClass, command.action, imp_implementationWithBlock(send), "v@:@")
  }

  private func extendBuildMenu(of appDelegateClass: AnyClass) {
    typealias BuildMenu = @convention(c) (AnyObject, Selector, UIMenuBuilder) -> Void
    let buildMenu = #selector(UIResponder.buildMenu(with:))
    guard let current = class_getInstanceMethod(appDelegateClass, buildMenu) else { return }
    let original = unsafeBitCast(method_getImplementation(current), to: BuildMenu.self)
    let extended: @convention(block) (AnyObject, UIMenuBuilder) -> Void = {
      [weak self] appDelegate, builder in
      original(appDelegate, buildMenu, builder)
      self?.build(with: builder)
    }
    let implementation = imp_implementationWithBlock(extended)
    let isAdded = class_addMethod(
      appDelegateClass, buildMenu, implementation, method_getTypeEncoding(current))
    if !isAdded {
      method_setImplementation(current, implementation)
    }
  }
}
