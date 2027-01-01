// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import UIKit
import UserNotifications
import React
import React_RCTAppDelegate
import ReactAppDependencyProvider
import FirebaseCore

// iOS 27 (20.10.): Apps müssen das „Scene“-Verfahren nutzen, sonst bricht iOS sie beim Start ab.
// Darum legt der AppDelegate nur die React-Native-Fabrik an; das Fenster öffnet SceneDelegate (unten).
@main
class AppDelegate: UIResponder, UIApplicationDelegate {
  // Firebase fragt nach `window` (Scene-Start: das echte Fenster gehört dem SceneDelegate)
  var window: UIWindow?
  var reactNativeDelegate: ReactNativeDelegate?
  var reactNativeFactory: RCTReactNativeFactory?

  func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    // 0.140 (Sicherheitsprüfung 03.12.): MMKV-Ablagen (Documents/mmkv) nicht in iCloud-/Mac-Sicherungen – ihre Schlüssel liegen
    // nur auf diesem Gerät, in der Sicherung wären es unlesbare Reste plus Klartext-Einstellungen (Server, Zuhause-Name …)
    if let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first {
      var mmkv = docs.appendingPathComponent("mmkv", isDirectory: true)
      try? FileManager.default.createDirectory(at: mmkv, withIntermediateDirectories: true)
      var rv = URLResourceValues()
      rv.isExcludedFromBackup = true
      try? mmkv.setResourceValues(rv)
    }
    FirebaseApp.configure() // Benachrichtigungen über Firebase/APNs (20.10.)
    CallKitCore.shared.startPushKit() // VoIP-Weckruf für Anrufe (16.11.) – muss gleich beim Start da sein
    let delegate = ReactNativeDelegate()
    let factory = RCTReactNativeFactory(delegate: delegate)
    delegate.dependencyProvider = RCTAppDependencyProvider()
    reactNativeDelegate = delegate
    reactNativeFactory = factory
    return true
  }

  func application(_ application: UIApplication, configurationForConnecting connectingSceneSession: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
    let config = UISceneConfiguration(name: "Default Configuration", sessionRole: connectingSceneSession.role)
    config.delegateClass = SceneDelegate.self
    return config
  }
}

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?

  func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
    guard let windowScene = scene as? UIWindowScene,
          let app = UIApplication.shared.delegate as? AppDelegate,
          let factory = app.reactNativeFactory else { return }
    let window = UIWindow(windowScene: windowScene)
    self.window = window
    // Mit einem Link gestartet (thalixcrypt://…)? → an React Native weitergeben (Linking.getInitialURL)
    var launchOptions: [UIApplication.LaunchOptionsKey: Any] = [:]
    if let url = connectionOptions.urlContexts.first?.url {
      launchOptions[.url] = url
    } else if let act = connectionOptions.userActivities.first(where: { $0.activityType == NSUserActivityTypeBrowsingWeb }) {
      // Universal Link (0.160): https://thalixcrypt.de/z/… bzw. /p/… hat die App gestartet
      launchOptions[.userActivityDictionary] = [
        UIApplication.LaunchOptionsKey.userActivityType: act.activityType,
        "UIApplicationLaunchOptionsUserActivityKey": act,
      ] as [AnyHashable: Any]
    }
    factory.startReactNative(withModuleName: "cipher", in: window, launchOptions: launchOptions)
  }

  // App wird sichtbar (21.10.): alle Benachrichtigungen in der Mitteilungszentrale wegräumen – wie Android
  // (MainActivity cancelAll). Sonst blieben „Neue Nachricht“-Hinweise stehen, obwohl man alles gelesen hat.
  func sceneDidBecomeActive(_ scene: UIScene) {
    PrivacyCover.hide()
    let center = UNUserNotificationCenter.current()
    center.removeAllDeliveredNotifications()
    // Zahl am App-Symbol NICHT mehr auf 0 (0.94): die App setzt beim Laden die echte Zahl ungelesener Nachrichten
  }

  // App wird verlassen (App-Übersicht, Home, Sperre): Deckblatt drüber, bevor iOS das Vorschaubild macht (0.132)
  func sceneWillResignActive(_ scene: UIScene) {
    PrivacyCover.show(in: window)
  }

  // Universal Link (0.160) geöffnet, während die App läuft
  func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
    RCTLinkingManager.application(UIApplication.shared, continue: userActivity, restorationHandler: { _ in })
  }

  // Link geöffnet, während die App läuft
  func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
    guard let url = URLContexts.first?.url else { return }
    RCTLinkingManager.application(UIApplication.shared, open: url, options: [:])
  }
}

class ReactNativeDelegate: RCTDefaultReactNativeFactoryDelegate {
  override func sourceURL(for bridge: RCTBridge) -> URL? {
    self.bundleURL()
  }

  override func bundleURL() -> URL? {
#if DEBUG
    RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: "index")
#else
    Bundle.main.url(forResource: "main", withExtension: "jsbundle")
#endif
  }
}
