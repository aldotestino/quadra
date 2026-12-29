//! Notifications. Windows only shows the ones of the installed app, whose name and icon the
//! installer writes in the registry.
//!
//! A click opens a `buste-paga:` link, which starts the app again with it. `answer` passes it
//! to the window that is already open, if there's one.

use std::{
    hash::{DefaultHasher, Hash, Hasher},
    time::Duration,
};

use serde_json::{Value, json};
use windows::{
    Data::Xml::Dom::XmlDocument,
    UI::Notifications::{NotificationSetting, ToastNotification, ToastNotificationManager, ToastNotifier},
    Win32::UI::WindowsAndMessaging::{ASFW_ANY, AllowSetForegroundWindow},
    core::HSTRING,
};

use crate::{control, library, settings::Settings, update};

/// `scripts/installer.iss` gives it a name and an icon.
pub const ID: &str = "ai.aldotestino.buste-paga";
const LINK: &str = "buste-paga:";

fn notifier() -> Option<ToastNotifier> {
    update::installed().ok()?;
    ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(ID)).ok()
}

/// The link for what a notification is about. Its text is written in hexadecimal, so that
/// nothing in it has a meaning for a link.
pub fn link(about: &Value) -> String {
    about.to_string().bytes().fold(LINK.to_string(), |link, byte| link + &format!("{byte:02x}"))
}

/// What a link is about, which is nothing when it can't be read, or `None` when it's not one
/// of these. Any page can have a link, so all it does is say which payslip to show.
pub fn about(link: &str) -> Option<Value> {
    // Windows can add a slash to it.
    let text = link.strip_prefix(LINK)?.trim_matches('/').as_bytes();
    let bytes: Option<Vec<u8>> =
        text.chunks(2).map(|pair| u8::from_str_radix(std::str::from_utf8(pair).ok()?, 16).ok()).collect();
    Some(bytes.and_then(|bytes| serde_json::from_slice(&bytes).ok()).unwrap_or_default())
}

/// Gives what the app was started for to the window that is open already. Returns whether
/// there was one: a second one would only be in its way.
pub fn answer(arguments: &[String]) -> bool {
    let about = match arguments {
        [] if update::installed().is_ok() => None,
        [link] => match about(link) {
            Some(about) => Some(about),
            None => return false,
        },
        _ => return false,
    };
    // Only the program that the person has just started can bring another one to the front.
    // SAFETY: it takes no pointers.
    let _ = unsafe { AllowSetForegroundWindow(ASFW_ANY) };
    let request = match &about {
        Some(about) => json!({ "type": "news", "about": about }),
        None => json!({ "type": "show" }),
    };
    if matches!(control::send(&request.to_string()), Ok(Some(_))) {
        return true;
    }
    if let Some(about) = about {
        library::open_news(about);
    }
    false
}

/// Whether Windows lets the app send them. It doesn't ask anyone: they are on until someone
/// turns them off.
pub fn ask() -> Result<(), String> {
    // Before the first notification Windows doesn't know the app, and has nothing to say.
    match notifier().and_then(|notifier| notifier.Setting().ok()) {
        None | Some(NotificationSetting::Enabled) => Ok(()),
        Some(_) => {
            Err("Windows blocca le notifiche di Buste Paga. Consentile in Impostazioni → Sistema → Notifiche.".into())
        }
    }
}

/// A notification's name for Windows, which only takes short ones.
fn tag(id: &str) -> HSTRING {
    let mut hasher = DefaultHasher::new();
    id.hash(&mut hasher);
    format!("{:016x}", hasher.finish()).into()
}

/// The ones still in the notification centre.
fn delivered() -> Vec<HSTRING> {
    let all = ToastNotificationManager::History().and_then(|history| history.GetHistoryWithId(&HSTRING::from(ID)));
    all.map(|all| all.into_iter().filter_map(|one| one.Tag().ok()).collect()).unwrap_or_default()
}

/// What Windows shows, in the XML that it reads.
pub fn toast(title: &str, body: &str, link: &str) -> windows::core::Result<XmlDocument> {
    let escaped = |text: &str| text.replace('&', "&amp;").replace('<', "&lt;").replace('"', "&quot;");
    let document = XmlDocument::new()?;
    document.LoadXml(&HSTRING::from(format!(
        r#"<toast activationType="protocol" launch="{}"><visual><binding template="ToastGeneric"><text>{}</text><text>{}</text></binding></visual></toast>"#,
        escaped(link),
        escaped(title),
        escaped(body),
    )))?;
    Ok(document)
}

/// Sends the notifications in `news`, except those still in the notification centre, unless
/// they are off in the settings.
/// `News.ts` has their shape.
pub fn send(news: &Value) -> Result<(), String> {
    let news = news.as_array().map(Vec::as_slice).unwrap_or_default();
    if news.is_empty() || !Settings::load().notifications {
        return Ok(());
    }
    let notifier = notifier().ok_or("notifications only work in the installed app")?;
    let delivered = delivered();
    for one in news {
        let text = |name: &str| one[name].as_str().unwrap_or_default();
        let tag = tag(text("id"));
        if delivered.contains(&tag) {
            continue;
        }
        let show = || {
            let content = toast(text("title"), text("body"), &link(&one["about"]))?;
            let toast = ToastNotification::CreateToastNotification(&content)?;
            toast.SetTag(&tag)?;
            notifier.Show(&toast)
        };
        show().map_err(|error| error.message())?;
    }
    // They leave in the background.
    std::thread::sleep(Duration::from_secs(1));
    Ok(())
}
