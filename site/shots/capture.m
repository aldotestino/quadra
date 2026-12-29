// Loaded into the app by `site/shots.sh`: makes it draw as on a Retina display, whatever
// the Mac has, and saves what it drew.
//
// To save the window, write a PNG's path in the file that `SHOT_REQUEST` names. A size
// instead, such as `760x900`, is what the window becomes. That file is deleted once done.

#import <AppKit/AppKit.h>
#import <Metal/Metal.h>
#import <QuartzCore/CAMetalLayer.h>
#import <objc/runtime.h>

static const CGFloat SCALE = 2;
static id<MTLTexture> latest;
static id<CAMetalDrawable> (*nextDrawable)(id, SEL);

static CGFloat scaleFactor(id self, SEL _cmd) { return SCALE; }

static id<CAMetalDrawable> keepDrawable(id self, SEL _cmd) {
    id<CAMetalDrawable> drawable = nextDrawable(self, _cmd);
    if (drawable) latest = drawable.texture;
    return drawable;
}

/// macOS draws the window's buttons, so they aren't in what the app draws.
static void drawButtons(CGContextRef context, CGFloat height) {
    const CGFloat colors[3][3] = {{0xff, 0x5f, 0x57}, {0xfe, 0xbc, 0x2e}, {0x28, 0xc8, 0x40}};
    for (int i = 0; i < 3; i++) {
        CGContextSetRGBFillColor(context, colors[i][0] / 255, colors[i][1] / 255, colors[i][2] / 255, 1);
        CGContextFillEllipseInRect(context, CGRectMake((20 + i * 23) * SCALE, height - 32 * SCALE, 12 * SCALE, 12 * SCALE));
    }
}

static BOOL save(NSString *path) {
    id<MTLTexture> texture = latest;
    if (!texture) return NO;
    NSUInteger width = texture.width, height = texture.height, stride = width * 4;
    id<MTLBuffer> buffer = [texture.device newBufferWithLength:stride * height options:MTLResourceStorageModeShared];
    id<MTLCommandBuffer> commands = [[texture.device newCommandQueue] commandBuffer];
    id<MTLBlitCommandEncoder> blit = [commands blitCommandEncoder];
    [blit copyFromTexture:texture sourceSlice:0 sourceLevel:0 sourceOrigin:MTLOriginMake(0, 0, 0)
               sourceSize:MTLSizeMake(width, height, 1) toBuffer:buffer destinationOffset:0
          destinationBytesPerRow:stride destinationBytesPerImage:stride * height];
    [blit endEncoding];
    [commands commit];
    [commands waitUntilCompleted];

    // The app's colors are sRGB.
    CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGContextRef context = CGBitmapContextCreate(buffer.contents, width, height, 8, stride, space,
                                                 kCGImageAlphaNoneSkipFirst | kCGBitmapByteOrder32Little);
    drawButtons(context, height);
    CGImageRef image = CGBitmapContextCreateImage(context);
    NSData *png = [[[NSBitmapImageRep alloc] initWithCGImage:image] representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
    CGImageRelease(image);
    CGContextRelease(context);
    CGColorSpaceRelease(space);
    return [png writeToFile:path atomically:YES];
}

static BOOL resize(NSSize size) {
    for (NSWindow *window in NSApp.windows) {
        if (window.isVisible && window.title.length > 0) {
            [window setContentSize:size];
            return YES;
        }
    }
    return NO;
}

__attribute__((constructor)) static void start(void) {
    const char *name = getenv("SHOT_REQUEST");
    if (!name) return;
    NSString *request = @(name);
    method_setImplementation(class_getInstanceMethod(NSScreen.class, @selector(backingScaleFactor)), (IMP)scaleFactor);
    method_setImplementation(class_getInstanceMethod(NSWindow.class, @selector(backingScaleFactor)), (IMP)scaleFactor);
    Method method = class_getInstanceMethod(CAMetalLayer.class, @selector(nextDrawable));
    nextDrawable = (void *)method_setImplementation(method, (IMP)keepDrawable);
    dispatch_async(dispatch_get_main_queue(), ^{
        [NSTimer scheduledTimerWithTimeInterval:0.1 repeats:YES block:^(NSTimer *timer) {
            NSString *path = [NSString stringWithContentsOfFile:request encoding:NSUTF8StringEncoding error:nil];
            path = [path stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
            int width, height;
            BOOL isSize = path && sscanf(path.UTF8String, "%dx%d", &width, &height) == 2;
            if (path.length > 0 && (isSize ? resize(NSMakeSize(width, height)) : save(path)))
                [NSFileManager.defaultManager removeItemAtPath:request error:nil];
        }];
    });
}
