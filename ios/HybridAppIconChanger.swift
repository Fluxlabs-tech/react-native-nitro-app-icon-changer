import Foundation
import NitroModules
import UIKit

/// The launcher icon, through UIApplication's alternate icons.
///
/// The alternate icons are the CFBundleAlternateIcons that actool writes into the
/// built Info.plist from the app target's ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES,
/// which the config plugin sets. UIApplication is main-thread only and Nitro calls in on
/// the JS thread, so each method reads it on the main queue and settles a promise there.
class HybridAppIconChanger: HybridAppIconChangerSpec {
  private static let defaultIcon = "Default"

  func getIcons() throws -> Promise<[String]> {
    return onMain {
      let icons = Self.alternateIcons()
      // False for an iPhone-only app on an iPad, which runs it without its alternate icons.
      guard UIApplication.shared.supportsAlternateIcons, !icons.isEmpty else { return [] }
      return [Self.defaultIcon] + icons
    }
  }

  func getIcon() throws -> Promise<String> {
    return onMain { UIApplication.shared.alternateIconName ?? Self.defaultIcon }
  }

  func setIcon(name: String) throws -> Promise<Bool> {
    let promise = Promise<Bool>()
    DispatchQueue.main.async {
      let application = UIApplication.shared
      let current = application.alternateIconName ?? Self.defaultIcon
      guard application.supportsAlternateIcons,
            name == Self.defaultIcon || Self.alternateIcons().contains(name),
            name != current
      else {
        promise.resolve(withResult: false)
        return
      }
      // iOS shows its alert, and calls back once the user dismisses it.
      application.setAlternateIconName(name == Self.defaultIcon ? nil : name) { error in
        if let error {
          promise.reject(withError: error)
        } else {
          promise.resolve(withResult: true)
        }
      }
    }
    return promise
  }

  /// The alternate icons' names, in alphabetical order.
  private static func alternateIcons() -> [String] {
    let info = Bundle.main.infoDictionary
    let icons = (info?["CFBundleIcons"] ?? info?["CFBundleIcons~ipad"]) as? [String: Any]
    let alternates = icons?["CFBundleAlternateIcons"] as? [String: Any]
    return alternates?.keys.sorted() ?? []
  }

  private func onMain<T>(_ read: @escaping () -> T) -> Promise<T> {
    let promise = Promise<T>()
    DispatchQueue.main.async { promise.resolve(withResult: read()) }
    return promise
  }
}
