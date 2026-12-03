// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import UIKit
import AVFoundation

// QR-Code scannen (iPhone, 19.10.) – Gegenstück zu android/…/qr: Kamera-Vollbild mit Rahmen, ohne Google und ohne Internet.
// scan() → {status: "ok", text} · "cancel" · "denied" · "unavailable"
@objc(QrScanner)
class QrScannerModule: NSObject {
  private var pending: RCTPromiseResolveBlock?

  @objc static func requiresMainQueueSetup() -> Bool { true }

  @objc(scan:rejecter:)
  func scan(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      guard self.pending == nil, PhotoModule.top() != nil else {
        reject("busy", "Scanner gerade nicht verfügbar", nil)
        return
      }
      guard AVCaptureDevice.default(for: .video) != nil else {
        resolve(["status": "unavailable"]) // z. B. im Simulator
        return
      }
      let go = {
        self.pending = resolve
        let s = QrScanViewController { result in
          self.pending?(result)
          self.pending = nil
        }
        s.modalPresentationStyle = .fullScreen
        PhotoModule.show(s, failed: {
          self.pending?(["status": "cancel"])
          self.pending = nil
        })
      }
      switch AVCaptureDevice.authorizationStatus(for: .video) {
      case .authorized: go()
      case .notDetermined:
        AVCaptureDevice.requestAccess(for: .video) { ok in
          DispatchQueue.main.async { ok ? go() : resolve(["status": "denied"]) }
        }
      default: resolve(["status": "denied"])
      }
    }
  }
}

final class QrScanViewController: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
  private let session = AVCaptureSession()
  private let done: ([String: Any]) -> Void
  private var finished = false

  init(done: @escaping ([String: Any]) -> Void) {
    self.done = done
    super.init(nibName: nil, bundle: nil)
  }

  required init?(coder: NSCoder) { fatalError() }

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .black
    guard let dev = AVCaptureDevice.default(for: .video), let input = try? AVCaptureDeviceInput(device: dev), session.canAddInput(input) else {
      finish(["status": "unavailable"])
      return
    }
    session.addInput(input)
    let out = AVCaptureMetadataOutput()
    if session.canAddOutput(out) {
      session.addOutput(out)
      out.setMetadataObjectsDelegate(self, queue: .main)
      out.metadataObjectTypes = [.qr]
    }
    let preview = AVCaptureVideoPreviewLayer(session: session)
    preview.videoGravity = .resizeAspectFill
    preview.frame = view.bounds
    view.layer.addSublayer(preview)

    // grüner Rahmen in der Mitte
    let side = min(view.bounds.width, view.bounds.height) * 0.68
    let frame = UIView(frame: CGRect(x: (view.bounds.width - side) / 2, y: (view.bounds.height - side) / 2 - 40, width: side, height: side))
    frame.layer.borderColor = UIColor(red: 0xBD / 255, green: 0xFC / 255, blue: 0x4D / 255, alpha: 1).cgColor
    frame.layer.borderWidth = 3
    frame.layer.cornerRadius = 22
    view.addSubview(frame)

    let hint = UILabel()
    hint.text = Tr.t("QR-Code in den Rahmen halten", "Hold the QR code inside the frame")
    hint.textColor = .white
    hint.font = .systemFont(ofSize: 16)
    hint.textAlignment = .center
    hint.frame = CGRect(x: 20, y: frame.frame.maxY + 24, width: view.bounds.width - 40, height: 24)
    view.addSubview(hint)

    let cancel = UIButton(type: .system)
    cancel.setTitle(Tr.t("Abbrechen", "Cancel"), for: .normal)
    cancel.setTitleColor(UIColor(red: 0x0E / 255, green: 0x0E / 255, blue: 0x0C / 255, alpha: 1), for: .normal)
    cancel.titleLabel?.font = .boldSystemFont(ofSize: 16)
    cancel.backgroundColor = UIColor(red: 0xBD / 255, green: 0xFC / 255, blue: 0x4D / 255, alpha: 1)
    cancel.layer.cornerRadius = 18
    cancel.frame = CGRect(x: (view.bounds.width - 180) / 2, y: view.bounds.height - view.safeAreaInsets.bottom - 110, width: 180, height: 52)
    cancel.addAction(UIAction { [weak self] _ in self?.finish(["status": "cancel"]) }, for: .touchUpInside)
    view.addSubview(cancel)

    DispatchQueue.global(qos: .userInitiated).async { self.session.startRunning() }
  }

  func metadataOutput(_ output: AVCaptureMetadataOutput, didOutput objects: [AVMetadataObject], from connection: AVCaptureConnection) {
    guard let text = (objects.first as? AVMetadataMachineReadableCodeObject)?.stringValue else { return }
    UINotificationFeedbackGenerator().notificationOccurred(.success)
    finish(["status": "ok", "text": text])
  }

  private func finish(_ result: [String: Any]) {
    guard !finished else { return }
    finished = true
    session.stopRunning()
    dismiss(animated: true) { self.done(result) }
  }
}
