#import <Foundation/Foundation.h>
#import <AuthenticationServices/AuthenticationServices.h>

NS_ASSUME_NONNULL_BEGIN

#if TARGET_OS_OSX

/// Takes over web authentication sessions while it is set: `start` asks it instead of
/// handing the page to the session, which some default browsers never load.
@protocol ArgusBrowserAuthRouter <NSObject>
- (BOOL)startSession:(ASWebAuthenticationSession *)session
                 url:(NSURL *)url
      callbackScheme:(nullable NSString *)callbackScheme
          completion:(ASWebAuthenticationSessionCompletionHandler)completion
    NS_SWIFT_NAME(startSession(_:url:callbackScheme:completion:));
- (void)cancelSession:(ASWebAuthenticationSession *)session NS_SWIFT_NAME(cancelSession(_:));
@end

/// Installs the hooks once; sessions behave as usual while no router is set.
void ArgusBrowserAuthInstall(void);
void ArgusBrowserAuthSetRouter(id<ArgusBrowserAuthRouter> _Nullable router);

#endif

NS_ASSUME_NONNULL_END
