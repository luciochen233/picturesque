//! Models in memory: loaded on first use, let go when nobody uses them.
//!
//! A loaded model holds from a few megabytes to half a gigabyte. The app
//! needs them while it analyzes photos or searches, which is little of the
//! time it is open, so a model unused for [`KEEP_FOR`] is dropped; the next
//! use loads it again (a second or two, from Core ML's prepared copy).

use std::fmt;
use std::sync::{Arc, Mutex, Weak};

use super::*;

/// How long a model stays in memory after its last use.
pub const KEEP_FOR: Duration = Duration::from_secs(60);
/// How often unused models are looked for, while any is loaded.
const LOOK_EVERY: Duration = Duration::from_secs(15);

/// A model in memory: for which provider choice, and when it was last asked
/// for.
struct Loaded {
    choice: ProviderChoice,
    model: Arc<dyn Model>,
    last_used: Instant,
}

type Slot = Mutex<Option<Loaded>>;

/// Every place a model may be loaded in, to let go of unused ones.
#[derive(Default)]
pub(super) struct InMemory {
    slots: Mutex<Vec<Weak<Slot>>>,
    /// Whether a thread is looking for unused models.
    watching: Mutex<bool>,
}

impl InMemory {
    fn slot(&self) -> Arc<Slot> {
        let slot = Arc::new(Slot::new(None));
        let mut slots = self.slots.lock().expect("model slots lock");
        slots.push(Arc::downgrade(&slot));
        slot
    }

    /// Lets go of the models not used for `unused_for`; how many stay. One
    /// that is running is freed when it is done.
    fn release(&self, unused_for: Duration) -> usize {
        let mut stay = 0;
        let mut slots = self.slots.lock().expect("model slots lock");
        slots.retain(|slot| {
            let Some(slot) = slot.upgrade() else {
                return false;
            };
            let mut loaded = slot.lock().expect("model lock");
            if loaded
                .as_ref()
                .is_some_and(|l| l.last_used.elapsed() >= unused_for)
            {
                *loaded = None;
            }
            stay += usize::from(loaded.is_some());
            true
        });
        stay
    }

    /// Looks for unused models in the background until none is loaded.
    fn watch(self: &Arc<Self>) {
        let mut watching = self.watching.lock().expect("model watch lock");
        if std::mem::replace(&mut *watching, true) {
            return;
        }
        let models = Arc::downgrade(self);
        std::thread::spawn(move || {
            loop {
                std::thread::sleep(LOOK_EVERY);
                let Some(models) = models.upgrade() else {
                    return;
                };
                // Locked first: a model loaded from here on starts a new
                // thread if this one ends.
                let mut watching = models.watching.lock().expect("model watch lock");
                if models.release(KEEP_FOR) == 0 {
                    *watching = false;
                    return;
                }
            }
        });
    }
}

impl ModelService {
    /// Lets go of every model in memory now, for example before the critic
    /// loads its own; the next use loads them again.
    pub fn release_loaded(&self) {
        self.in_memory.release(Duration::ZERO);
    }
}

/// A model loaded on first use and again when the provider setting
/// changes, shared by the threads that run it.
pub struct LoadedModel {
    models: Arc<ModelService>,
    engine: Arc<dyn InferenceEngine>,
    settings: Arc<dyn SettingsStore>,
    id: &'static str,
    file: &'static str,
    loaded: Arc<Slot>,
}

impl fmt::Debug for LoadedModel {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("LoadedModel")
            .field("id", &self.id)
            .finish_non_exhaustive()
    }
}

impl LoadedModel {
    /// `file` of model `id`.
    pub fn new(
        models: Arc<ModelService>,
        engine: Arc<dyn InferenceEngine>,
        settings: Arc<dyn SettingsStore>,
        id: &'static str,
        file: &'static str,
    ) -> Self {
        Self {
            loaded: models.in_memory.slot(),
            models,
            engine,
            settings,
            id,
            file,
        }
    }

    /// Whether the model is downloaded and this machine can run models.
    pub fn available(&self) -> bool {
        self.models.files(self.id).is_some() && self.unavailable().is_none()
    }

    /// Why no model can run on this machine, or `None`.
    pub fn unavailable(&self) -> Option<String> {
        self.engine.unavailable()
    }

    /// The paths of the model's files, if downloaded.
    pub fn files(&self) -> Option<HashMap<String, PathBuf>> {
        self.models.files(self.id)
    }

    /// The model, loaded if it is not in memory.
    pub fn get(&self) -> Result<Arc<dyn Model>, String> {
        let choice = self
            .settings
            .load_settings()
            .map_err(|e| e.to_string())?
            .ai
            .provider;
        let mut loaded = self.loaded.lock().expect("model lock");
        if let Some(l) = loaded.as_mut()
            && l.choice == choice
        {
            l.last_used = Instant::now();
            return Ok(Arc::clone(&l.model));
        }
        let files = self
            .models
            .files(self.id)
            .ok_or_else(|| format!("the model `{}` is not downloaded", self.id))?;
        let path = files
            .get(self.file)
            .ok_or_else(|| format!("the model `{}` has no `{}`", self.id, self.file))?;
        let model: Arc<dyn Model> = Arc::from(
            self.engine
                .load(ModelSource::File(path), choice)
                .map_err(|e| e.to_string())?,
        );
        *loaded = Some(Loaded {
            choice,
            model: Arc::clone(&model),
            last_used: Instant::now(),
        });
        drop(loaded);
        self.models.in_memory.watch();
        Ok(model)
    }

    /// Lets go of the model now: its work is done for a while.
    pub fn release(&self) {
        *self.loaded.lock().expect("model lock") = None;
    }

    /// Whether the model is in memory.
    #[cfg(test)]
    pub(crate) fn in_memory(&self) -> bool {
        self.loaded.lock().expect("model lock").is_some()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ports::events::NoEvents;
    use crate::settings::tests::MemorySettings;
    use crate::testing::{FakeInference, MemoryModelStore};

    fn text_model() -> LoadedModel {
        let store = Arc::new(MemoryModelStore::default());
        let spec = catalog().into_iter().find(|m| m.id == CLIP_TEXT).unwrap();
        store.install(&spec, &[]);
        LoadedModel::new(
            Arc::new(ModelService::new(catalog(), store, Arc::new(NoEvents))),
            Arc::new(FakeInference::new(&[])),
            Arc::new(MemorySettings::default()),
            CLIP_TEXT,
            CLIP_TEXT_FILE,
        )
    }

    #[test]
    fn a_model_leaves_memory_when_unused_and_comes_back() {
        let model = text_model();
        assert!(!model.in_memory());
        model.get().unwrap();
        // Used a moment ago: it stays.
        assert_eq!(model.models.in_memory.release(KEEP_FOR), 1);
        assert!(model.in_memory());
        // Long unused.
        model.loaded.lock().unwrap().as_mut().unwrap().last_used -= KEEP_FOR;
        assert_eq!(model.models.in_memory.release(KEEP_FOR), 0);
        assert!(!model.in_memory());
        // The next use loads it again.
        model.get().unwrap();
        assert!(model.in_memory());
    }

    #[test]
    fn a_model_in_use_outlives_its_release() {
        let model = text_model();
        let running = model.get().unwrap();
        model.models.release_loaded();
        assert!(!model.in_memory());
        assert!(running.run(Vec::new()).is_ok());
    }

    #[test]
    fn a_dropped_owner_is_forgotten() {
        let model = text_model();
        model.get().unwrap();
        let models = Arc::clone(&model.models);
        drop(model);
        assert_eq!(models.in_memory.release(KEEP_FOR), 0);
        assert!(models.in_memory.slots.lock().unwrap().is_empty());
    }
}
