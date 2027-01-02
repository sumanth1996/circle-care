import ExpoModulesCore
import LocalAuthentication

/// CC-99: asks the iPhone for its passcode on its own, for someone Face ID doesn't know or who turned it off.
/// The iPhone draws the keypad and checks the code; the app only hears whether it was right.
public class CircleCarePhoneModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CircleCarePhone")

    Function("uncover") {
      DispatchQueue.main.async { NotificationCenter.default.post(name: CoverSubscriber.uncover, object: nil) }
    }

    AsyncFunction("askPasscode") { (reason: String, promise: Promise) in
      let context = LAContext()
      guard let access = SecAccessControlCreateWithFlags(nil, kSecAttrAccessibleWhenUnlockedThisDeviceOnly, .devicePasscode, nil) else {
        promise.resolve("not_available")
        return
      }
      context.evaluateAccessControl(access, operation: .useItem, localizedReason: reason) { success, error in
        promise.resolve(success ? nil : Self.name(of: error))
      }
    }
  }

  /// The same words expo-local-authentication uses, so the app reads one set of answers.
  private static func name(of error: Error?) -> String {
    switch (error as? LAError)?.code {
    case .userCancel: return "user_cancel"
    case .appCancel: return "app_cancel"
    case .systemCancel: return "system_cancel"
    case .passcodeNotSet: return "passcode_not_set"
    case .invalidContext: return "invalid_context"
    default: return "authentication_failed"
    }
  }
}
