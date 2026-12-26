//! Models as Core ML prepared them, kept on disk.
//!
//! Core ML compiles a model each time a session is created, which takes
//! many seconds for CLIP. ONNX Runtime can keep the result, but does not
//! notice that a model changed, trusts a folder it was interrupted in, and
//! stores the weights twice. So each model file gets a folder of its own
//! beside it (it goes when the model is removed), named after everything
//! the result depends on, and used again only once it is complete.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use sha2::{Digest, Sha256};

/// Folder beside the model files.
const FOLDER: &str = ".coreml";
/// Written last: the folder is complete.
const READY: &str = "ready";
/// What ONNX Runtime names the compiled model...
const COMPILED: &str = "compiled_model.mlmodelc";
/// ...and what it leaves beside it: the package it was compiled from, a
/// second copy of the weights that is not read again
/// (microsoft/onnxruntime#33566).
const LEFTOVERS: [&str; 3] = ["Data", "Manifest.json", "tmp"];

/// Where one model's prepared form is, or will be.
#[derive(Debug)]
pub(super) struct Prepared {
    dir: PathBuf,
}

impl Prepared {
    /// The folder for `model`, empty unless it is complete. `made_by` is
    /// the runtime and its options: another one prepares the model anew.
    /// Folders of the same file that no longer apply are removed.
    pub(super) fn of(model: &Path, made_by: &str) -> io::Result<Self> {
        let name = model
            .file_name()
            .and_then(|n| n.to_str())
            .ok_or_else(|| io::Error::other("the model has no usable name"))?;
        let all = model.with_file_name(FOLDER).join(name);
        let dir = all.join(stamp(model, made_by)?);
        for entry in fs::read_dir(&all).into_iter().flatten().flatten() {
            if entry.path() != dir {
                let _ = fs::remove_dir_all(entry.path());
            }
        }
        if dir.exists() && !dir.join(READY).exists() {
            fs::remove_dir_all(&dir)?;
        }
        fs::create_dir_all(&dir)?;
        Ok(Self { dir })
    }

    pub(super) fn dir(&self) -> &Path {
        &self.dir
    }

    /// Marks the folder complete, once a session was created from it.
    pub(super) fn keep(&self) {
        if self.dir.join(READY).exists() {
            return;
        }
        remove_leftovers(&self.dir);
        // Without the mark, the model is prepared again next time.
        let _ = fs::write(self.dir.join(READY), "");
    }

    /// Removes a folder no session could be created from.
    pub(super) fn discard(&self) {
        let _ = fs::remove_dir_all(&self.dir);
    }
}

fn stamp(model: &Path, made_by: &str) -> io::Result<String> {
    let meta = fs::metadata(model)?;
    let changed = meta
        .modified()?
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_nanos());
    let digest = Sha256::digest(format!("{made_by}|{}|{changed}", meta.len()));
    Ok(digest.iter().take(8).map(|b| format!("{b:02x}")).collect())
}

fn remove_leftovers(dir: &Path) {
    if dir.join(COMPILED).exists() {
        for name in LEFTOVERS {
            let path = dir.join(name);
            let _ = fs::remove_dir_all(&path).or_else(|_| fs::remove_file(&path));
        }
        return;
    }
    for entry in fs::read_dir(dir).into_iter().flatten().flatten() {
        if entry.file_type().is_ok_and(|t| t.is_dir()) {
            remove_leftovers(&entry.path());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn model(dir: &Path) -> PathBuf {
        let path = dir.join("model.onnx");
        fs::write(&path, "weights").unwrap();
        path
    }

    /// What ONNX Runtime writes for a model of one part.
    fn compile(prepared: &Prepared) -> PathBuf {
        let part = prepared.dir().join("123/0_static_mlprogram/model");
        for sub in ["Data/weights", COMPILED, "tmp"] {
            fs::create_dir_all(part.join(sub)).unwrap();
        }
        fs::write(part.join("Manifest.json"), "{}").unwrap();
        part
    }

    #[test]
    fn a_complete_folder_is_used_again_without_the_second_copy() {
        let tmp = tempfile::tempdir().unwrap();
        let model = model(tmp.path());
        let first = Prepared::of(&model, "1.28").unwrap();
        let part = compile(&first);
        first.keep();

        let again = Prepared::of(&model, "1.28").unwrap();
        assert_eq!(again.dir(), first.dir());
        let left: Vec<_> = fs::read_dir(part).unwrap().flatten().collect();
        assert_eq!(left.len(), 1);
        assert_eq!(left[0].file_name(), COMPILED);
    }

    #[test]
    fn an_interrupted_folder_is_not_trusted() {
        let tmp = tempfile::tempdir().unwrap();
        let model = model(tmp.path());
        let part = compile(&Prepared::of(&model, "1.28").unwrap());
        let again = Prepared::of(&model, "1.28").unwrap();
        assert!(!part.exists());
        assert!(again.dir().exists());
    }

    #[test]
    fn another_model_or_runtime_starts_anew_and_leaves_nothing_behind() {
        let tmp = tempfile::tempdir().unwrap();
        let model = model(tmp.path());
        let other = Prepared::of(&tmp.path().join("model.onnx"), "1.28").unwrap();
        other.keep();
        let newer = Prepared::of(&model, "1.29").unwrap();
        assert!(!other.dir().exists());
        newer.keep();

        fs::write(&model, "other weights").unwrap();
        let changed = Prepared::of(&model, "1.29").unwrap();
        assert_ne!(changed.dir(), newer.dir());
        assert!(!newer.dir().exists());
        changed.discard();
        assert!(!changed.dir().exists());
    }
}
