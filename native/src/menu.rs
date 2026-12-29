//! The menu bar, and the shortcuts it shows. Windows has the shortcuts, with `Ctrl` for the
//! command key, and no menu bar: what else is in it is in the app's settings.

use effect_gpui::gpui_kit::{self, Action, App, KeyBinding, Window, actions};
#[cfg(target_os = "macos")]
use effect_gpui::{
    app::Quit,
    gpui_kit::{Menu, MenuItem, OsAction, SystemMenuType, component::input},
};
#[cfg(target_os = "macos")]
use objc2::{AnyThread, MainThreadMarker, runtime::AnyObject};
#[cfg(target_os = "macos")]
use objc2_app_kit::{
    NSAboutPanelOptionApplicationName, NSAboutPanelOptionApplicationVersion, NSAboutPanelOptionCredits,
    NSAboutPanelOptionVersion, NSApplication, NSFont, NSFontAttributeName, NSForegroundColorAttributeName, NSColor,
    NSMutableParagraphStyle, NSParagraphStyleAttributeName, NSTextAlignment,
};
#[cfg(target_os = "macos")]
use objc2_foundation::{NSAttributedString, NSDictionary, NSString, ns_string};
use serde_json::json;

use crate::library;
#[cfg(target_os = "macos")]
use crate::update;

/// Something the app does by itself. `src/app/Menu.ts` knows the names.
#[derive(Clone, PartialEq, Debug, Action)]
#[action(namespace = buste_paga, no_json)]
struct Choose(&'static str);

/// Opens a page in the browser.
#[cfg(target_os = "macos")]
#[derive(Clone, PartialEq, Debug, Action)]
#[action(namespace = buste_paga, no_json)]
struct Browse(&'static str);

actions!(buste_paga, [Close]);
#[cfg(target_os = "macos")]
actions!(buste_paga, [About, Hide, HideOthers, ShowAll, Minimize, Zoom]);

#[cfg(target_os = "macos")]
const NAME: &str = "Buste Paga";

/// The first shortcut of an item is the one its menu shows.
const SHORTCUTS: [(&str, &str); 16] = [
    ("secondary-,", "settings"),
    ("secondary-o", "add"),
    ("secondary-1", "overview"),
    ("secondary-2", "changes"),
    ("secondary-3", "pdf"),
    ("secondary-4", "summary"),
    ("secondary-5", "forecast"),
    ("secondary-6", "lines"),
    ("secondary-shift-h", "hide"),
    ("secondary-+", "zoom-in"),
    ("secondary-=", "zoom-in"),
    ("secondary-shift-=", "zoom-in"),
    ("secondary--", "zoom-out"),
    ("secondary-0", "fit-page"),
    ("secondary-9", "fit-width"),
    ("secondary-shift-o", "folder"),
];

#[cfg(target_os = "macos")]
fn menus() -> [Menu; 6] {
    let choose = |name: &'static str, item| MenuItem::action(name, Choose(item));
    [
        Menu::new(NAME).items([
            MenuItem::action(format!("Informazioni su {NAME}"), About),
            choose("Cerca aggiornamenti…", "update"),
            MenuItem::separator(),
            choose("Impostazioni…", "settings"),
            MenuItem::separator(),
            MenuItem::os_submenu("Servizi", SystemMenuType::Services),
            MenuItem::separator(),
            MenuItem::action(format!("Nascondi {NAME}"), Hide),
            MenuItem::action("Nascondi altre", HideOthers),
            MenuItem::action("Mostra tutte", ShowAll),
            MenuItem::separator(),
            MenuItem::action(format!("Esci da {NAME}"), Quit),
        ]),
        Menu::new("File").items([
            choose("Aggiungi PDF…", "add"),
            choose("Apri la cartella nel Finder", "folder"),
            MenuItem::separator(),
            MenuItem::action("Chiudi finestra", Close),
        ]),
        Menu::new("Composizione").items([
            MenuItem::os_action("Annulla", input::Undo, OsAction::Undo),
            MenuItem::os_action("Ripristina", input::Redo, OsAction::Redo),
            MenuItem::separator(),
            MenuItem::os_action("Taglia", input::Cut, OsAction::Cut),
            MenuItem::os_action("Copia", input::Copy, OsAction::Copy),
            MenuItem::os_action("Incolla", input::Paste, OsAction::Paste),
            MenuItem::separator(),
            MenuItem::os_action("Seleziona tutto", input::SelectAll, OsAction::SelectAll),
        ]),
        Menu::new("Vista").items([
            choose("Panoramica", "overview"),
            choose("Cosa è cambiato", "changes"),
            choose("PDF e voci", "pdf"),
            choose("In breve", "summary"),
            choose("Previsione", "forecast"),
            choose("Voci", "lines"),
            MenuItem::separator(),
            // One item for both ways: the menu doesn't know which one the window is in.
            choose("Nascondi o mostra gli importi", "hide"),
            MenuItem::separator(),
            choose("Ingrandisci", "zoom-in"),
            choose("Riduci", "zoom-out"),
            choose("Pagina intera", "fit-page"),
            choose("Larghezza pagina", "fit-width"),
            // macOS adds the one for the full screen.
        ]),
        Menu::new("Finestra").items([
            MenuItem::action("Contrai", Minimize),
            MenuItem::action("Ridimensiona", Zoom),
        ]),
        Menu::new("Aiuto").items([
            MenuItem::action("Novità delle versioni", Browse(update::RELEASES)),
            MenuItem::action(format!("{NAME} su GitHub"), Browse(update::SITE)),
        ]),
    ]
}

/// Changes the window, once GPUI is done with the action that asked for it.
fn on_window<A: Action>(cx: &mut App, change: fn(&mut Window)) {
    cx.on_action(move |_: &A, cx| {
        cx.defer(move |cx| {
            if let Some(window) = cx.active_window() {
                let _ = window.update(cx, |_, window, _| change(window));
            }
        });
    });
}

/// A shortcut. `secondary` in it is the command key, or `Ctrl` on Windows.
fn shortcut<A: Action>(keys: &str, action: A, cx: &App) -> KeyBinding {
    KeyBinding::load(keys, Box::new(action), None, false, None, cx).expect("a shortcut that can't be read")
}

pub fn install(cx: &mut App) {
    cx.on_action(|Choose(item), _| library::emit("menu", json!(item)));
    on_window::<Close>(cx, Window::remove_window);
    cx.bind_keys(SHORTCUTS.map(|(keys, item)| shortcut(keys, Choose(item), cx)));
    cx.bind_keys([shortcut("secondary-w", Close, cx)]);
    #[cfg(target_os = "macos")]
    install_bar(cx);
}

#[cfg(target_os = "macos")]
fn install_bar(cx: &mut App) {
    cx.on_action(|Browse(page), cx| cx.open_url(page));
    cx.on_action(|_: &About, cx| about(cx));
    cx.on_action(|_: &Hide, cx| cx.hide());
    cx.on_action(|_: &HideOthers, cx| cx.hide_other_apps());
    cx.on_action(|_: &ShowAll, cx| cx.unhide_other_apps());
    on_window::<Minimize>(cx, |window| window.minimize_window());
    on_window::<Zoom>(cx, |window| window.zoom_window());
    cx.bind_keys([
        KeyBinding::new("cmd-h", Hide, None),
        KeyBinding::new("alt-cmd-h", HideOthers, None),
        KeyBinding::new("cmd-m", Minimize, None),
    ]);

    // AppKit may call back into GPUI, so wait until GPUI is done with this turn.
    cx.spawn(async move |cx| {
        cx.update(|cx| cx.set_menus(menus()));
        // macOS adds its own items to these two, such as the search in Help.
        let Some(main) = MainThreadMarker::new() else { return };
        let app = NSApplication::sharedApplication(main);
        let menu = |title: &str| app.mainMenu()?.itemWithTitle(&NSString::from_str(title))?.submenu();
        app.setWindowsMenu(menu("Finestra").as_deref());
        app.setHelpMenu(menu("Aiuto").as_deref());
    })
    .detach();
}

/// Opens the system's own panel about the app.
#[cfg(target_os = "macos")]
fn about(cx: &mut App) {
    cx.spawn(async move |_| {
        let Some(main) = MainThreadMarker::new() else { return };
        let version = update::current().unwrap_or_else(|| "in sviluppo".into());
        // SAFETY: AppKit's own constants, each with the type it asks for.
        unsafe {
            let centered = NSMutableParagraphStyle::new();
            centered.setAlignment(NSTextAlignment::Center);
            let (font, color) = (NSFont::systemFontOfSize(11.), NSColor::secondaryLabelColor());
            let style = NSDictionary::from_slices::<NSString>(
                &[NSParagraphStyleAttributeName, NSFontAttributeName, NSForegroundColorAttributeName],
                &[&*centered as &AnyObject, &*font, &*color],
            );
            let credits = NSAttributedString::initWithString_attributes(
                NSAttributedString::alloc(),
                ns_string!("Le tue buste paga, spiegate voce per voce.\nI PDF restano su questo Mac."),
                Some(&style),
            );
            let options = NSDictionary::from_slices::<NSString>(
                &[
                    NSAboutPanelOptionApplicationName,
                    NSAboutPanelOptionApplicationVersion,
                    // The build number, which is the same as the version.
                    NSAboutPanelOptionVersion,
                    NSAboutPanelOptionCredits,
                ],
                &[
                    &*NSString::from_str(NAME) as &AnyObject,
                    &*NSString::from_str(&version),
                    ns_string!(""),
                    &*credits,
                ],
            );
            NSApplication::sharedApplication(main).orderFrontStandardAboutPanelWithOptions(&options);
        }
    })
    .detach();
}
