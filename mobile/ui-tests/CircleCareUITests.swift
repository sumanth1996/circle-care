import UIKit
import XCTest

/// Sprint 72: the real app in an iPhone simulator, used the way a person would. ui-tests/run.sh builds it and runs these
/// in order; the pictures each one takes are kept with the run.
final class CircleCareUITests: XCTestCase {
  private let app = XCUIApplication()
  private let phone = XCUIApplication(bundleIdentifier: "com.apple.springboard")

  override func setUp() { continueAfterFailure = false }

  // MARK: - What a person does

  /// The simulator's Face ID: a face it knows, or one it doesn't.
  private func face(known: Bool) {
    let name = "com.apple.BiometricKit_Sim.pearl.\(known ? "match" : "nomatch")"
    CFNotificationCenterPostNotification(CFNotificationCenterGetDarwinNotifyCenter(), CFNotificationName(name as CFString), nil, nil, true)
  }

  private func picture(_ name: String) {
    let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    shot.name = name
    shot.lifetime = .keepAlways
    add(shot)
  }

  private func allowIfAsked(_ seconds: TimeInterval = 4) {
    for title in ["Allow", "OK", "Continue"] where phone.alerts.buttons[title].waitForExistence(timeout: title == "Allow" ? seconds : 0.3) {
      phone.alerts.buttons[title].tap()
      return
    }
  }

  private func element(_ id: String) -> XCUIElement { app.descendants(matching: .any).matching(identifier: id).firstMatch }

  /// Shows a known face until the lock screen has gone.
  private func unlock(file: StaticString = #filePath, line: UInt = #line) {
    for _ in 0..<15 {
      allowIfAsked(0.5)
      face(known: true)
      if ["picker", "elder-home", "guardian-home", "dose"].contains(where: { element($0).waitForExistence(timeout: 0.6) }) { return }
      if element("unlock").exists, element("unlock").isEnabled, element("unlock").isHittable { element("unlock").tap() }
    }
    picture("stuck at the lock")
    XCTFail("The app didn't open after Face ID", file: file, line: line)
  }

  private func tab(_ name: String) { app.tabBars.buttons[name].firstMatch.tap() }

  private func find(_ id: String, file: StaticString = #filePath, line: UInt = #line) -> XCUIElement {
    let e = element(id)
    if !e.waitForExistence(timeout: 6) {
      picture("missing \(id)")
      XCTFail("\(id) isn't on the screen", file: file, line: line)
    }
    for _ in 0..<8 where !e.isHittable { app.swipeUp(velocity: .slow) }
    return e
  }

  private func open(as person: String) {
    app.launch()
    unlock()
    if element("picker").exists { find("pick-\(person)").tap() } else if !element("\(person)-home").waitForExistence(timeout: 2) {
      tab("Switch")
      find("pick-\(person)").tap()
    }
    _ = find("\(person)-home")
  }

  // MARK: - The day

  func test1_openingAndTheLock() {
    app.launch()
    Thread.sleep(forTimeInterval: 0.9)
    picture("01 opening, the ring draws itself")
    XCTAssertTrue(element("lock-screen").waitForExistence(timeout: 5))
    allowIfAsked()
    for word in ["Elder", "Guardian", "Lisinopril", "Metformin"] { XCTAssertFalse(app.staticTexts[word].exists, "\(word) shows on the lock screen") }
    unlock()
    _ = find("picker")
    picture("02 pick a person")
    XCTAssertTrue(app.buttons["Elder. Medicines, check-in and my day"].exists)
    XCTAssertTrue(app.buttons["Guardian. How Elder's day is going"].exists)
    XCTAssertFalse(app.buttons["Caregiver. Coming next"].exists)
  }

  func test2_eldersDay() {
    open(as: "elder")
    Thread.sleep(forTimeInterval: 1.5)
    picture("03 Elder's home")
    let ring = element("day-ring").label
    if element("im-ok").exists {
      find("im-ok").tap()
      Thread.sleep(forTimeInterval: 1.5)
      XCTAssertNotEqual(element("day-ring").label, ring, "I'm OK closes its part of the ring")
      XCTAssertFalse(element("im-ok").exists)
    }
    app.swipeDown()
    find("open-next").tap()
    _ = find("dose")
    Thread.sleep(forTimeInterval: 1)
    picture("04 one medicine")
    find("dose-taken").tap()
    _ = find("elder-home")
    picture("05 marked, with Undo")
    let marked = element("day-ring").label
    find("undo").tap()
    Thread.sleep(forTimeInterval: 1)
    XCTAssertFalse(element("undo").exists)
    find("open-next").tap()
    find("dose-taken").tap()
    _ = find("elder-home")
    XCTAssertEqual(element("day-ring").label, marked)
    _ = find("sos-line")
    picture("06 Elder's home, lower down")
  }

  func test3_guardianSeesIt() {
    open(as: "guardian")
    Thread.sleep(forTimeInterval: 1.5)
    picture("07 Guardian's home")
    find("open-medicines").tap()
    _ = find("medicines")
    Thread.sleep(forTimeInterval: 1)
    XCTAssertTrue(app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Marked by Elder'")).firstMatch.exists)
    picture("08 Today's medicines")
    app.navigationBars.buttons.firstMatch.tap()
    tab("Switch")
    Thread.sleep(forTimeInterval: 1)
    picture("09 Switch person")
    tab("More")
    _ = find("more")
    picture("10 More")
    app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'About Circle Care'")).firstMatch.tap()
    _ = find("about")
    Thread.sleep(forTimeInterval: 1)
    picture("11 About")
  }

  /// CC-99 AC4: the picture the iPhone keeps for the app switcher is the logo cover.
  func test4_appSwitcherShowsTheCover() {
    open(as: "guardian")
    let bottom = phone.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.999))
    let middle = phone.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.45))
    bottom.press(forDuration: 0.05, thenDragTo: middle, withVelocity: .slow, thenHoldForDuration: 1.5)
    Thread.sleep(forTimeInterval: 1.5)
    picture("12 app switcher")
    XCUIDevice.shared.press(.home)
    Thread.sleep(forTimeInterval: 1)
    app.activate()
    XCTAssertTrue(element("guardian-home").waitForExistence(timeout: 5), "A moment away doesn't lock the app")
  }

  /// CC-99 AC1 and AC3: locked after 5 minutes away, and it stays locked for a face it doesn't know.
  func test5_locksAfterFiveMinutes() {
    open(as: "guardian")
    XCUIDevice.shared.press(.home)
    Thread.sleep(forTimeInterval: 5 * 60 + 5)
    app.activate()
    XCTAssertTrue(element("lock-screen").waitForExistence(timeout: 5))
    XCTAssertFalse(element("guardian-home").exists)
    Thread.sleep(forTimeInterval: 1)
    face(known: false)
    Thread.sleep(forTimeInterval: 2)
    picture("13 a face it doesn't know")
    XCTAssertFalse(element("guardian-home").exists)
    for root in [app, phone] where root.buttons["Cancel"].firstMatch.waitForExistence(timeout: 1) { root.buttons["Cancel"].firstMatch.tap(); break }
    Thread.sleep(forTimeInterval: 1.5)
    picture("14 locked, one Unlock button")
    XCTAssertTrue(element("lock-screen").exists)
    XCTAssertEqual(app.buttons.count, 1)
    find("unlock").tap()
    unlock()
    XCTAssertTrue(element("guardian-home").waitForExistence(timeout: 5))
  }

  /// CC-101: reminders with the app closed. The test reminder, then the next real medicine time, which run.sh makes come
  /// soon by picking a time zone.
  func test6_remindersWithTheAppClosed() throws {
    open(as: "elder")
    // test2 marked the medicine whose time comes next, and a marked one has no reminder. A fresh demo has it open.
    tab("More")
    app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Start the demo over'")).firstMatch.tap()
    XCTAssertTrue(app.alerts.buttons["Start over"].waitForExistence(timeout: 5))
    app.alerts.buttons["Start over"].tap()
    find("pick-elder").tap()
    tab("Today")
    _ = find("elder-home")
    // A simulator that has just started can take a while to say whether reminders are allowed.
    let opened = Date()
    XCTAssertTrue(element("reminders-on").waitForExistence(timeout: 90), "The card about reminders didn't come")
    print("REMINDER card after \(Int(Date().timeIntervalSince(opened))) seconds")
    find("reminders-on").tap()
    allowIfAsked(6)
    Thread.sleep(forTimeInterval: 2)
    XCTAssertFalse(element("reminders-ask").exists)
    tab("More")
    app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Test a reminder'")).firstMatch.tap()
    let set = Date()
    Thread.sleep(forTimeInterval: 2)
    app.terminate()
    let test = phone.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'This is a test reminder'")).firstMatch
    XCTAssertTrue(test.waitForExistence(timeout: 90), "The test reminder didn't come")
    print("TEST REMINDER after \(Int(Date().timeIntervalSince(set))) seconds")
    picture("15 test reminder, app closed")
    Thread.sleep(forTimeInterval: 8)

    let due = try XCTUnwrap(ProcessInfo.processInfo.environment["NEXT_DOSE"].flatMap(Double.init).map(Date.init(timeIntervalSince1970:)))
    let dose = phone.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Time for your'")).firstMatch
    XCTAssertTrue(dose.waitForExistence(timeout: due.timeIntervalSinceNow + 60), "The medicine reminder didn't come within a minute of its time")
    print("MEDICINE REMINDER \(Int(Date().timeIntervalSince(due))) seconds from its time: \(dose.label)")
    picture("16 medicine reminder, app closed")
    for word in ["Lisinopril", "Metformin", "Vitamin", "Atorvastatin", "Elder", "mg"] { XCTAssertFalse(dose.label.contains(word)) }
    dose.tap()
    XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10))
    unlock()
    XCTAssertTrue(element("dose").waitForExistence(timeout: 8), "The reminder opens its own dose")
    Thread.sleep(forTimeInterval: 1)
    picture("17 the reminder's dose, after the unlock")
  }

  /// CC-803 AC3, AC5, AC6: every screen read from top to bottom, with Apple's own accessibility check on each part.
  /// run.sh runs this twice: as the phone comes, then with the phone set to dark mode and its largest text.
  func test7_readingAndApplesCheck() throws {
    let large = ProcessInfo.processInfo.environment["LARGE"] == "1"
    let size = large ? "largest text, dark" : "usual text, light"
    var found: [String] = []
    for (person, last) in [("elder", "sos-line"), ("guardian", "tile-tasks")] {
      open(as: person)
      Thread.sleep(forTimeInterval: 1.5)
      XCTAssertEqual(isDark(), large, "The app follows the phone's light or dark mode")
      picture("18 \(person)'s home, \(size)")
      // To the end first: the last thing on the page comes clear of the tab bar.
      var turns = 0
      while turns < 12, !element(last).exists || element(last).frame.maxY > app.tabBars.firstMatch.frame.minY {
        app.swipeUp(velocity: .slow)
        turns += 1
        Thread.sleep(forTimeInterval: 0.6)
        picture("18 \(person)'s home, \(size), part \(turns + 1)")
      }
      XCTAssertTrue(element(last).exists, "\(last) is on the page")
      print("SCROLL \(person), \(size): \(turns) turns, last part ends at \(Int(element(last).frame.maxY)), tab bar starts at \(Int(app.tabBars.firstMatch.frame.minY))")
      XCTAssertLessThanOrEqual(element(last).frame.maxY, app.tabBars.firstMatch.frame.minY, "The end of \(person)'s home can be read")
      try check("\(person)'s home, \(size), the end", &found)
      // Then from the top, part by part. The check can move the page, so each part is found again from the top.
      for turn in 0...turns {
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.01)).tap()
        Thread.sleep(forTimeInterval: 0.8)
        for _ in 0..<turn { app.swipeUp(velocity: .slow) }
        Thread.sleep(forTimeInterval: 0.8)
        try check("\(person)'s home, \(size), part \(turn + 1)", &found)
      }
    }
    for (name, id) in [("More", "more"), ("Switch", "switch")] {
      tab(name)
      _ = find(id)
      Thread.sleep(forTimeInterval: 1)
      picture("\(name == "More" ? 19 : 20) \(name), \(size)")
      try check("\(name), \(size)", &found)
    }
    print("APPLE'S CHECK, \(size): \(found.count) found\n" + found.joined(separator: "\n"))
    XCTAssertEqual(found, [])
  }

  /// The colour at the left edge of the screen, halfway down: the page's own background.
  private func isDark() -> Bool {
    guard let image = XCUIScreen.main.screenshot().image.cgImage,
          let edge = image.cropping(to: CGRect(x: 4, y: image.height / 2, width: 1, height: 1)) else { return false }
    var pixel = [UInt8](repeating: 0, count: 4)
    let space = CGColorSpaceCreateDeviceRGB()
    CGContext(data: &pixel, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4, space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)?
      .draw(edge, in: CGRect(x: 0, y: 0, width: 1, height: 1))
    return pixel[0] < 100
  }

  private func check(_ place: String, _ found: inout [String]) throws {
    var here: [String] = []
    try app.performAccessibilityAudit(for: [.contrast, .hitRegion, .sufficientElementDescription, .textClipped, .trait]) { issue in
      let e = issue.element
      here.append("FOUND \(place): \(issue.compactDescription) | \(e?.label ?? "-") | \(e.map { "\($0.frame)" } ?? "-")")
      return true
    }
    found += here
  }
}

/// Runs by itself after run.sh has deleted the app and installed it again (CC-804 AC5).
final class AfterReinstallTests: XCTestCase {
  func test_startsFresh() {
    let app = XCUIApplication()
    let phone = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    app.launch()
    let picker = app.descendants(matching: .any).matching(identifier: "picker").firstMatch
    for _ in 0..<15 where !picker.exists {
      if phone.alerts.buttons["Allow"].waitForExistence(timeout: 0.5) { phone.alerts.buttons["Allow"].tap() }
      CFNotificationCenterPostNotification(CFNotificationCenterGetDarwinNotifyCenter(), CFNotificationName("com.apple.BiometricKit_Sim.pearl.match" as CFString), nil, nil, true)
      _ = picker.waitForExistence(timeout: 1)
    }
    XCTAssertTrue(picker.exists, "A new install starts with the picker, not with what an earlier one left behind")
  }
}
