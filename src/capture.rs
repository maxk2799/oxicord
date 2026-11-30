//! Screen sharing (macOS).
//!
//! WKWebView asks its UI delegate before a page may capture the screen, through a method that is not in the
//! public headers (`_webView:requestDisplayCapturePermissionForOrigin:…`). wry's delegate doesn't answer it, and
//! an unanswered request is denied, so Discord's "Share Your Screen" failed. Add the method to wry's delegate
//! class and let WebKit show its picker, where the user chooses a screen or a window as in Safari.

use std::ffi::c_char;

use block2::Block;
use objc2::ffi;
use objc2::runtime::{AnyClass, AnyObject, Bool, Imp, Sel};
use objc2::{msg_send, sel};
use wry::WebViewExtMacOS;

/// `WKDisplayCapturePermissionDecisionScreenPrompt`: ask the user which screen or window to share.
const SCREEN_PROMPT: isize = 1;

unsafe extern "C-unwind" fn request_display_capture(
    _this: *mut AnyObject,
    _cmd: Sel,
    _webview: *mut AnyObject,
    _origin: *mut AnyObject,
    _frame: *mut AnyObject,
    _system_audio: Bool,
    decision: *mut Block<dyn Fn(isize)>,
) {
    // SAFETY: WebKit passes a live decision block that takes one NSInteger.
    if let Some(decision) = unsafe { decision.as_ref() } {
        decision.call((SCREEN_PROMPT,));
    }
}

pub fn enable(webview: &wry::WebView) {
    let wk = webview.webview();
    // SAFETY: plain Objective-C calls on the live WKWebView, on the main thread. class_addMethod leaves an
    // existing implementation alone, so this is a no-op if wry ever answers the request itself.
    unsafe {
        let delegate: *mut AnyObject = msg_send![&*wk, UIDelegate];
        if delegate.is_null() {
            return;
        }
        let class = ffi::object_getClass(delegate) as *mut AnyClass;
        let name = sel!(_webView:requestDisplayCapturePermissionForOrigin:initiatedByFrame:withSystemAudio:decisionHandler:);
        let imp: Imp = std::mem::transmute(request_display_capture as unsafe extern "C-unwind" fn(_, _, _, _, _, _, _));
        let types = c"v@:@@@B@?".as_ptr() as *const c_char;
        ffi::class_addMethod(class, name, imp, types);
    }
}
