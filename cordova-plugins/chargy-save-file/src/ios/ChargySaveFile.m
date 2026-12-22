#import <UIKit/UIKit.h>

#import "ChargySaveFile.h"

/**
 * Saves a file where the user wants it, through the system's own document picker.
 * The picker exports a file, not bytes, so the data is first written to a temporary directory.
 */
@interface ChargySaveFile () <UIDocumentPickerDelegate, UIAdaptivePresentationControllerDelegate>

@property (nonatomic, copy)   NSString* pendingCallbackId;
@property (nonatomic, strong) NSURL*    pendingDirectory;

@end

@implementation ChargySaveFile

- (void)sendStatus:(CDVCommandStatus)status
           message:(NSString*)message
        callbackId:(NSString*)callbackId
{
    CDVPluginResult* result = [CDVPluginResult resultWithStatus:status messageAsString:message];
    [self.commandDelegate sendPluginResult:result callbackId:callbackId];
}

- (void)finishWithStatus:(CDVCommandStatus)status message:(NSString*)message
{
    NSString* callbackId = self.pendingCallbackId;
    if (callbackId == nil)
        return;

    [NSFileManager.defaultManager removeItemAtURL:self.pendingDirectory error:nil];
    self.pendingCallbackId = nil;
    self.pendingDirectory  = nil;
    [self sendStatus:status message:message callbackId:callbackId];
}

- (void)save:(CDVInvokedUrlCommand*)command
{
    NSString* fileName = [[command argumentAtIndex:0 withDefault:@"" andClass:NSString.class] lastPathComponent];
    NSString* base64   = [command argumentAtIndex:1 withDefault:@"" andClass:NSString.class];
    NSString* callbackId = command.callbackId;

    [self.commandDelegate runInBackground:^{
        NSData* data = [[NSData alloc] initWithBase64EncodedString:base64 options:0];
        if (fileName.length == 0 || data == nil) {
            [self sendStatus:CDVCommandStatus_ERROR
                     message:@"The file name or the file data is not valid."
                  callbackId:callbackId];
            return;
        }

        NSURL* directory = [[NSURL fileURLWithPath:NSTemporaryDirectory() isDirectory:YES]
                               URLByAppendingPathComponent:NSUUID.UUID.UUIDString isDirectory:YES];
        NSURL* file      = [directory URLByAppendingPathComponent:fileName];
        NSError* error   = nil;

        if (![NSFileManager.defaultManager createDirectoryAtURL:directory
                                    withIntermediateDirectories:YES
                                                     attributes:nil
                                                          error:&error] ||
            ![data writeToURL:file options:NSDataWritingAtomic error:&error]) {
            [self sendStatus:CDVCommandStatus_ERROR
                     message:error.localizedDescription ?: @"The file could not be written."
                  callbackId:callbackId];
            return;
        }

        dispatch_async(dispatch_get_main_queue(), ^{
            // A picker that went away without an answer must not block saving for good.
            [self finishWithStatus:CDVCommandStatus_OK message:@"cancelled"];

            self.pendingCallbackId = callbackId;
            self.pendingDirectory  = directory;

            UIDocumentPickerViewController* picker;
            if (@available(iOS 14.0, *))
                picker = [[UIDocumentPickerViewController alloc] initForExportingURLs:@[ file ] asCopy:YES];
            else
                picker = [[UIDocumentPickerViewController alloc] initWithURL:file
                                                                      inMode:UIDocumentPickerModeExportToService];
            picker.delegate = self;
            picker.presentationController.delegate = self;
            [self.viewController presentViewController:picker animated:YES completion:nil];
        });
    }];
}

- (void)documentPicker:(UIDocumentPickerViewController*)controller
didPickDocumentsAtURLs:(NSArray<NSURL*>*)urls
{
    [self finishWithStatus:CDVCommandStatus_OK message:@"saved"];
}

/** Swiping the dialog away: inside a folder iOS offers no cancel button. */
- (void)presentationControllerDidDismiss:(UIPresentationController*)presentationController
{
    [self finishWithStatus:CDVCommandStatus_OK message:@"cancelled"];
}

- (void)documentPickerWasCancelled:(UIDocumentPickerViewController*)controller
{
    [self finishWithStatus:CDVCommandStatus_OK message:@"cancelled"];
}

@end
