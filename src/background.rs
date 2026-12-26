//! Sound while the window is hidden or behind others (macOS).
//!
//! WebKit treats a page in a hidden window like a background browser tab: it refuses to start new audio
//! (`play()` fails with NotAllowedError), so Discord's notification sounds and the voices of people in a call went
//! silent whenever Oxicord wasn't in front. A chat app has to keep making sound in the background, as the desktop
//! app does, so turn those restrictions off. The switches are WebKit preferences that are not in the public
//! headers; each is set only if this WebKit has it.

use objc2::runtime::{AnyObject, Bool, Sel};
use objc2::{msg_send, sel};
use wry::WebViewExtMacOS;

unsafe fn set_flag(target: *mut AnyObject, setter: Sel, value: bool) -> bool {
    // SAFETY (caller): target is a live Objective-C object; the setter takes one BOOL.
    unsafe {
        let responds: Bool = msg_send![target, respondsToSelector: setter];
        if !responds.as_bool() {
            return false;
        }
        let send: unsafe extern "C-unwind" fn(*mut AnyObject, Sel, Bool) =
            std::mem::transmute(objc2::ffi::objc_msgSend as unsafe extern "C-unwind" fn());
        send(target, setter, Bool::new(value));
        true
    }
}

pub fn keep_sound(webview: &wry::WebView) -> Vec<&'static str> {
    let wk = webview.webview();
    let mut applied = Vec::new();
    // SAFETY: plain Objective-C calls on the live WKWebView and its preferences, on the main thread.
    unsafe {
        let wk_ptr = &*wk as *const _ as *mut AnyObject;
        let config: *mut AnyObject = msg_send![wk_ptr, configuration];
        let prefs: *mut AnyObject = if config.is_null() { std::ptr::null_mut() } else { msg_send![config, preferences] };
        if !prefs.is_null() {
            for (name, setter, value) in [
                // start audio even when the page isn't visible
                ("requiresPageVisibilityToPlayAudio", sel!(_setRequiresPageVisibilityToPlayAudio:), false),
                // don't cut off what is playing when the window hides
                ("interruptAudioOnPageVisibilityChange", sel!(_setInterruptAudioOnPageVisibilityChangeEnabled:), false),
                // audio elements are never "visible"; let them play
                ("invisibleMediaAutoplayNotPermitted", sel!(_setInvisibleMediaAutoplayNotPermitted:), false),
                // don't nap the page's process while hidden (the gateway and voice need it awake)
                ("pageVisibilityBasedProcessSuppression", sel!(_setPageVisibilityBasedProcessSuppressionEnabled:), false),
            ] {
                if set_flag(prefs, setter, value) {
                    applied.push(name);
                }
            }
        }
        // A window merely covered by others still counts as on screen.
        if set_flag(wk_ptr, sel!(_setWindowOcclusionDetectionEnabled:), false) {
            applied.push("windowOcclusionDetection");
        }
    }
    applied
}
