#import "ArgusBrowserAuth.h"

#if TARGET_OS_OSX
#import <objc/runtime.h>

static id<ArgusBrowserAuthRouter> argusRouter;
static const void *ArgusURLKey = &ArgusURLKey;
static const void *ArgusSchemeKey = &ArgusSchemeKey;
static const void *ArgusCompletionKey = &ArgusCompletionKey;
static const void *ArgusRoutedKey = &ArgusRoutedKey;

static IMP originalInit;
static IMP originalStart;
static IMP originalCancel;

typedef id (*InitIMP)(id, SEL, NSURL *, NSString *, ASWebAuthenticationSessionCompletionHandler);
typedef BOOL (*StartIMP)(id, SEL);
typedef void (*CancelIMP)(id, SEL);

static id ArgusInit(id self, SEL _cmd, NSURL *url, NSString *scheme,
                    ASWebAuthenticationSessionCompletionHandler completion) {
  self = ((InitIMP)originalInit)(self, _cmd, url, scheme, completion);
  if (self) {
    objc_setAssociatedObject(self, ArgusURLKey, url, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
    objc_setAssociatedObject(self, ArgusSchemeKey, scheme, OBJC_ASSOCIATION_COPY_NONATOMIC);
    objc_setAssociatedObject(self, ArgusCompletionKey, completion, OBJC_ASSOCIATION_COPY_NONATOMIC);
  }
  return self;
}

static BOOL ArgusStart(id self, SEL _cmd) {
  id<ArgusBrowserAuthRouter> router = argusRouter;
  NSURL *url = objc_getAssociatedObject(self, ArgusURLKey);
  ASWebAuthenticationSessionCompletionHandler completion = objc_getAssociatedObject(self, ArgusCompletionKey);
  if (router == nil || url == nil || completion == nil) return ((StartIMP)originalStart)(self, _cmd);
  objc_setAssociatedObject(self, ArgusRoutedKey, @YES, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
  return [router startSession:self
                          url:url
               callbackScheme:objc_getAssociatedObject(self, ArgusSchemeKey)
                   completion:completion];
}

static void ArgusCancel(id self, SEL _cmd) {
  if ([objc_getAssociatedObject(self, ArgusRoutedKey) boolValue]) {
    [argusRouter cancelSession:self];
    return;
  }
  ((CancelIMP)originalCancel)(self, _cmd);
}

void ArgusBrowserAuthInstall(void) {
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    Class cls = [ASWebAuthenticationSession class];
    Method init = class_getInstanceMethod(cls, @selector(initWithURL:callbackURLScheme:completionHandler:));
    Method start = class_getInstanceMethod(cls, @selector(start));
    Method cancel = class_getInstanceMethod(cls, @selector(cancel));
    if (!init || !start || !cancel) return;
    originalInit = method_setImplementation(init, (IMP)ArgusInit);
    originalStart = method_setImplementation(start, (IMP)ArgusStart);
    originalCancel = method_setImplementation(cancel, (IMP)ArgusCancel);
  });
}

void ArgusBrowserAuthSetRouter(id<ArgusBrowserAuthRouter> router) {
  argusRouter = router;
}

#endif
