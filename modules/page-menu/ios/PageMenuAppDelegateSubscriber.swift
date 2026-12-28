import ExpoModulesCore
import UIKit

public class PageMenuAppDelegateSubscriber: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    PageMenu.shared.install(on: application.delegate)
    return true
  }
}
