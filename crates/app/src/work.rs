//! What the app is working on right now, for the tray icon.
//!
//! Folds the progress events into one line ("Importing 120 of 900") and
//! whether work is left. The shell decides what to do with them: stay in the
//! tray without a window while work is left, show the line there.

use std::sync::Mutex;

use crate::analysis::AnalysisStatus;
use crate::background::PauseReason;
use crate::critic::background::BackgroundCritiqueStatus;
use crate::export::{ExportState, ExportStatus};
use crate::models::{ModelState, ModelView};
use crate::originals::{OriginalsState, OriginalsStatus};
use crate::pipeline::PipelineStatus;
use crate::ports::events::AppEvent;
use crate::reject_delete::{RejectDeleteState, RejectDeleteStatus};

#[derive(Debug, Default)]
struct Latest {
    pipeline: Option<PipelineStatus>,
    analysis: Option<AnalysisStatus>,
    critique: Option<BackgroundCritiqueStatus>,
    export: Option<ExportStatus>,
    originals: Option<OriginalsStatus>,
    reject_delete: Option<RejectDeleteStatus>,
    /// Models being downloaded, by id.
    downloads: Vec<(String, String)>,
}

/// Tracks the latest progress of every kind of long job.
#[derive(Debug, Default)]
pub struct WorkTracker(Mutex<Latest>);

impl WorkTracker {
    /// Remembers the progress an event carries. Other events are ignored.
    pub fn observe(&self, event: &AppEvent) {
        let mut latest = self.0.lock().expect("work lock");
        match event {
            AppEvent::PipelineProgress(s) => latest.pipeline = Some(s.clone()),
            AppEvent::AnalysisProgress(s) => latest.analysis = Some(s.clone()),
            AppEvent::BackgroundCritiqueProgress(s) => latest.critique = Some(s.clone()),
            AppEvent::ExportProgress(s) => latest.export = Some(s.clone()),
            AppEvent::OriginalsProgress(s) => latest.originals = Some(s.clone()),
            AppEvent::RejectDeleteProgress(s) => latest.reject_delete = Some(s.clone()),
            AppEvent::ModelProgress(m) => latest.model(m),
            AppEvent::SeriesChanged(_)
            | AppEvent::ProjectsChanged(_)
            | AppEvent::SidecarProgress(_) => {}
        }
    }

    /// One line about the most important running job, or `None` when
    /// nothing runs. Jobs that wait for a reason (paused) do not count.
    pub fn summary(&self) -> Option<String> {
        self.0.lock().expect("work lock").summary()
    }

    pub fn busy(&self) -> bool {
        self.summary().is_some()
    }

    /// One line about work that waits for something that passes by itself
    /// (an idle computer, for example), or `None`.
    pub fn waiting(&self) -> Option<String> {
        self.0.lock().expect("work lock").waiting()
    }

    /// Whether the app has something left to do without the user: running
    /// work, and work that will start by itself.
    pub fn left(&self) -> bool {
        self.busy() || self.waiting().is_some()
    }
}

impl Latest {
    fn model(&mut self, m: &ModelView) {
        self.downloads.retain(|(id, _)| *id != m.id);
        if m.state == ModelState::Downloading {
            self.downloads.push((m.id.clone(), m.name.clone()));
        }
    }

    fn waiting(&self) -> Option<String> {
        // `None` too: about to start, or between two photos.
        let starts = |paused: &Option<PauseReason>| paused.as_ref().is_none_or(PauseReason::passes);
        let because = |paused: &Option<PauseReason>| {
            paused.as_ref().map_or(String::new(), |p| format!(": {p}"))
        };
        if let Some(a) = &self.analysis
            && a.analyzed < a.total
            && starts(&a.paused)
        {
            return Some(format!("Analysis waits{}", because(&a.paused)));
        }
        if let Some(c) = &self.critique
            && c.enabled
            && c.missing + c.stale > c.failed
            && starts(&c.paused)
        {
            return Some(format!("Critiques wait{}", because(&c.paused)));
        }
        None
    }

    fn summary(&self) -> Option<String> {
        // Import first: it is what the user waits for.
        if let Some(p) = &self.pipeline
            && p.paused.is_none()
            && (p.queued > 0 || p.active.is_some())
        {
            let done = p.imported + p.duplicates + p.failed;
            return Some(format!("Importing {done} of {}", done + p.queued));
        }
        if let Some(p) = &self.pipeline
            && p.paused.is_none()
            && p.scanning
        {
            return Some("Scanning import folders".into());
        }
        if let Some(o) = &self.originals
            && o.state == OriginalsState::Running
        {
            return Some(format!("Deleting originals: {} of {}", o.done, o.total));
        }
        if let Some(r) = &self.reject_delete
            && r.state == RejectDeleteState::Running
        {
            return Some(format!("Deleting rejects: {} of {}", r.done, r.total));
        }
        if let Some(e) = &self.export
            && e.state == ExportState::Running
        {
            return Some(format!("Exporting {} of {}", e.done, e.total));
        }
        if let Some((_, name)) = self.downloads.first() {
            return Some(format!("Downloading {name}"));
        }
        if let Some(a) = &self.analysis
            && a.running
            && a.paused.is_none()
            && a.analyzed < a.total
        {
            return Some(format!("Analyzing {} of {}", a.analyzed, a.total));
        }
        if let Some(c) = &self.critique
            && c.enabled
            && c.running
            && c.paused.is_none()
        {
            let done = c.critiqued;
            return Some(format!("Writing critiques: {done} of {}", c.total));
        }
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::pipeline::ActiveJob;
    use crate::ports::pipeline::JobStage;

    fn pipeline(queued: usize, imported: usize) -> PipelineStatus {
        PipelineStatus {
            queued,
            imported,
            duplicates: 0,
            failed: 0,
            active: None,
            scanning: false,
            paused: None,
        }
    }

    fn analysis(running: bool, analyzed: usize, total: usize) -> AnalysisStatus {
        AnalysisStatus {
            analyzed,
            total,
            running,
            paused: None,
            waiting_for_models: Vec::new(),
            ai_unavailable: None,
        }
    }

    fn critique(running: bool, critiqued: usize, total: usize) -> BackgroundCritiqueStatus {
        BackgroundCritiqueStatus {
            enabled: true,
            running,
            paused: None,
            run_now: false,
            critiqued,
            stale: 0,
            missing: total - critiqued,
            failed: 0,
            total,
            styles: Vec::new(),
            seconds_per_photo: None,
            seconds_left: None,
        }
    }

    fn seen(events: &[AppEvent]) -> WorkTracker {
        let t = WorkTracker::default();
        events.iter().for_each(|e| t.observe(e));
        t
    }

    #[test]
    fn nothing_runs_before_any_event() {
        let t = WorkTracker::default();
        assert_eq!(t.summary(), None);
        assert!(!t.busy());
    }

    #[test]
    fn the_summary_names_the_running_job() {
        let model = |state| ModelView {
            id: "clip".into(),
            name: "CLIP".into(),
            purpose: String::new(),
            version: 1,
            license: String::new(),
            license_url: String::new(),
            homepage: String::new(),
            size: 1,
            state,
            downloaded: 0,
            error: None,
        };
        let cases = [
            (
                AppEvent::PipelineProgress(pipeline(780, 120)),
                "Importing 120 of 900",
            ),
            (
                AppEvent::AnalysisProgress(analysis(true, 4, 10)),
                "Analyzing 4 of 10",
            ),
            (
                AppEvent::ModelProgress(model(ModelState::Downloading)),
                "Downloading CLIP",
            ),
            // Critiques, not photos: a photo may get several.
            (
                AppEvent::BackgroundCritiqueProgress(critique(true, 7, 40)),
                "Writing critiques: 7 of 40",
            ),
        ];
        for (event, line) in cases {
            let t = seen(&[event]);
            assert_eq!(t.summary().as_deref(), Some(line));
            assert!(t.busy());
        }
    }

    #[test]
    fn a_finished_job_is_no_longer_work() {
        let t = seen(&[
            AppEvent::PipelineProgress(pipeline(2, 0)),
            AppEvent::AnalysisProgress(analysis(true, 1, 3)),
        ]);
        assert!(t.busy());
        t.observe(&AppEvent::PipelineProgress(pipeline(0, 2)));
        assert_eq!(t.summary().as_deref(), Some("Analyzing 1 of 3"));
        t.observe(&AppEvent::AnalysisProgress(analysis(false, 3, 3)));
        assert!(!t.busy());
    }

    #[test]
    fn a_job_that_waits_for_a_reason_is_not_work() {
        let mut paused = pipeline(5, 0);
        paused.paused = Some("library folder missing".into());
        assert!(!seen(&[AppEvent::PipelineProgress(paused)]).busy());

        let mut waiting = analysis(true, 1, 3);
        waiting.paused = Some(PauseReason::Battery);
        assert!(!seen(&[AppEvent::AnalysisProgress(waiting)]).busy());
    }

    #[test]
    fn work_that_will_start_by_itself_is_left() {
        let idle = Some(PauseReason::InUse { minutes: 15 });
        let paused = |paused: Option<PauseReason>, critiqued| {
            let status = BackgroundCritiqueStatus {
                paused,
                ..critique(false, critiqued, 3)
            };
            seen(&[AppEvent::BackgroundCritiqueProgress(status)])
        };
        let t = paused(idle.clone(), 1);
        assert!(t.left() && !t.busy());
        assert_eq!(
            t.waiting().as_deref(),
            Some("Critiques wait: nobody must use the computer for 15 minutes")
        );
        // Between two critiques.
        assert!(paused(None, 1).left());
        // All written.
        assert!(!paused(None, 3).left());
        // Nothing happens before the user does something.
        assert!(!paused(Some(PauseReason::Battery), 1).left());
        assert!(!paused(Some(PauseReason::problem("no model")), 1).left());

        // What failed is not tried again.
        let failed = BackgroundCritiqueStatus {
            failed: 2,
            ..critique(false, 1, 3)
        };
        assert!(!seen(&[AppEvent::BackgroundCritiqueProgress(failed)]).left());

        let mut waits = analysis(false, 1, 3);
        waits.paused = idle;
        assert!(seen(&[AppEvent::AnalysisProgress(waits)]).left());
    }

    #[test]
    fn the_photo_in_flight_counts_even_with_an_empty_queue() {
        let mut p = pipeline(0, 4);
        p.active = Some(ActiveJob {
            job_id: 5,
            file_name: "a.jpg".into(),
            stage: JobStage::Copying,
        });
        let t = seen(&[AppEvent::PipelineProgress(p)]);
        assert_eq!(t.summary().as_deref(), Some("Importing 4 of 4"));
    }

    #[test]
    fn import_outranks_analysis() {
        let t = seen(&[
            AppEvent::AnalysisProgress(analysis(true, 1, 3)),
            AppEvent::PipelineProgress(pipeline(1, 1)),
        ]);
        assert_eq!(t.summary().as_deref(), Some("Importing 1 of 2"));
    }
}
