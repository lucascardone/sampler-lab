// The language of the words the Rust side shows: error messages, the tray menu and the names
// of files and folders it creates. The UI picks the language (Ajustes → Idioma, kept in the
// webview's localStorage) and tells us with `app_set_language` at startup and on every change.
// Until then (and for anything that isn't "en") it is Spanish, the app's first language.
//
// Every user-facing string is written with `tr!("español", "English", args…)`, which formats
// whichever one applies, so both texts live side by side where they are used.

use std::sync::atomic::{AtomicBool, Ordering};

// Tests run in parallel and some check Spanish messages, so under test the language is per
// thread; the app itself has one language for every thread.
#[cfg(not(test))]
static ENGLISH: AtomicBool = AtomicBool::new(false);
#[cfg(test)]
thread_local! {
    static ENGLISH: AtomicBool = const { AtomicBool::new(false) };
}

/// True when the user picked English.
pub fn english() -> bool {
    #[cfg(not(test))]
    return ENGLISH.load(Ordering::Relaxed);
    #[cfg(test)]
    return ENGLISH.with(|e| e.load(Ordering::Relaxed));
}

/// "en" → English; anything else → Spanish.
pub fn set(lang: &str) {
    let en = lang == "en";
    #[cfg(not(test))]
    ENGLISH.store(en, Ordering::Relaxed);
    #[cfg(test)]
    ENGLISH.with(|e| e.store(en, Ordering::Relaxed));
}

/// `tr!("No se pudo abrir {name}", "Couldn't open {name}")` → a `String` in the current
/// language. Extra arguments are passed to both format strings.
#[macro_export]
macro_rules! tr {
    ($es:literal, $en:literal $(, $arg:expr)* $(,)?) => {
        if $crate::i18n::english() { format!($en $(, $arg)*) } else { format!($es $(, $arg)*) }
    };
}

/// The UI tells us its language: switch, and relabel what is already on screen (the tray).
#[tauri::command]
pub fn app_set_language(app: tauri::AppHandle, lang: String) {
    set(&lang);
    crate::capture::relabel_tray(&app);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn picks_the_language_and_formats_both() {
        let name = "Bombo";
        set("en");
        assert_eq!(tr!("No se pudo abrir {name}", "Couldn't open {name}"), "Couldn't open Bombo");
        assert_eq!(tr!("{} MB como máximo", "{} MB at most", 3), "3 MB at most");
        set("es");
        assert_eq!(tr!("No se pudo abrir {name}", "Couldn't open {name}"), "No se pudo abrir Bombo");
        set("fr");
        assert!(!english());
    }
}
