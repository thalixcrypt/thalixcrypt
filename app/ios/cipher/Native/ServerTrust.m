// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Eigener Server (30.11., User: „nur https“): Das Add-on „thalixcrypt Server“ hat ein selbst erzeugtes Zertifikat.
// Die App vertraut genau diesem einen Zertifikat (SHA-256 des Zertifikats = Fingerabdruck aus dem QR-Code), sonst
// prüft das iPhone wie immer. Gilt für fetch (RCTHTTPRequestHandler) und große Dateien (THXURLSession in MediaModule).
#import <React/RCTBridgeModule.h>
#import <React/RCTHTTPRequestHandler.h>
#import <CommonCrypto/CommonDigest.h>
#import "ServerTrust.h"

static NSString *const kPinKey = @"thx_server_pin";

static NSString *THXFingerprint(SecTrustRef trust) {
  if (trust == NULL) {
    return nil;
  }
  CFArrayRef chain = SecTrustCopyCertificateChain(trust);
  if (chain == NULL || CFArrayGetCount(chain) == 0) {
    if (chain) CFRelease(chain);
    return nil;
  }
  SecCertificateRef leaf = (SecCertificateRef)CFArrayGetValueAtIndex(chain, 0);
  NSData *der = (__bridge_transfer NSData *)SecCertificateCopyData(leaf);
  CFRelease(chain);
  unsigned char d[CC_SHA256_DIGEST_LENGTH];
  CC_SHA256(der.bytes, (CC_LONG)der.length, d);
  NSMutableString *hex = [NSMutableString stringWithCapacity:64];
  for (int i = 0; i < CC_SHA256_DIGEST_LENGTH; i++) {
    [hex appendFormat:@"%02x", d[i]];
  }
  return hex;
}

BOOL THXPinned(SecTrustRef trust) {
  NSString *pin = [[NSUserDefaults standardUserDefaults] stringForKey:kPinKey];
  return pin.length == 64 && [THXFingerprint(trust) isEqualToString:pin];
}

static void THXChallenge(NSURLAuthenticationChallenge *challenge, void (^done)(NSURLSessionAuthChallengeDisposition, NSURLCredential *)) {
  if ([challenge.protectionSpace.authenticationMethod isEqualToString:NSURLAuthenticationMethodServerTrust] &&
      THXPinned(challenge.protectionSpace.serverTrust)) {
    done(NSURLSessionAuthChallengeUseCredential, [NSURLCredential credentialForTrust:challenge.protectionSpace.serverTrust]);
    return;
  }
  done(NSURLSessionAuthChallengePerformDefaultHandling, nil);
}

@interface THXSessionDelegate : NSObject <NSURLSessionDelegate>
@end
@implementation THXSessionDelegate
- (void)URLSession:(NSURLSession *)session didReceiveChallenge:(NSURLAuthenticationChallenge *)challenge
 completionHandler:(void (^)(NSURLSessionAuthChallengeDisposition, NSURLCredential *))completionHandler {
  THXChallenge(challenge, completionHandler);
}
@end

NSURLSession *THXURLSession(void) {
  static NSURLSession *s;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    s = [NSURLSession sessionWithConfiguration:[NSURLSessionConfiguration defaultSessionConfiguration]
                                      delegate:[THXSessionDelegate new]
                                 delegateQueue:nil];
  });
  return s;
}

// fetch der App: RCTHTTPRequestHandler ist Delegate seiner URLSession, beantwortet die Zertifikats-Frage aber nicht selbst
@implementation RCTHTTPRequestHandler (THXServerTrust)
- (void)URLSession:(NSURLSession *)session didReceiveChallenge:(NSURLAuthenticationChallenge *)challenge
 completionHandler:(void (^)(NSURLSessionAuthChallengeDisposition, NSURLCredential *))completionHandler {
  THXChallenge(challenge, completionHandler);
}
@end

// Server-Auswahl: eigene, frische Verbindung, die nur dem übergebenen Fingerabdruck (bzw. ohne ihn dem System) vertraut
@interface THXProbeDelegate : NSObject <NSURLSessionDelegate>
@property (nonatomic, copy) NSString *fp;
@property (nonatomic) BOOL certBad;
@end
@implementation THXProbeDelegate
- (void)URLSession:(NSURLSession *)session didReceiveChallenge:(NSURLAuthenticationChallenge *)challenge
 completionHandler:(void (^)(NSURLSessionAuthChallengeDisposition, NSURLCredential *))completionHandler {
  if (![challenge.protectionSpace.authenticationMethod isEqualToString:NSURLAuthenticationMethodServerTrust]) {
    completionHandler(NSURLSessionAuthChallengePerformDefaultHandling, nil);
    return;
  }
  SecTrustRef trust = challenge.protectionSpace.serverTrust;
  if (self.fp.length == 64 && [THXFingerprint(trust) isEqualToString:self.fp]) {
    completionHandler(NSURLSessionAuthChallengeUseCredential, [NSURLCredential credentialForTrust:trust]);
    return;
  }
  if (trust == NULL || !SecTrustEvaluateWithError(trust, NULL)) {
    self.certBad = YES;
    completionHandler(NSURLSessionAuthChallengeCancelAuthenticationChallenge, nil);
    return;
  }
  completionHandler(NSURLSessionAuthChallengePerformDefaultHandling, nil);
}
@end

@interface ServerTrust : NSObject <RCTBridgeModule>
@end
@implementation ServerTrust
RCT_EXPORT_MODULE();
RCT_EXPORT_METHOD(setPin:(NSString *)fp resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  NSString *p = fp.lowercaseString;
  NSRegularExpression *re = [NSRegularExpression regularExpressionWithPattern:@"^[0-9a-f]{64}$" options:0 error:nil];
  if ([re numberOfMatchesInString:p options:0 range:NSMakeRange(0, p.length)] == 1) {
    [[NSUserDefaults standardUserDefaults] setObject:p forKey:kPinKey];
  } else {
    [[NSUserDefaults standardUserDefaults] removeObjectForKey:kPinKey];
  }
  resolve(@YES);
}
// GET <url> über eine frische Verbindung (siehe THXProbeDelegate) → {status, body}; Fehler „cert“ oder „offline“
RCT_EXPORT_METHOD(probe:(NSString *)url fp:(NSString *)fp resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  NSURL *u = [NSURL URLWithString:url];
  if (u == nil) {
    reject(@"offline", @"bad url", nil);
    return;
  }
  THXProbeDelegate *d = [THXProbeDelegate new];
  d.fp = fp.lowercaseString;
  NSURLSessionConfiguration *cfg = [NSURLSessionConfiguration ephemeralSessionConfiguration];
  cfg.timeoutIntervalForRequest = 8;
  cfg.requestCachePolicy = NSURLRequestReloadIgnoringLocalCacheData;
  NSURLSession *s = [NSURLSession sessionWithConfiguration:cfg delegate:d delegateQueue:nil];
  [[s dataTaskWithURL:u completionHandler:^(NSData *data, NSURLResponse *res, NSError *err) {
    if (err != nil) {
      reject(d.certBad || err.code == NSURLErrorServerCertificateUntrusted || err.code == NSURLErrorSecureConnectionFailed ||
             err.code == NSURLErrorServerCertificateHasUnknownRoot ? @"cert" : @"offline", err.localizedDescription, nil);
    } else {
      NSString *body = data ? [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding] : @"";
      resolve(@{@"status": @([(NSHTTPURLResponse *)res statusCode]), @"body": body ?: @""});
    }
    [s finishTasksAndInvalidate];
  }] resume];
}
@end
