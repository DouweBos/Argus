// ArgusCapture.m — simulator framebuffer capture.
//
// SimDeviceIOClient → ioPorts → find "com.apple.framebuffer.display" →
// descriptor (SimDisplayIOSurfaceRenderable) → framebufferSurface → IOSurface.
// The surface is a live IOSurface backed by a Mach port transferred over XPC
// from the simulator service process; ArgusEncoder.m turns it into H.264.

#import <stdatomic.h>
#import <time.h>
#import <objc/message.h>
#import <Foundation/Foundation.h>
#import <IOSurface/IOSurface.h>
#import <CoreVideo/CoreVideo.h>
#import "ArgusEncoder.h"

// ---------------------------------------------------------------------------
// MARK: - Framebuffer capture via SimDeviceIOClient + IOSurface
// ---------------------------------------------------------------------------

typedef SHEncodedCallback SHFrameCallback;

// Forward declaration
void SHStopFramebuffer(void);

static dispatch_source_t g_captureTimer = NULL;
static SHFrameCallback g_frameCallback = NULL;
static id g_ioClient = nil;
static id g_displayDescriptor = nil;   // SimDisplayIOSurfaceRenderable proxy
static id g_captureDevice = nil;       // SimDevice retained for IOClient recreation

/// Every framebuffer descriptor that had a surface when the client was built.
/// A foldable lights a different panel as the hinge moves, so the live one is
/// re-picked from this list rather than pinned at capture start.
static NSArray *g_displayCandidates = nil;

static void _registerDamage(void);
static void _unregisterDamage(void);

/// Read a descriptor's framebufferSurface, or NULL.
static IOSurfaceRef _surfaceForDescriptor(id desc) {
    @try {
        return (__bridge IOSurfaceRef)((id (*)(id, SEL))objc_msgSend)(
            desc, NSSelectorFromString(@"framebufferSurface"));
    } @catch (NSException *e) {
        return NULL;
    }
}

/// Pick which display to capture when a device exposes more than one.
///
/// A folded iPhone Duo keeps a surface on both panels, but only the panel that
/// is actually lit keeps redrawing — the dark one's IOSurface seed is frozen.
/// Sample the seeds and take the panel that moves, so we stream the cover
/// screen while closed and the inner screen once unfolded. Single-display
/// devices skip the sampling entirely.
/// Whether a panel is showing nothing. A foldable keeps every panel powered and
/// surfaced even when only one is lit, so `powerState` cannot tell them apart —
/// but the one that is folded away is black, and a sparse sample finds that for
/// far less than the cost of reading the whole buffer.
static BOOL _surfaceIsDark(IOSurfaceRef surface) {
    if (!surface) return YES;
    if (IOSurfaceLock(surface, kIOSurfaceLockReadOnly, NULL) != kIOReturnSuccess) {
        return NO;  // Can't tell — assume lit rather than skip a good panel.
    }
    const uint8_t *base = IOSurfaceGetBaseAddress(surface);
    size_t stride = IOSurfaceGetBytesPerRow(surface);
    size_t w = IOSurfaceGetWidth(surface), h = IOSurfaceGetHeight(surface);
    BOOL dark = YES;
    if (base && w && h) {
        const int kSteps = 16;
        for (int gy = 0; gy < kSteps && dark; gy++) {
            const uint8_t *row = base + (h * gy / kSteps) * stride;
            for (int gx = 0; gx < kSteps; gx++) {
                const uint8_t *px = row + (w * gx / kSteps) * 4;
                // BGRA; anything clearly above black counts as lit.
                if (px[0] > 12 || px[1] > 12 || px[2] > 12) {
                    dark = NO;
                    break;
                }
            }
        }
    }
    IOSurfaceUnlock(surface, kIOSurfaceLockReadOnly, NULL);

    return dark;
}

static id _pickLiveDisplay(NSArray *candidates) {
    if (candidates.count <= 1) {
        return candidates.firstObject;
    }

    // A single lit panel is the answer outright — no need to watch for redraws,
    // which a still screen never produces.
    NSMutableArray *lit = [NSMutableArray array];
    for (id desc in candidates) {
        if (!_surfaceIsDark(_surfaceForDescriptor(desc))) {
            [lit addObject:desc];
        }
    }
    if (lit.count == 1) {
        NSLog(@"[Framebuffer] %lu displays, one lit — capturing it",
              (unsigned long)candidates.count);
        return lit.firstObject;
    }
    if (lit.count > 1) {
        candidates = lit;
    }

    NSMutableArray<NSNumber *> *seeds = [NSMutableArray array];
    for (id desc in candidates) {
        IOSurfaceRef s = _surfaceForDescriptor(desc);
        [seeds addObject:@(s ? IOSurfaceGetSeed(s) : 0)];
    }

    // ~360ms is enough for a lit panel to redraw at least once, and is only
    // ever paid on a multi-display device at capture start.
    for (int round = 0; round < 6; round++) {
        usleep(60000);
        for (NSUInteger i = 0; i < candidates.count; i++) {
            IOSurfaceRef s = _surfaceForDescriptor(candidates[i]);
            if (s && IOSurfaceGetSeed(s) != seeds[i].unsignedIntValue) {
                NSLog(@"[Framebuffer] %lu displays, capturing the live one (#%lu)",
                      (unsigned long)candidates.count, (unsigned long)i);
                return candidates[i];
            }
        }
    }

    // Every panel is static (asleep, or a perfectly still screen) — the first
    // one is as good a guess as any.
    NSLog(@"[Framebuffer] %lu displays, none redrawing — capturing the first",
          (unsigned long)candidates.count);
    return candidates.firstObject;
}

/// How long the current panel may go without redrawing before we start looking
/// for a livelier one: long enough that a still screen is not mistaken for a
/// dark one, short enough that a fold is followed promptly.
#define SH_STALE_NS (1000 * NSEC_PER_MSEC)

/**
 * Follow the hinge: when the current panel stops redrawing but another one
 * starts, the system has swapped displays (the Duo lights its cover panel when
 * folded and its inner panel when open) and capture has to move with it.
 *
 * Only a candidate that is *actively* redrawing wins, so a genuinely static
 * screen — every panel idle — leaves the current choice alone.
 */
static void _followLiveDisplay(IOSurfaceRef current, uint64_t now) {
    static uint64_t lastChangeNs = 0;
    static uint32_t lastSeed = 0;
    static NSArray *seedSnapshot = nil;

    // A panel going black is the fold's clearest signal, and it arrives long
    // before the redraw timeout would.
    if (_surfaceIsDark(current) && g_displayCandidates.count > 1) {
        for (id desc in g_displayCandidates) {
            if (desc == g_displayDescriptor) continue;
            IOSurfaceRef s = _surfaceForDescriptor(desc);
            if (!s || _surfaceIsDark(s)) continue;

            NSLog(@"[Framebuffer] Panel went dark — following the lit one (%zux%zu)",
                  IOSurfaceGetWidth(s), IOSurfaceGetHeight(s));
            g_displayDescriptor = desc;
            lastChangeNs = now;
            lastSeed = 0;
            seedSnapshot = nil;
            return;
        }
    }

    uint32_t seed = IOSurfaceGetSeed(current);
    if (seed != lastSeed) {
        lastSeed = seed;
        lastChangeNs = now;
        seedSnapshot = nil;
        return;
    }
    if (now - lastChangeNs < SH_STALE_NS || g_displayCandidates.count < 2) {
        return;
    }

    // First tick past the threshold just records where every panel stands; the
    // comparison needs two samples separated in time.
    if (!seedSnapshot) {
        NSMutableArray *seeds = [NSMutableArray array];
        for (id desc in g_displayCandidates) {
            IOSurfaceRef s = _surfaceForDescriptor(desc);
            [seeds addObject:@(s ? IOSurfaceGetSeed(s) : 0)];
        }
        seedSnapshot = seeds;
        return;
    }

    for (NSUInteger i = 0; i < g_displayCandidates.count; i++) {
        id desc = g_displayCandidates[i];
        if (desc == g_displayDescriptor) continue;
        IOSurfaceRef s = _surfaceForDescriptor(desc);
        if (!s || IOSurfaceGetSeed(s) == [seedSnapshot[i] unsignedIntValue]) continue;

        NSLog(@"[Framebuffer] Display swapped — following panel #%lu (%zux%zu)",
              (unsigned long)i, IOSurfaceGetWidth(s), IOSurfaceGetHeight(s));
        g_displayDescriptor = desc;
        lastChangeNs = now;
        lastSeed = 0;
        seedSnapshot = nil;
        return;
    }
    seedSnapshot = nil;
    lastChangeNs = now;
}

/// (Re)create the SimDeviceIOClient and find the display descriptor.
/// Returns YES if g_displayDescriptor is ready, NO on failure.
static BOOL _rebuildIOClient(void) {
    _unregisterDamage();
    g_displayDescriptor = nil;
    g_ioClient = nil;

    if (!g_captureDevice) return NO;

    Class ioClientClass = NSClassFromString(@"SimDeviceIOClient");
    if (!ioClientClass) return NO;

    SEL initSel = NSSelectorFromString(@"initWithDevice:errorQueue:errorHandler:");
    dispatch_queue_t errQueue = dispatch_get_global_queue(DISPATCH_QUEUE_PRIORITY_DEFAULT, 0);
    void (^errorHandler)(NSError *) = ^(NSError *err) {
        NSLog(@"[Framebuffer] IOClient error: %@", err);
    };

    g_ioClient = ((id (*)(id, SEL, id, dispatch_queue_t, void(^)(NSError *)))objc_msgSend)(
        [ioClientClass alloc], initSel, g_captureDevice, errQueue, errorHandler);

    if (!g_ioClient) return NO;

    // Find the framebuffer display port whose descriptor has a live IOSurface.
    // There can be multiple "com.apple.framebuffer.display" ports — only the one
    // backed by SimScreen (not the bare descriptor) provides the surface.
    NSArray *ports = [g_ioClient valueForKey:@"ioPorts"];
    NSMutableArray *candidates = [NSMutableArray array];  // descriptors with a surface
    id fallbackDescriptor = nil;                          // surface may appear later
    for (id port in ports) {
        @try {
            id portId = ((id (*)(id, SEL))objc_msgSend)(
                port, NSSelectorFromString(@"portIdentifier"));
            if (![portId isEqualToString:@"com.apple.framebuffer.display"]) {
                continue;
            }
            id desc = ((id (*)(id, SEL))objc_msgSend)(
                port, NSSelectorFromString(@"descriptor"));
            if (!desc) continue;

            // Check if this descriptor actually has a framebufferSurface
            IOSurfaceRef surface = (__bridge IOSurfaceRef)((id (*)(id, SEL))objc_msgSend)(
                desc, NSSelectorFromString(@"framebufferSurface"));
            if (surface) {
                [candidates addObject:desc];
            } else if (!fallbackDescriptor) {
                fallbackDescriptor = desc;
            }
        } @catch (NSException *e) {
            continue;
        }
    }

    g_displayCandidates = candidates;
    g_displayDescriptor = _pickLiveDisplay(candidates) ?: fallbackDescriptor;

    if (!g_displayDescriptor) {
        NSLog(@"[Framebuffer] No com.apple.framebuffer.display port found (%lu ports total)",
              (unsigned long)ports.count);
        g_displayCandidates = nil;
        g_ioClient = nil;
        return NO;
    }

    _registerDamage();
    return YES;
}

/// Describe the panel being captured: its buffer size and the UI orientation
/// the system is rendering into it. The framebuffer is always panel-native, so
/// a rotated UI arrives rotated and only `uiOrientation` says by how much.
/// Returns NO when there is nothing to report.
BOOL SHDisplayInfo(int32_t *width, int32_t *height,
                   uint32_t *uiOrientation, uint32_t *screenID) {
    if (!g_displayDescriptor) return NO;

    IOSurfaceRef surface = _surfaceForDescriptor(g_displayDescriptor);
    if (!surface) return NO;
    *width = (int32_t)IOSurfaceGetWidth(surface);
    *height = (int32_t)IOSurfaceGetHeight(surface);
    *uiOrientation = 0;
    *screenID = 0;

    @try {
        id props = ((id (*)(id, SEL))objc_msgSend)(
            g_displayDescriptor, NSSelectorFromString(@"screenProperties"));
        if (props) {
            *uiOrientation = ((uint32_t (*)(id, SEL))objc_msgSend)(
                props, NSSelectorFromString(@"uiOrientation"));
            *screenID = ((uint32_t (*)(id, SEL))objc_msgSend)(
                props, NSSelectorFromString(@"screenID"));
        }
    } @catch (NSException *e) {
        // Older runtimes may not carry screenProperties — size alone still helps.
    }

    return YES;
}

/// Re-pick the live panel right now, for when the caller already knows the
/// hinge moved. The tick's own follow eventually gets there, but only after the
/// old panel has stayed dark for a while.
void SHRefreshDisplay(void) {
    if (g_displayCandidates.count < 2) return;
    id live = _pickLiveDisplay(g_displayCandidates);
    if (live && live != g_displayDescriptor) {
        IOSurfaceRef s = _surfaceForDescriptor(live);
        NSLog(@"[Framebuffer] Display refreshed — now on %zux%zu",
              s ? IOSurfaceGetWidth(s) : 0, s ? IOSurfaceGetHeight(s) : 0);
        g_displayDescriptor = live;
        SHCaptureWantFrame();
    }
}

// ---------------------------------------------------------------------------
// MARK: - Capture pump
//
// Damage-driven by default: the renderable's damage callback fires on every
// guest redraw, so a still screen costs one heartbeat capture a second instead
// of 30 encodes. The heartbeat keeps keyframes flowing for late joiners and
// checks the callback: a surface that changed without one means damage can't be
// trusted on this runtime, and the pump falls back to 30Hz polling for good.
// ---------------------------------------------------------------------------

#define SH_FRAME_NS      (33 * NSEC_PER_MSEC)
#define SH_HEARTBEAT_NS  (1000 * NSEC_PER_MSEC)
#define SH_RETRY_NS      (330 * NSEC_PER_MSEC)
#define SH_MISS_LIMIT    3

static dispatch_queue_t g_captureQueue = NULL;
static BOOL g_damageMode = NO;
static uint64_t g_nextFireNs = UINT64_MAX;
static uint64_t g_lastCaptureNs = 0;
static uint32_t g_capturedSeed = 0;
static IOSurfaceRef g_capturedSurface = NULL;  // identity only, never dereferenced
static uint32_t g_misses = 0;
static uint32_t g_nilSurfaceCount = 0;
static _Atomic(bool) g_damaged = false;
static _Atomic(bool) g_frameWanted = false;
static NSMutableArray *g_damageRegistrations = nil;  // @[desc, uuid] pairs

static uint64_t _nowNs(void) {
    return clock_gettime_nsec_np(CLOCK_UPTIME_RAW);
}

static void _armAt(uint64_t deadline);
static void _pumpTick(void);

/// Capture now if the frame spacing allows, else at the next slot. Capturing
/// inline rather than through the timer matters: one-shot dispatch timers run
/// ~8ms late here, which costs a 30fps stream a quarter of its frames.
static void _wake(void) {
    if (!g_captureTimer) return;
    if (_nowNs() >= g_lastCaptureNs + SH_FRAME_NS - 3 * NSEC_PER_MSEC) {
        _pumpTick();
    } else {
        _armAt(g_lastCaptureNs + SH_FRAME_NS);
    }
}

/// Called by CoreSimulator per guest redraw, on its own queue.
static void _onDamage(void) {
    atomic_store(&g_damaged, true);
    dispatch_queue_t q = g_captureQueue;
    if (!q) return;
    dispatch_async(q, ^{
            if (g_damageMode) _wake();
    });
}

static void _registerDamage(void) {
    if (!g_damageMode || g_damageRegistrations.count) return;
    SEL sel = NSSelectorFromString(@"registerCallbackWithUUID:damageRectanglesCallback:");
    NSMutableArray *regs = [NSMutableArray array];
    for (id desc in g_displayCandidates) {
        @try {
            if (![desc respondsToSelector:sel]) continue;
            NSUUID *uuid = [NSUUID UUID];
            // Registered as a no-arg block: the rectangles aren't needed, only the wake.
            void (^cb)(void) = ^{ _onDamage(); };
            ((void (*)(id, SEL, id, id))objc_msgSend)(desc, sel, uuid, cb);
            [regs addObject:@[desc, uuid]];
        } @catch (NSException *e) {
            NSLog(@"[Framebuffer] Damage callback registration threw: %@", e.reason);
        }
    }
    g_damageRegistrations = regs;
}

static void _unregisterDamage(void) {
    SEL sel = NSSelectorFromString(@"unregisterDamageRectanglesCallbackWithUUID:");
    for (NSArray *reg in g_damageRegistrations) {
        @try {
            ((void (*)(id, SEL, id))objc_msgSend)(reg[0], sel, reg[1]);
        } @catch (NSException *e) {
        }
    }
    g_damageRegistrations = nil;
}

/// Wake the pump at `deadline` unless it is already due sooner. Damage mode only.
static void _armAt(uint64_t deadline) {
    if (!g_captureTimer || !g_damageMode || deadline >= g_nextFireNs) return;
    g_nextFireNs = deadline;
    uint64_t now = _nowNs();
    int64_t delta = deadline > now ? (int64_t)(deadline - now) : 0;
    dispatch_source_set_timer(g_captureTimer, dispatch_time(DISPATCH_TIME_NOW, delta),
                              DISPATCH_TIME_FOREVER, 2 * NSEC_PER_MSEC);
}

static void _enterPolling(void) {
    g_damageMode = NO;
    _unregisterDamage();
    g_nextFireNs = UINT64_MAX;
    dispatch_source_set_timer(g_captureTimer, DISPATCH_TIME_NOW, SH_FRAME_NS, 5 * NSEC_PER_MSEC);
}

void SHCaptureWantFrame(void) {
    atomic_store(&g_frameWanted, true);
    dispatch_queue_t q = g_captureQueue;
    if (!q) return;
    dispatch_async(q, ^{
        if (g_damageMode) _wake();
    });
}

/// A missing descriptor or surface: rebuild the IOClient every ~330ms — the
/// surface port is bound at creation time, so a client created before
/// Simulator.app switched to this device will never get one.
static void _retryLater(uint64_t now, NSString *why) {
    if (g_damageMode) {
        _armAt(now + SH_RETRY_NS);
        g_nilSurfaceCount += 10;
    } else {
        g_nilSurfaceCount++;
    }
    if (g_nilSurfaceCount % 10 == 0) {
        NSLog(@"[Framebuffer] %@ — rebuilding IOClient", why);
        _rebuildIOClient();
    }
}

static void _pumpTick(void) {
    g_nextFireNs = UINT64_MAX;
    if (!g_frameCallback || !g_captureDevice) return;
    uint64_t now = _nowNs();

    if (!g_displayDescriptor) {
        _retryLater(now, @"No display descriptor");
        return;
    }
    IOSurfaceRef surface = _surfaceForDescriptor(g_displayDescriptor);
    if (!surface) {
        _retryLater(now, @"framebufferSurface still nil");
        return;
    }
    if (g_nilSurfaceCount > 0) {
        NSLog(@"[Framebuffer] Capturing %zux%zu BGRA framebuffer",
              IOSurfaceGetWidth(surface), IOSurfaceGetHeight(surface));
        g_nilSurfaceCount = 0;
        atomic_store(&g_frameWanted, true);
    }

    if (g_damageMode) {
        bool damaged = atomic_load(&g_damaged);
        bool wanted = atomic_load(&g_frameWanted);
        bool heartbeat = now - g_lastCaptureNs >= SH_HEARTBEAT_NS;
        if (!damaged && !wanted && !heartbeat) {
            _armAt(g_lastCaptureNs + SH_HEARTBEAT_NS);
            return;
        }
        if (now - g_lastCaptureNs < SH_FRAME_NS - 3 * NSEC_PER_MSEC) {
            _armAt(g_lastCaptureNs + SH_FRAME_NS);
            return;
        }
        atomic_store(&g_damaged, false);
        atomic_store(&g_frameWanted, false);

        uint32_t seed = IOSurfaceGetSeed(surface);
        if (!damaged && !wanted && heartbeat && surface == g_capturedSurface) {
            if (seed != g_capturedSeed && ++g_misses >= SH_MISS_LIMIT) {
                NSLog(@"[Framebuffer] Damage callback missed %d redraws — polling at 30fps",
                      SH_MISS_LIMIT);
                _enterPolling();
            } else if (seed == g_capturedSeed) {
                g_misses = 0;
            }
        }
        g_capturedSeed = seed;
        g_capturedSurface = surface;
    }

    id followed = g_displayDescriptor;
    _followLiveDisplay(surface, now);
    if (g_displayDescriptor != followed) SHCaptureWantFrame();

    // Wrap the IOSurface (32BGRA) zero-copy in a CVPixelBuffer and encode.
    CVPixelBufferRef pb = NULL;
    CVReturn cvret = CVPixelBufferCreateWithIOSurface(NULL, surface, NULL, &pb);
    if (cvret != kCVReturnSuccess || !pb) {
        if (pb) CVPixelBufferRelease(pb);
        if (g_damageMode) _armAt(now + SH_FRAME_NS);
        return;
    }
    uint64_t retryNs = SHEncoderEncode(pb, (int32_t)IOSurfaceGetWidth(surface),
                                       (int32_t)IOSurfaceGetHeight(surface));
    CVPixelBufferRelease(pb);
    g_lastCaptureNs = now;

    if (g_damageMode) {
        // A decimated stream skipped this frame: give it the picture it missed,
        // or a still screen would end on a stale one.
        if (retryNs > 0) {
            atomic_store(&g_frameWanted, true);
            _armAt(now + retryNs);
        }
        _armAt(now + SH_HEARTBEAT_NS);
    }
}

int32_t SHStartFramebuffer(id device, SHFrameCallback callback) {
    SHStopFramebuffer();

    if (!device || !callback) return -1;
    g_frameCallback = callback;
    g_captureDevice = device;
    SHEncoderSetLocalCallback(callback);
    g_damageMode = getenv("ARGUS_SIM_CAPTURE_POLL") == NULL;
    g_misses = 0;
    g_nilSurfaceCount = 0;
    g_lastCaptureNs = 0;
    g_capturedSurface = NULL;
    g_nextFireNs = UINT64_MAX;
    atomic_store(&g_damaged, false);
    atomic_store(&g_frameWanted, true);

    if (!_rebuildIOClient()) {
        NSLog(@"[Framebuffer] Initial IOClient setup failed");
        g_captureDevice = nil;
        return -3;
    }
    if (g_damageMode && g_damageRegistrations.count == 0) {
        NSLog(@"[Framebuffer] No damage callback on this runtime — polling at 30fps");
        g_damageMode = NO;
    }

    IOSurfaceRef surface = _surfaceForDescriptor(g_displayDescriptor);
    if (surface) {
        NSLog(@"[Framebuffer] Capturing %zux%zu BGRA framebuffer",
              IOSurfaceGetWidth(surface), IOSurfaceGetHeight(surface));
    } else {
        NSLog(@"[Framebuffer] framebufferSurface not yet available — will retry IOClient");
    }

    static dispatch_once_t once;
    dispatch_once(&once, ^{
        g_captureQueue = dispatch_queue_create("com.argus.framebuffer", DISPATCH_QUEUE_SERIAL);
    });
    g_captureTimer = dispatch_source_create(DISPATCH_SOURCE_TYPE_TIMER, 0, 0, g_captureQueue);
    dispatch_source_set_event_handler(g_captureTimer, ^{ _pumpTick(); });
    if (g_damageMode) {
        dispatch_source_set_timer(g_captureTimer, DISPATCH_TIME_NOW, DISPATCH_TIME_FOREVER,
                                  2 * NSEC_PER_MSEC);
        g_nextFireNs = 0;
    } else {
        dispatch_source_set_timer(g_captureTimer, DISPATCH_TIME_NOW, SH_FRAME_NS,
                                  5 * NSEC_PER_MSEC);
    }
    dispatch_resume(g_captureTimer);

    NSLog(@"[Framebuffer] Capture started (%s)", g_damageMode ? "damage-driven" : "polling 30fps");
    return 0;
}

void SHStopFramebuffer(void) {
    if (g_captureTimer) {
        dispatch_source_cancel(g_captureTimer);
        g_captureTimer = NULL;
        // Drain the queue so no tick runs against the state cleared below.
        dispatch_sync(g_captureQueue, ^{});
    }

    SHEncoderStopAll();

    _unregisterDamage();
    g_displayDescriptor = nil;
    g_displayCandidates = nil;
    g_ioClient = nil;
    g_captureDevice = nil;
    g_frameCallback = NULL;
}
