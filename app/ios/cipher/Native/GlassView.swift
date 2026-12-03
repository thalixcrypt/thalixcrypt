// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import UIKit

// Glas-Leiste (27.10., User: „Liquid Glass“ für die Navigation): ab iOS 26 Apples echtes Liquid Glass,
// davor ein dünnes Milchglas. Farbe/Rand macht JavaScript darüber; die Leiste selbst reagiert nicht auf Berührung.
@objc(ThxGlassViewManager)
class ThxGlassViewManager: RCTViewManager {
  override static func requiresMainQueueSetup() -> Bool { true }
  override func view() -> UIView! { ThxGlassView() }
}

class ThxGlassView: UIView {
  private let blur = UIVisualEffectView(effect: nil) // weichgezeichnet, damit Text darunter nicht stört
  private let glass = UIVisualEffectView(effect: nil) // iOS 26+: Apples Liquid Glass darüber (Lichtbrechung am Rand)
  @objc var dark: Bool = true { didSet { apply() } }
  @objc var radius: CGFloat = 0 { didSet { apply() } }

  override init(frame: CGRect) {
    super.init(frame: frame)
    isUserInteractionEnabled = false
    for v in [blur, glass] {
      v.frame = bounds
      v.autoresizingMask = [.flexibleWidth, .flexibleHeight]
      addSubview(v)
    }
    apply()
  }

  required init?(coder: NSCoder) { fatalError("init(coder:) wird nicht benutzt") }

  private func apply() {
    blur.effect = UIBlurEffect(style: dark ? .systemUltraThinMaterialDark : .systemUltraThinMaterialLight)
    if #available(iOS 26.0, *) {
      let g = UIGlassEffect()
      g.tintColor = dark ? UIColor(white: 0.06, alpha: 0.25) : UIColor(white: 1, alpha: 0.1)
      glass.effect = g
    }
    for v in [blur, glass] {
      v.layer.cornerRadius = radius
      v.layer.cornerCurve = .continuous
      v.clipsToBounds = true
    }
  }
}
