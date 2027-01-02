import ExpoModulesCore
import UIKit

/// CC-99 AC4: a calm logo cover whenever the app isn't in front, so the app switcher never holds a picture of the circle.
/// It is Apple code rather than a screen of the app, because the iPhone takes that picture right after the app steps
/// back, before the app's own screens are sure to have redrawn. After the background it stays until the app says the
/// right screen is under it, so someone who picks the phone up later never glimpses the circle before the lock.
public class CoverSubscriber: ExpoAppDelegateSubscriber {
  static let uncover = Notification.Name("CircleCareUncover")
  /// If the app's own code never answers, the cover still goes, so the phone doesn't look stuck.
  private static let longest: TimeInterval = 5

  private var cover: UIWindow?
  private var wasInBackground = false

  public func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
    let center = NotificationCenter.default
    center.addObserver(self, selector: #selector(show), name: UIApplication.willResignActiveNotification, object: nil)
    center.addObserver(self, selector: #selector(background), name: UIApplication.didEnterBackgroundNotification, object: nil)
    center.addObserver(self, selector: #selector(active), name: UIApplication.didBecomeActiveNotification, object: nil)
    center.addObserver(self, selector: #selector(hide), name: Self.uncover, object: nil)
    return true
  }

  @objc private func show() {
    guard cover == nil, let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first else { return }
    let window = UIWindow(windowScene: scene)
    window.windowLevel = .alert + 1
    window.rootViewController = CoverController()
    window.isHidden = false
    cover = window
  }

  @objc private func background() {
    wasInBackground = true
    show()
  }

  @objc private func active() {
    guard wasInBackground else { return hide() }
    wasInBackground = false
    let waiting = cover
    DispatchQueue.main.asyncAfter(deadline: .now() + Self.longest) { [weak self] in
      if let self, waiting === self.cover { self.hide() }
    }
  }

  @objc private func hide() {
    guard UIApplication.shared.applicationState == .active else { return }
    cover?.isHidden = true
    cover = nil
  }
}

private final class CoverController: UIViewController {
  override func loadView() {
    view = LogoView()
    view.accessibilityIdentifier = "cover"
  }
}

/// The Circle Care logo, closed and still, with the same measurements as the website's public/icon.svg.
private final class LogoView: UIView {
  override init(frame: CGRect) {
    super.init(frame: frame)
    isOpaque = true
    contentMode = .redraw
    backgroundColor = UIColor { $0.userInterfaceStyle == .dark ? .black : UIColor(red: 0xFB / 255, green: 0xFB / 255, blue: 0xFD / 255, alpha: 1) }
  }

  required init?(coder: NSCoder) { nil }

  override func draw(_ rect: CGRect) {
    let unit = 220.0 / 512.0
    func circle(_ x: Double, _ y: Double, _ radius: Double) -> UIBezierPath {
      let centre = CGPoint(x: bounds.midX + (x - 256) * unit, y: bounds.midY + (y - 256) * unit)
      return UIBezierPath(arcCenter: centre, radius: radius * unit, startAngle: 0, endAngle: 2 * .pi, clockwise: true)
    }
    let ring = circle(256, 256, 132)
    ring.lineWidth = 22 * unit
    UIColor(red: 0xDC / 255, green: 0xE6 / 255, blue: 0xFB / 255, alpha: 1).setStroke()
    ring.stroke()
    let dots: [(Double, Double, Double, UIColor)] = [
      (256, 256, 58, UIColor(red: 1, green: 0x9F / 255, blue: 0x0A / 255, alpha: 1)),
      (256, 124, 34, UIColor(red: 0x5E / 255, green: 0x5C / 255, blue: 0xE6 / 255, alpha: 1)),
      (370, 322, 34, UIColor(red: 0x30 / 255, green: 0xB0 / 255, blue: 0xC7 / 255, alpha: 1)),
      (142, 322, 34, UIColor(red: 0, green: 0x71 / 255, blue: 0xE3 / 255, alpha: 1)),
    ]
    for (x, y, radius, colour) in dots {
      colour.setFill()
      circle(x, y, radius).fill()
    }
  }
}
