//! Models, background analysis, taste and the critic.

use super::super::*;
use crate::background::{RunNowArgs, WaitingWork};
use crate::ports::catalog::CatalogError;
use crate::rules::RuleMatcher;

/// The commands this module handles.
pub(in crate::api) const COMMANDS: &[&str] = &[
    "list_models",
    "install_model",
    "cancel_model",
    "remove_model",
    "taste_status",
    "background_critique_status",
    "critic_status",
    "get_critiques",
    "critique_photo",
    "count_rule_photos",
    "analysis_status",
    "prioritize_analysis",
    "reanalyze_photos",
    "run_now",
];

impl Api {
    pub(in crate::api) fn ai_command(&self, command: &str, args: Value) -> Result<Value, ApiError> {
        match command {
            "list_models" => {
                no_args(command, &args)?;
                respond(self.models.list())
            }
            "install_model" => {
                let ModelArgs { id } = parse_args(command, args)?;
                respond(self.models.install(&id).map_err(model_error)?)
            }
            "cancel_model" => {
                let ModelArgs { id } = parse_args(command, args)?;
                respond(self.models.cancel(&id).map_err(model_error)?)
            }
            "remove_model" => {
                let ModelArgs { id } = parse_args(command, args)?;
                respond(self.models.remove(&id).map_err(model_error)?)
            }
            "taste_status" => {
                no_args(command, &args)?;
                respond(self.series.taste().status())
            }
            "background_critique_status" => {
                no_args(command, &args)?;
                respond(self.background_critic.status().map_err(catalog_error)?)
            }
            "critic_status" => {
                no_args(command, &args)?;
                respond(self.critic.status().map_err(catalog_error)?)
            }
            "get_critiques" => {
                let PhotoArgs { photo_id } = parse_args(command, args)?;
                self.require_photo(photo_id)?;
                respond(
                    self.critic
                        .stored(PhotoId(photo_id))
                        .map_err(critique_error)?,
                )
            }
            "critique_photo" => {
                let CritiqueArgs {
                    photo_id,
                    style,
                    refresh,
                } = parse_args(command, args)?;
                let view = self
                    .critic
                    .critique(PhotoId(photo_id), style, refresh)
                    .map_err(critique_error)?;
                // The main style counts in the scores (`photo_score`).
                if view.style == self.settings.get().map_err(settings_error)?.critic.preset {
                    self.series.notify();
                }
                respond(view)
            }
            "count_rule_photos" => {
                let RuleCountArgs { photos } = parse_args(command, args)?;
                photos
                    .validate()
                    .map_err(|m| ApiError::new(ApiErrorCode::InvalidArguments, m))?;
                respond(self.count_rule_photos(&photos).map_err(catalog_error)?)
            }
            "analysis_status" => {
                no_args(command, &args)?;
                respond(self.analysis.status())
            }
            "prioritize_analysis" => {
                let PrioritizeArgs { photo_ids } = parse_args(command, args)?;
                let ids: Vec<PhotoId> = photo_ids.into_iter().map(PhotoId).collect();
                self.analysis.prioritize(&ids);
                self.background_critic.prioritize(&ids);
                respond(self.analysis.status())
            }
            "reanalyze_photos" => {
                let ReanalyzeArgs { photo_ids } = if args.is_null() {
                    ReanalyzeArgs::default()
                } else {
                    parse_args(command, args)?
                };
                let ids: Option<Vec<PhotoId>> =
                    photo_ids.map(|ids| ids.into_iter().map(PhotoId).collect());
                let photos = self
                    .analysis
                    .reanalyze(ids.as_deref())
                    .map_err(catalog_error)?;
                respond(ReanalyzeResult {
                    photos,
                    waiting_for_models: self.analysis.waiting_for_models(),
                })
            }
            "run_now" => {
                let RunNowArgs { work, now } = parse_args(command, args)?;
                match work {
                    WaitingWork::Analysis => self.analysis.run_now(now),
                    WaitingWork::Critic => self.background_critic.run_now(now),
                }
                respond(Value::Null)
            }
            _ => Err(unknown_command(command)),
        }
    }

    /// How many photos the background critic would critique by this rule.
    fn count_rule_photos(&self, rule: &PhotoRule) -> Result<RuleCount, CatalogError> {
        let rejected = self.catalog.rejected_photos()?;
        let total = (self.catalog.photo_count()? as usize).saturating_sub(rejected.len());
        let matching = RuleMatcher::new(&*self.catalog).photos(rule)?;
        let photos = matching.map_or(total, |mut photos| {
            for id in &rejected {
                photos.remove(id);
            }
            photos.len()
        });
        Ok(RuleCount { photos, total })
    }
}
