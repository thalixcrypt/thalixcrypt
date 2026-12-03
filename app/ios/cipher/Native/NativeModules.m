// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// Verbindung der Swift-Bausteine zu JavaScript (iPhone, 19.10.) – Namen wie auf Android (NativeModules.Kdf usw.)
#import <React/RCTBridgeModule.h>
#import <React/RCTViewManager.h>

@interface RCT_EXTERN_MODULE(Kdf, NSObject)
RCT_EXTERN_METHOD(pbkdf2:(NSString *)password saltB64:(NSString *)saltB64 iter:(nonnull NSNumber *)iter
                  resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
@end

@interface RCT_EXTERN_MODULE(SecureClipboard, NSObject)
RCT_EXTERN_METHOD(copySecret:(NSString *)text resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(clearIf:(NSString *)text resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
@end

@interface RCT_EXTERN_MODULE(BackupFile, NSObject)
RCT_EXTERN_METHOD(save:(NSString *)fileName text:(NSString *)text resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(open:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
@end

@interface RCT_EXTERN_MODULE(Photo, NSObject)
RCT_EXTERN_METHOD(pick:(nonnull NSNumber *)side resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(pickMany:(nonnull NSNumber *)side max:(nonnull NSNumber *)max resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(capture:(nonnull NSNumber *)side resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(reloadApp)
RCT_EXTERN_METHOD(setBadge:(nonnull NSNumber *)n)
RCT_EXTERN_METHOD(setSecure:(BOOL)on)
RCT_EXTERN_METHOD(setCoverAll:(BOOL)on)
RCT_EXTERN_METHOD(clipboardHasImage:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(clipboardStamp:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(clipboardImage:(nonnull NSNumber *)side resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(copyImage:(NSString *)data resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(waitPaste:(nonnull NSNumber *)tag side:(nonnull NSNumber *)side resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(stopPaste)
RCT_EXTERN_METHOD(crop:(NSString *)data x:(nonnull NSNumber *)x y:(nonnull NSNumber *)y size:(nonnull NSNumber *)size out:(nonnull NSNumber *)out
                  resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(saveToGallery:(NSString *)data resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(writeMedia:(NSString *)name data:(NSString *)data resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(readMedia:(NSString *)name resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(deleteMedia:(NSString *)name resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(listMedia:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(wipeMedia:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
@end

@interface RCT_EXTERN_MODULE(Media, NSObject)
RCT_EXTERN_METHOD(setLang:(NSString *)pref)
RCT_EXTERN_METHOD(recordStart:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(recordLevel:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(recordStop:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(recordCancel:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(recordPause:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(recordResume:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(recordPreview:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(play:(NSString *)data id:(NSString *)id resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(pause:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(stopPlay:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(playStatus:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(seek:(nonnull NSNumber *)ms resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(pickFile:(NSString *)name resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(pickVideo:(NSString *)name resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(pickVideos:(NSArray *)names resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(videoJob:(NSString *)name resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(videoJobEnd:(NSString *)name)
RCT_EXTERN_METHOD(getShare:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(clearShare)
RCT_EXTERN_METHOD(shareImage:(nonnull NSNumber *)index side:(nonnull NSNumber *)side resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(shareFile:(nonnull NSNumber *)index name:(NSString *)name video:(BOOL)video resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(saveFile:(NSString *)data name:(NSString *)name mime:(NSString *)mime resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(saveBigFile:(NSString *)name key:(NSString *)key title:(NSString *)title mime:(NSString *)mime resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(playVideo:(NSString *)data canSave:(BOOL)canSave mime:(NSString *)mime resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(playVideoFile:(NSString *)name key:(NSString *)key canSave:(BOOL)canSave mime:(NSString *)mime resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(uploadBig:(NSString *)name url:(NSString *)url token:(NSString *)token resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(downloadBig:(NSString *)name url:(NSString *)url token:(NSString *)token key:(NSString *)key resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(transferProgress:(NSString *)name resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(copyMedia:(NSString *)from to:(NSString *)to resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
@end

@interface RCT_EXTERN_MODULE(QrScanner, NSObject)
RCT_EXTERN_METHOD(scan:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
@end

@interface RCT_EXTERN_MODULE(CallAudio, NSObject)
RCT_EXTERN_METHOD(ring)
RCT_EXTERN_METHOD(ringback)
RCT_EXTERN_METHOD(stopRing)
RCT_EXTERN_METHOD(start)
RCT_EXTERN_METHOD(speaker:(BOOL)on)
RCT_EXTERN_METHOD(stop)
RCT_EXTERN_METHOD(overLock:(BOOL)on)
@end

// Anrufe über Apples Anruf-System – Auto-Display, AirPods, Sperrbildschirm (16.11.)
@interface RCT_EXTERN_MODULE(CallKit, NSObject)
RCT_EXTERN_METHOD(reportIncoming:(NSString *)id name:(NSString *)name video:(BOOL)video resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(startOutgoing:(NSString *)id name:(NSString *)name video:(BOOL)video resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(rename:(NSString *)id name:(NSString *)name video:(BOOL)video)
RCT_EXTERN_METHOD(connected:(NSString *)id)
RCT_EXTERN_METHOD(answer:(NSString *)id)
RCT_EXTERN_METHOD(setMuted:(NSString *)id muted:(BOOL)muted)
RCT_EXTERN_METHOD(end:(NSString *)id reason:(nonnull NSNumber *)reason)
RCT_EXTERN_METHOD(take:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(voipToken:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(claimPush:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(hasPushCall:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
@end

// Standort für den SOS-Notruf (26.10.)
@interface RCT_EXTERN_MODULE(Location, NSObject)
RCT_EXTERN_METHOD(current:(nonnull NSNumber *)timeoutMs resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
@end

// Glas-Leiste (27.10.)
@interface RCT_EXTERN_MODULE(ThxGlassViewManager, RCTViewManager)
RCT_EXPORT_VIEW_PROPERTY(dark, BOOL)
RCT_EXPORT_VIEW_PROPERTY(radius, CGFloat)
@end
