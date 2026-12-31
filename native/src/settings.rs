//! What the person chose, kept with the app's other files.

use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
};

use effect_gpui::gpui_kit::{App, Window, WindowAppearance};
use serde_json::{Value, json};

use crate::control;

#[derive(Clone, Copy, Default, PartialEq, Debug)]
pub enum Theme {
    #[default]
    System,
    Light,
    Dark,
}

impl Theme {
    pub fn parse(name: &str) -> Option<Self> {
        Some(match name {
            "system" => Self::System,
            "light" => Self::Light,
            "dark" => Self::Dark,
            _ => return None,
        })
    }

    pub fn name(self) -> &'static str {
        match self {
            Self::System => "system",
            Self::Light => "light",
            Self::Dark => "dark",
        }
    }

    pub fn is_dark(self, window: &Window) -> bool {
        match self {
            Self::System => matches!(window.appearance(), WindowAppearance::Dark | WindowAppearance::VibrantDark),
            Self::Light => false,
            Self::Dark => true,
        }
    }

    /// Makes the window's buttons and the system's dialogs match. On Windows only the title
    /// bar can, and the `library` element does it.
    #[cfg(windows)]
    pub fn apply(self, cx: &mut App) {
        cx.defer(|cx| cx.refresh_windows());
    }

    /// Makes the window's buttons and the system's dialogs match.
    #[cfg(target_os = "macos")]
    pub fn apply(self, cx: &mut App) {
        use objc2::MainThreadMarker;
        use objc2_app_kit::{NSAppearance, NSAppearanceNameAqua, NSAppearanceNameDarkAqua, NSApplication};

        // AppKit calls back into GPUI, so wait until GPUI is done with this turn.
        cx.spawn(async move |cx| {
            // SAFETY: AppKit's own constants.
            let name = unsafe {
                match self {
                    Self::System => None,
                    Self::Light => Some(NSAppearanceNameAqua),
                    Self::Dark => Some(NSAppearanceNameDarkAqua),
                }
            };
            if let Some(main) = MainThreadMarker::new() {
                let appearance = name.and_then(NSAppearance::appearanceNamed);
                NSApplication::sharedApplication(main).setAppearance(appearance.as_deref());
            }
            cx.update(|cx| cx.refresh_windows());
        })
        .detach();
    }
}

/// What was typed in the fields of each year: the year, then a field's name and its text.
pub type Typed = BTreeMap<String, BTreeMap<String, String>>;

#[derive(Clone, PartialEq, Debug)]
pub struct Settings {
    pub theme: Theme,
    /// Whether to look for new payslips on Deel without being asked.
    pub auto_sync: bool,
    /// Whether to send notifications about what that finds.
    pub notifications: bool,
    /// Where the payslips are, when it isn't the usual place.
    pub folder: Option<PathBuf>,
    /// Whether every figure is written as dots, to show the app to someone.
    pub hide_amounts: bool,
    /// The things to check that were put away, by their sentence.
    pub dismissed: Vec<String>,
    /// What the person wrote for each year's 730, as it was typed. The app knows the fields.
    pub declared: Typed,
    /// The folder whose payslips that was written for. Another folder's aren't given it.
    pub declared_for: Option<PathBuf>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            theme: Theme::default(),
            auto_sync: false,
            notifications: true,
            folder: None,
            hide_amounts: false,
            dismissed: Vec::new(),
            declared: Typed::new(),
            declared_for: None,
        }
    }
}

/// The texts of a list, without what isn't one.
pub fn texts(list: &Value) -> Vec<String> {
    list.as_array().into_iter().flatten().filter_map(|text| text.as_str().map(String::from)).collect()
}

/// The texts of each year's fields, without what isn't one, and without a year that has none.
pub fn typed(years: &Value) -> Typed {
    let fields = |year: &Value| -> BTreeMap<String, String> {
        year.as_object()
            .into_iter()
            .flatten()
            .filter_map(|(name, text)| Some((name.clone(), text.as_str()?.to_string())))
            .collect()
    };
    years
        .as_object()
        .into_iter()
        .flatten()
        .map(|(year, typed)| (year.clone(), fields(typed)))
        .filter(|(_, typed)| !typed.is_empty())
        .collect()
}

/// A file next to the settings.
pub fn beside(name: &str) -> PathBuf {
    control::path().with_file_name(name)
}

/// Writes a file next to the settings, whole or not at all.
pub fn write(path: &Path, content: &Value) -> Result<(), String> {
    let staged = path.with_extension("tmp");
    path.parent()
        .map_or(Ok(()), std::fs::create_dir_all)
        .and_then(|()| std::fs::write(&staged, content.to_string()))
        .and_then(|()| std::fs::rename(&staged, path))
        .map_err(|error| error.to_string())
}

impl Settings {
    /// What was saved. Anything missing or unreadable gets its default.
    pub fn load() -> Self {
        let saved = std::fs::read_to_string(beside("settings.json"))
            .ok()
            .and_then(|text| serde_json::from_str::<Value>(&text).ok())
            .unwrap_or_default();
        Self {
            theme: saved["theme"].as_str().and_then(Theme::parse).unwrap_or_default(),
            auto_sync: saved["autoSync"].as_bool().unwrap_or_default(),
            notifications: saved["notifications"].as_bool().unwrap_or(true),
            folder: saved["folder"].as_str().map(PathBuf::from),
            hide_amounts: saved["hideAmounts"].as_bool().unwrap_or_default(),
            dismissed: texts(&saved["dismissed"]),
            declared: typed(&saved["declared"]),
            declared_for: saved["declaredFor"].as_str().map(PathBuf::from),
        }
    }

    pub fn json(&self) -> Value {
        json!({
            "theme": self.theme.name(),
            "autoSync": self.auto_sync,
            "notifications": self.notifications,
            "folder": self.folder,
            "hideAmounts": self.hide_amounts,
            "dismissed": self.dismissed,
            "declared": self.declared,
            "declaredFor": self.declared_for,
        })
    }

    /// What the window is told when it opens on a folder. What was written for the 730s was
    /// about the payslips of one folder: the window of another one, chosen since or set by
    /// `QUADRA_DIR`, opens without it.
    pub fn told(&self, folder: &Path) -> Value {
        let mut settings = self.json();
        if self.declared_for.as_deref() != Some(folder) {
            settings["declared"] = json!({});
        }
        settings
    }

    pub fn save(&self) -> Result<(), String> {
        write(&beside("settings.json"), &self.json())
    }
}
