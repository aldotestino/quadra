//! Notifications. macOS only lets the packaged app send them.

use std::{
    sync::{Mutex, PoisonError, mpsc},
    time::Duration,
};

use block2::{DynBlock, RcBlock};
use objc2::{
    ClassType, define_class, msg_send,
    rc::Retained,
    runtime::{Bool, NSObject, NSObjectProtocol, ProtocolObject},
};
use objc2_foundation::{NSBundle, NSError, NSString};
use objc2_user_notifications::{
    UNAuthorizationOptions, UNMutableNotificationContent, UNNotificationRequest, UNNotificationResponse,
    UNNotificationSound, UNUserNotificationCenter, UNUserNotificationCenterDelegate,
};
use serde_json::Value;

use crate::{library, settings::Settings};

const PATIENCE: Duration = Duration::from_secs(10);

/// Outside the packaged app, asking for it would crash.
fn center() -> Option<Retained<UNUserNotificationCenter>> {
    NSBundle::mainBundle().bundleIdentifier()?;
    Some(UNUserNotificationCenter::currentNotificationCenter())
}

define_class!(
    // SAFETY: `NSObject` has no rules for subclasses, and this one has no `Drop`.
    #[unsafe(super(NSObject))]
    #[name = "BustePagaNews"]
    struct Listener;

    unsafe impl NSObjectProtocol for Listener {}

    unsafe impl UNUserNotificationCenterDelegate for Listener {
        #[unsafe(method(userNotificationCenter:didReceiveNotificationResponse:withCompletionHandler:))]
        fn clicked(&self, _: &UNUserNotificationCenter, response: &UNNotificationResponse, done: &DynBlock<dyn Fn()>) {
            let about = response.notification().request().content().targetContentIdentifier();
            let about = about.and_then(|about| serde_json::from_str(&about.to_string()).ok());
            library::open_news(about.unwrap_or_default());
            done.call(());
        }
    }
);

/// Opens the payslip of a clicked notification from now on.
pub fn listen() {
    let Some(center) = center() else { return };
    let listener: Retained<Listener> = unsafe { msg_send![Listener::class(), new] };
    center.setDelegate(Some(ProtocolObject::from_ref(&*listener)));
    // The center doesn't keep it, and it lasts as long as the app.
    std::mem::forget(listener);
}

/// Asks the person to allow notifications, and waits for the answer. macOS only shows the
/// question the first time, then repeats what they said.
pub fn ask() -> Result<(), String> {
    // Whoever comes while the question is on screen waits for the same answer.
    static ASKING: Mutex<()> = Mutex::new(());
    let _guard = ASKING.lock().unwrap_or_else(PoisonError::into_inner);
    let Some(center) = center() else { return Ok(()) };
    let options = UNAuthorizationOptions::Alert | UNAuthorizationOptions::Sound;
    let (sender, reply) = mpsc::channel();
    center.requestAuthorizationWithOptions_completionHandler(
        options,
        &RcBlock::new(move |allowed: Bool, _: *mut NSError| {
            let _ = sender.send(allowed.as_bool());
        }),
    );
    if reply.recv().unwrap_or(false) {
        Ok(())
    } else {
        Err("macOS blocca le notifiche di Buste Paga. Consentile in Impostazioni di Sistema → Notifiche.".into())
    }
}

/// The ones still in the Notification Center.
fn delivered(center: &UNUserNotificationCenter) -> Vec<String> {
    let (sender, reply) = mpsc::channel();
    center.getDeliveredNotificationsWithCompletionHandler(&RcBlock::new(move |all: std::ptr::NonNull<_>| {
        // SAFETY: macOS passes an array that is valid during the call.
        let all: &objc2_foundation::NSArray<objc2_user_notifications::UNNotification> = unsafe { all.as_ref() };
        let _ = sender.send(all.iter().map(|one| one.request().identifier().to_string()).collect());
    }));
    reply.recv_timeout(PATIENCE).unwrap_or_default()
}

/// Sends the notifications in `news`, except those still in the Notification Center, unless
/// they are off in the settings.
/// `News.ts` has their shape.
pub fn send(news: &Value) -> Result<(), String> {
    let news = news.as_array().map(Vec::as_slice).unwrap_or_default();
    if news.is_empty() || !Settings::load().notifications {
        return Ok(());
    }
    let center = center().ok_or("notifications only work in the packaged app")?;
    let delivered = delivered(&center);
    for one in news {
        let text = |name: &str| one[name].as_str().unwrap_or_default();
        if delivered.iter().any(|id| id == text("id")) {
            continue;
        }
        let content = UNMutableNotificationContent::new();
        content.setTitle(&NSString::from_str(text("title")));
        content.setBody(&NSString::from_str(text("body")));
        content.setSound(Some(&UNNotificationSound::defaultSound()));
        // Only the app reads it, after a click.
        content.setTargetContentIdentifier(Some(&NSString::from_str(&one["about"].to_string())));
        let request = UNNotificationRequest::requestWithIdentifier_content_trigger(
            &NSString::from_str(text("id")),
            &content,
            None,
        );
        let (sender, reply) = mpsc::channel();
        let added = RcBlock::new(move |error: *mut NSError| {
            // SAFETY: macOS passes null or an error that is valid during the call.
            let error = unsafe { error.as_ref() }.map(|error| error.localizedDescription().to_string());
            let _ = sender.send(error);
        });
        center.addNotificationRequest_withCompletionHandler(&request, Some(&added));
        if let Some(error) = reply.recv_timeout(PATIENCE).map_err(|_| "macOS did not answer")? {
            return Err(error);
        }
    }
    Ok(())
}
