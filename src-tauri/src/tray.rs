//! Tray icon: shows what the app is working on and keeps it running while
//! work is left when the window is closed. The rules for "what is left" live
//! in `picturesque_app::work`; this file only draws them.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use picturesque_app::language::{Language, language};
use picturesque_app::ports::events::AppEvent;
use picturesque_app::work::WorkTracker;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{
    AppHandle, Manager, PhysicalPosition, PhysicalSize, WebviewWindow, WebviewWindowBuilder,
    Window, WindowEvent,
};

const MAIN: &str = "main";
const IDLE: &str = "Picturesque Plus";

/// How often the app without a window looks whether work is left.
const LOOK_EVERY: Duration = Duration::from_secs(5);
/// How long nothing must be left before it quits: longer than the critic
/// takes to notice newly analyzed photos.
const QUIT_AFTER: Duration = Duration::from_secs(45);

/// Where the window was when it was closed.
#[derive(Clone, Copy)]
struct Place {
    position: PhysicalPosition<i32>,
    size: PhysicalSize<u32>,
    maximized: bool,
}

/// The tray icon and the work it reports. Absent when the system has no
/// tray, in which case closing the window always quits.
pub struct Tray {
    work: Arc<WorkTracker>,
    status: MenuItem<tauri::Wry>,
    show: MenuItem<tauri::Wry>,
    quit: MenuItem<tauri::Wry>,
    language: Mutex<&'static Language>,
    icon: tauri::tray::TrayIcon,
    closed_at: Mutex<Option<Place>>,
    /// The window was closed while work was left.
    stay: AtomicBool,
}

impl Tray {
    pub fn create(app: &AppHandle, work: Arc<WorkTracker>) -> tauri::Result<Self> {
        let status = MenuItem::with_id(app, "status", IDLE, false, None::<&str>)?;
        // Until the settings are read.
        let language = language("en");
        let show = MenuItem::with_id(app, "show", language.tray.show, true, None::<&str>)?;
        let quit = MenuItem::with_id(app, "quit", language.tray.quit, true, None::<&str>)?;
        let menu = Menu::with_items(
            app,
            &[&status, &PredefinedMenuItem::separator(app)?, &show, &quit],
        )?;
        let mut builder = TrayIconBuilder::with_id("main")
            .tooltip(IDLE)
            .menu(&menu)
            .show_menu_on_left_click(false)
            .on_menu_event(|app, event| match event.id.as_ref() {
                "show" => show_window(app),
                "quit" => app.exit(0),
                _ => {}
            })
            .on_tray_icon_event(|icon, event| {
                if let TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                } = event
                {
                    show_window(icon.app_handle());
                }
            });
        if let Some(image) = app.default_window_icon() {
            builder = builder.icon(image.clone());
        }
        Ok(Self {
            work,
            status,
            show,
            quit,
            language: Mutex::new(language),
            icon: builder.build(app)?,
            closed_at: Mutex::new(None),
            stay: AtomicBool::new(false),
        })
    }

    /// Updates the status line after an event.
    pub fn observe(&self, event: &AppEvent) {
        self.work.observe(event);
        if let AppEvent::LanguageChanged { language } = event {
            self.speak(language);
        } else {
            self.say_work();
        }
    }

    /// Changes the language of the menu.
    pub fn speak(&self, code: &str) {
        let texts = language(code);
        *self.language.lock().expect("language lock") = texts;
        let _ = self.show.set_text(texts.tray.show);
        let _ = self.quit.set_text(texts.tray.quit);
        self.say_work();
    }

    fn say_work(&self) {
        let texts = *self.language.lock().expect("language lock");
        let line = self.work.left().map(|work| (texts.tray.work)(&work));
        let text = line.as_deref().unwrap_or(IDLE);
        let _ = self.status.set_text(text);
        let _ = self.icon.set_tooltip(Some(text));
    }
}

/// Shows the window, made anew if it was closed.
pub fn show_window(app: &AppHandle) {
    let window = match app.get_webview_window(MAIN) {
        Some(window) => window,
        None => match rebuild(app) {
            Ok(window) => window,
            Err(e) => {
                eprintln!("cannot open the window: {e}");
                return;
            }
        },
    };
    let _ = window.show();
    let _ = window.unminimize();
    let _ = window.set_focus();
}

/// The main window from its configuration, where and as large as it was.
fn rebuild(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    let config = app
        .config()
        .app
        .windows
        .iter()
        .find(|w| w.label == MAIN)
        .cloned()
        .unwrap_or_default();
    let window = WebviewWindowBuilder::from_config(app, &config)?.build()?;
    if let Some(tray) = app.try_state::<Arc<Tray>>()
        && let Some(place) = tray.closed_at.lock().expect("place lock").take()
    {
        let _ = window.set_size(place.size);
        let _ = window.set_position(place.position);
        if place.maximized {
            let _ = window.maximize();
        }
    }
    Ok(window)
}

/// Closing the window while work is left keeps the app running in the tray,
/// which brings the window back. The window is really closed, not hidden:
/// its web view takes about 100 MB.
pub fn on_window_event(window: &Window, event: &WindowEvent) {
    if let WindowEvent::CloseRequested { .. } = event
        && let Some(tray) = window.app_handle().try_state::<Arc<Tray>>()
        && tray.work.left().is_some()
    {
        let place = || {
            Ok::<_, tauri::Error>(Place {
                position: window.outer_position()?,
                size: window.inner_size()?,
                maximized: window.is_maximized()?,
            })
        };
        *tray.closed_at.lock().expect("place lock") = place().ok();
        tray.stay.store(true, Ordering::Release);
    }
}

/// Whether the app goes on without a window, asked once the last one is
/// gone. It then quits by itself when nothing is left to do.
pub fn stays(app: &AppHandle) -> bool {
    let Some(tray) = app.try_state::<Arc<Tray>>() else {
        return false;
    };
    let stay = tray.stay.swap(false, Ordering::AcqRel);
    if stay {
        quit_when_done(app.clone(), Arc::clone(&tray));
    }
    stay
}

/// Quits after a while without work, unless the window came back.
fn quit_when_done(app: AppHandle, tray: Arc<Tray>) {
    std::thread::spawn(move || {
        let mut done_since = None;
        loop {
            std::thread::sleep(LOOK_EVERY);
            if app.get_webview_window(MAIN).is_some() {
                return;
            }
            if tray.work.left().is_some() {
                done_since = None;
            } else if done_since.get_or_insert_with(Instant::now).elapsed() >= QUIT_AFTER {
                app.exit(0);
                return;
            }
        }
    });
}
