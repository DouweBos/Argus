// `argus-sim-input a11y get|set <key> <value>` — accessibility settings simctl
// can't reach. Runs inside the simulator and calls the same libAccessibility and
// MediaAccessibility setters Settings does (stable since iOS 7/10). Every symbol
// is looked up at runtime, so one a future runtime drops reads back as null.

#import <Foundation/Foundation.h>
#import <dlfcn.h>

#import "A11y.h"

typedef Boolean (*GetBoolFn)(void);
typedef void (*SetBoolFn)(Boolean);
typedef long (*GetTypeFn)(long);
typedef void (*SetTypeFn)(long, long);
typedef Boolean (*GetCategoryFn)(long);
typedef void (*SetCategoryFn)(long, Boolean);

/// MediaAccessibility's colour-filter category and its filter types.
static const long kColorCategory = 1;
static NSDictionary<NSString *, NSNumber *> *filterTypes(void) {
    return @{@"grayscale": @1, @"red_green": @2, @"green_red": @4, @"blue_yellow": @8};
}

static void *ax, *ma;

static void *sym(void *lib, const char *name) {
    return lib ? dlsym(lib, name) : NULL;
}

/// Toggle keys and their libAccessibility getter/setter.
static NSDictionary<NSString *, NSArray<NSString *> *> *toggles(void) {
    return @{
        @"voiceover": @[@"_AXSVoiceOverTouchEnabled", @"_AXSVoiceOverTouchSetEnabled"],
        @"invert_colors": @[@"_AXSInvertColorsEnabled", @"_AXSInvertColorsSetEnabled"],
        @"bold_text": @[@"_AXSEnhanceTextLegibilityEnabled", @"_AXSSetEnhanceTextLegibilityEnabled"],
        @"reduce_transparency": @[@"_AXSEnhanceBackgroundContrastEnabled", @"_AXSSetEnhanceBackgroundContrastEnabled"],
        @"button_shapes": @[@"_AXSButtonShapesEnabled", @"_AXSSetButtonShapesEnabled"],
        @"reduce_motion": @[@"_AXSReduceMotionEnabled", @"_AXSSetReduceMotionEnabled"],
    };
}

static id colorFilter(void) {
    GetCategoryFn enabled = sym(ma, "MADisplayFilterPrefGetCategoryEnabled");
    GetTypeFn type = sym(ma, "MADisplayFilterPrefGetType");
    if (!enabled || !type) {
        GetBoolFn gray = sym(ax, "_AXSGrayscaleEnabled");
        return gray ? (gray() ? @"grayscale" : @"none") : NSNull.null;
    }
    if (!enabled(kColorCategory)) {
        return @"none";
    }
    NSNumber *current = @(type(kColorCategory));
    for (NSString *name in filterTypes()) {
        if ([filterTypes()[name] isEqualToNumber:current]) {
            return name;
        }
    }
    // A tint or a filter newer than this helper: on, but not one the panel names.
    return NSNull.null;
}

static NSString *setColorFilter(NSString *value) {
    NSNumber *type = filterTypes()[value];
    if (!type && ![value isEqualToString:@"none"]) {
        return [NSString stringWithFormat:@"unknown colour filter '%@'", value];
    }
    SetTypeFn setType = sym(ma, "MADisplayFilterPrefSetType");
    SetCategoryFn setEnabled = sym(ma, "MADisplayFilterPrefSetCategoryEnabled");
    if (setType && setEnabled) {
        if (type) {
            setType(kColorCategory, type.longValue);
        }
        setEnabled(kColorCategory, type != nil);
        return nil;
    }
    SetBoolFn gray = sym(ax, "_AXSGrayscaleSetEnabled");
    if (gray && (!type || type.longValue == 1)) {
        gray(type != nil);
        return nil;
    }

    return @"colour filters aren't available on this runtime";
}

static NSString *setToggle(NSString *key, BOOL on) {
    NSArray<NSString *> *names = toggles()[key];
    if (!names) {
        return [NSString stringWithFormat:@"unknown setting '%@'", key];
    }
    SetBoolFn set = sym(ax, names[1].UTF8String);
    if (!set) {
        return [NSString stringWithFormat:@"%@ isn't available on this runtime", key];
    }
    if ([key isEqualToString:@"voiceover"] && on) {
        // Skip the first-run gestures sheet that would cover the app under test.
        CFPreferencesSetAppValue(CFSTR("VoiceOverTouchUserHasReadNoHomeButtonGestureDescription"),
                                 kCFBooleanTrue, CFSTR("com.apple.Accessibility"));
        CFPreferencesAppSynchronize(CFSTR("com.apple.Accessibility"));
    }
    set(on);

    return nil;
}

static void printState(void) {
    NSMutableDictionary *state = [NSMutableDictionary dictionary];
    [toggles() enumerateKeysAndObjectsUsingBlock:^(NSString *key, NSArray<NSString *> *names, BOOL *stop) {
        GetBoolFn get = sym(ax, names[0].UTF8String);
        state[key] = get ? (get() ? @YES : @NO) : NSNull.null;
    }];
    state[@"color_filter"] = colorFilter();
    NSData *json = [NSJSONSerialization dataWithJSONObject:state options:NSJSONWritingSortedKeys error:NULL];
    fwrite(json.bytes, 1, json.length, stdout);
    fputc('\n', stdout);
    fflush(stdout);
}

int runA11y(int argc, const char **argv) {
    ax = dlopen("/usr/lib/libAccessibility.dylib", RTLD_NOW);
    ma = dlopen("/System/Library/Frameworks/MediaAccessibility.framework/MediaAccessibility", RTLD_NOW);
    if (!ax) {
        fprintf(stderr, "libAccessibility isn't available\n");
        return 1;
    }
    if (argc == 3 && strcmp(argv[2], "get") == 0) {
        printState();
        return 0;
    }
    if (argc == 5 && strcmp(argv[2], "set") == 0) {
        NSString *key = @(argv[3]);
        NSString *value = @(argv[4]);
        NSString *error = [key isEqualToString:@"color_filter"]
            ? setColorFilter(value)
            : setToggle(key, [value isEqualToString:@"1"] || [value isEqualToString:@"true"]);
        if (error) {
            fprintf(stderr, "%s\n", error.UTF8String);
            return 1;
        }
        // The setters post their change notifications from the run loop.
        CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0.2, false);
        printState();
        return 0;
    }
    fprintf(stderr, "usage: argus-sim-input a11y get | set <key> <value>\n");

    return 2;
}
