import type { WaitingWork } from "./generated/WaitingWork";
import type { AiStatus } from "./generated/AiStatus";
import type { TasteStatus } from "./generated/TasteStatus";
import type { CriticStatus } from "./generated/CriticStatus";
import type { BackgroundCritiqueStatus } from "./generated/BackgroundCritiqueStatus";
import type { CritiqueView } from "./generated/CritiqueView";
import type { AnalysisStatus } from "./generated/AnalysisStatus";
import type { SidecarStatus } from "./generated/SidecarStatus";
import type { FinishResult } from "./generated/FinishResult";
import type { ClearPlan } from "./generated/ClearPlan";
import type { ClearResult } from "./generated/ClearResult";
import type { FinishStatus } from "./generated/FinishStatus";
import type { ModelView } from "./generated/ModelView";
import type { ExportArgs } from "./generated/ExportArgs";
import type { ExportStatus } from "./generated/ExportStatus";
import type { DeleteRejectsArgs } from "./generated/DeleteRejectsArgs";
import type { RejectDeletePlan } from "./generated/RejectDeletePlan";
import type { RejectDeleteStatus } from "./generated/RejectDeleteStatus";
import type { RejectMovePlan } from "./generated/RejectMovePlan";
import type { RejectMoveResult } from "./generated/RejectMoveResult";
import type { SimilarPhoto } from "./generated/SimilarPhoto";
import type { AppEvent } from "./generated/AppEvent";
import type { AppInfo } from "./generated/AppInfo";
import type { ImportSource } from "./generated/ImportSource";
import type { OriginalsChoice } from "./generated/OriginalsChoice";
import type { OriginalsOffer } from "./generated/OriginalsOffer";
import type { OriginalsPlan } from "./generated/OriginalsPlan";
import type { OriginalsStatus } from "./generated/OriginalsStatus";
import type { JobsArgs } from "./generated/JobsArgs";
import type { JobView } from "./generated/JobView";
import type { LogArgs } from "./generated/LogArgs";
import type { LogEntry } from "./generated/LogEntry";
import type { PipelineStatus } from "./generated/PipelineStatus";
import type { DecisionChange } from "./generated/DecisionChange";
import type { DecisionView } from "./generated/DecisionView";
import type { PhotoDetail } from "./generated/PhotoDetail";
import type { LibraryStats } from "./generated/LibraryStats";
import type { LibraryInsights } from "./generated/LibraryInsights";
import type { CriticPreset } from "./generated/CriticPreset";
import type { PhotoRule } from "./generated/PhotoRule";
import type { RuleCount } from "./generated/RuleCount";
import type { PhotoFacets } from "./generated/PhotoFacets";
import type { PersonView } from "./generated/PersonView";
import type { ReanalyzeResult } from "./generated/ReanalyzeResult";
import type { PhotoPage } from "./generated/PhotoPage";
import type { PhotoQuery } from "./generated/PhotoQuery";
import type { SeriesEditView } from "./generated/SeriesEditView";
import type { SeriesLevelView } from "./generated/SeriesLevelView";
import type { SeriesView } from "./generated/SeriesView";
import type { PhotoGroup } from "./generated/PhotoGroup";
import type { CalendarDay } from "./generated/CalendarDay";
import type { ProjectView } from "./generated/ProjectView";
import type { ProjectChange } from "./generated/ProjectChange";
import type { ProjectMembership } from "./generated/ProjectMembership";
import type { RegroupResult } from "./generated/RegroupResult";
import type { SeriesAssignment } from "./generated/SeriesAssignment";
import type { Settings } from "./generated/Settings";
import type { SettingsUpdate } from "./generated/SettingsUpdate";
import type { TemplatePresetView } from "./generated/TemplatePresetView";
import type { TemplatePreview } from "./generated/TemplatePreview";
import { selectTransport, type ImageSize, type PairView } from "./transport";

export { ApiError } from "./error";
export type { AiStatus } from "./generated/AiStatus";
export type { TasteStatus } from "./generated/TasteStatus";
export type { TasteSettings } from "./generated/TasteSettings";
export type { CriticStatus } from "./generated/CriticStatus";
export type { BackgroundCritiqueStatus } from "./generated/BackgroundCritiqueStatus";
export type { PauseReason } from "./generated/PauseReason";
export type { WaitingWork } from "./generated/WaitingWork";
export type { CriticIntensity } from "./generated/CriticIntensity";
export type { CriticPreset } from "./generated/CriticPreset";
export type { CriticStyle } from "./generated/CriticStyle";
export type { StyleProgress } from "./generated/StyleProgress";
export type { PhotoRule } from "./generated/PhotoRule";
export type { RuleGroup } from "./generated/RuleGroup";
export type { RuleCondition } from "./generated/RuleCondition";
export type { RuleFlag } from "./generated/RuleFlag";
export type { RuleSetting } from "./generated/RuleSetting";
export type { FileFormat } from "./generated/FileFormat";
export type { RuleCount } from "./generated/RuleCount";
export type { CritiqueView } from "./generated/CritiqueView";
export type { Fixable } from "./generated/Fixable";
export type { Issue } from "./generated/Issue";
export type { CriticSettings } from "./generated/CriticSettings";
export type { CriticEngine } from "./generated/CriticEngine";
export type { SuggestedModel } from "./generated/SuggestedModel";
export type { ReanalyzeResult } from "./generated/ReanalyzeResult";
export type { GearStats } from "./generated/GearStats";
export type { KeeperCounts } from "./generated/KeeperCounts";
export type { LibraryStats } from "./generated/LibraryStats";
export type { LibraryInsights } from "./generated/LibraryInsights";
export type { RatedPhoto } from "./generated/RatedPhoto";
export type { StyleCount } from "./generated/StyleCount";
export type { IssueInsight } from "./generated/IssueInsight";
export type { TrendBucket } from "./generated/TrendBucket";
export type { SettingHabit } from "./generated/SettingHabit";
export type { InsightSetting } from "./generated/InsightSetting";
export type { AnalysisStatus } from "./generated/AnalysisStatus";
export type { ModelView } from "./generated/ModelView";
export type { ExportArgs } from "./generated/ExportArgs";
export type { ExportStatus } from "./generated/ExportStatus";
export type { DeleteRejectsArgs } from "./generated/DeleteRejectsArgs";
export type { RejectDeletePlan } from "./generated/RejectDeletePlan";
export type { RejectDeleteStatus } from "./generated/RejectDeleteStatus";
export type { RejectMovePlan } from "./generated/RejectMovePlan";
export type { RejectMoveResult } from "./generated/RejectMoveResult";
export type { SimilarPhoto } from "./generated/SimilarPhoto";
export type { Provider } from "./generated/Provider";
export type { ProviderChoice } from "./generated/ProviderChoice";
export type { AppEvent } from "./generated/AppEvent";
export type { AppInfo } from "./generated/AppInfo";
export type { ImportSource } from "./generated/ImportSource";
export type { JobFilter } from "./generated/JobFilter";
export type { JobStage } from "./generated/JobStage";
export type { JobView } from "./generated/JobView";
export type { LogEntry } from "./generated/LogEntry";
export type { LogLevel } from "./generated/LogLevel";
export type { PipelineStatus } from "./generated/PipelineStatus";
export type { ImportSettings } from "./generated/ImportSettings";
export type { DecisionChange } from "./generated/DecisionChange";
export type { DecisionView } from "./generated/DecisionView";
export type { PhotoDetail } from "./generated/PhotoDetail";
export type { PhotoFacets } from "./generated/PhotoFacets";
export type { PersonView } from "./generated/PersonView";
export type { FacePerson } from "./generated/FacePerson";
export type { FaceBox } from "./generated/FaceBox";
export type { PhotoPage } from "./generated/PhotoPage";
export type { PhotoQuery } from "./generated/PhotoQuery";
export type { PhotoSummary } from "./generated/PhotoSummary";
export type { SuggestedReject } from "./generated/SuggestedReject";
export type { NumberRange } from "./generated/NumberRange";
export type { SeriesFilter } from "./generated/SeriesFilter";
export type { PhotoSort } from "./generated/PhotoSort";
export type { CameraKey } from "./generated/CameraKey";
export type { SeriesEditView } from "./generated/SeriesEditView";
export type { SeriesLevelView } from "./generated/SeriesLevelView";
export type { SubjectView } from "./generated/SubjectView";
export type { SeriesView } from "./generated/SeriesView";
export type { SeriesGrouping } from "./generated/SeriesGrouping";
export type { PhotoGroup } from "./generated/PhotoGroup";
export type { CalendarDay } from "./generated/CalendarDay";
export type { ProjectView } from "./generated/ProjectView";
export type { ProjectChange } from "./generated/ProjectChange";
export type { ProjectMembership } from "./generated/ProjectMembership";
export type { RegroupResult } from "./generated/RegroupResult";
export type { RegroupedSeries } from "./generated/RegroupedSeries";
export type { SeriesAssignment } from "./generated/SeriesAssignment";
export type { Settings } from "./generated/Settings";
export type { RecentFolder } from "./generated/RecentFolder";
export type { ColorLabel } from "./generated/ColorLabel";
export type { FinishResult } from "./generated/FinishResult";
export type { ClearPlan } from "./generated/ClearPlan";
export type { ClearResult } from "./generated/ClearResult";
export type { DeleteAfterImport } from "./generated/DeleteAfterImport";
export type { OriginalsChoice } from "./generated/OriginalsChoice";
export type { OriginalsOffer } from "./generated/OriginalsOffer";
export type { OriginalsPlan } from "./generated/OriginalsPlan";
export type { OriginalsStatus } from "./generated/OriginalsStatus";
export type { DeleteAfterCopy } from "./generated/DeleteAfterCopy";
export type { FinishStatus } from "./generated/FinishStatus";
export type { LabelSettings } from "./generated/LabelSettings";
export type { SidecarStatus } from "./generated/SidecarStatus";
export type { SettingsUpdate } from "./generated/SettingsUpdate";
export type { TemplatePresetView } from "./generated/TemplatePresetView";
export type { TemplatePreview } from "./generated/TemplatePreview";
export {
  canPickFolders,
  canReveal,
  pickFolders,
  revealInFolder,
} from "./dialogs";
export type { ImageSize, PairView } from "./transport";

const transport = selectTransport();

/** Returns the backend application's name and version. */
export function appInfo(): Promise<AppInfo> {
  return transport.call<AppInfo>("app_info");
}

/** Returns the saved settings (defaults if none were saved). */
export function getSettings(): Promise<Settings> {
  return transport.call<Settings>("get_settings");
}

/**
 * Validates and saves a change to some settings and returns the result.
 * Rejects with an `invalid_arguments` ApiError whose message explains the problem.
 */
export function updateSettings(update: SettingsUpdate): Promise<Settings> {
  return transport.call<Settings>("update_settings", update);
}

/**
 * Culls `path` in place instead of the library or the folder open now
 * (ADR-0013). Returns the settings as the folder sees them.
 */
export function openFolder(path: string): Promise<Settings> {
  return transport.call<Settings>("open_folder", { path });
}

/** What clearing the folder after copying would delete (ADR-0014). */
export function clearPlan(): Promise<ClearPlan> {
  return transport.call<ClearPlan>("clear_plan");
}

/**
 * Deletes originals whose copy is verified again, and rejects when the
 * settings allow it. Permanent.
 */
export function clearFolder(): Promise<ClearResult> {
  return transport.call<ClearResult>("clear_folder");
}

/** What finishing the folder would do. */
export function finishStatus(): Promise<FinishStatus> {
  return transport.call<FinishStatus>("finish_status");
}

/**
 * Gives auto-picked photos the auto-pick colour label and writes every
 * pending sidecar.
 */
export function finishFolder(): Promise<FinishResult> {
  return transport.call<FinishResult>("finish_folder");
}

/** Goes back to the library from a folder culled in place. */
export function openLibrary(): Promise<Settings> {
  return transport.call<Settings>("open_library");
}

/** Built-in path templates. */
export function templatePresets(): Promise<TemplatePresetView[]> {
  return transport.call<TemplatePresetView[]>("template_presets");
}

/** Validates a path template and renders it for sample photos. */
export function previewTemplate(template: string): Promise<TemplatePreview> {
  return transport.call<TemplatePreview>("preview_template", { template });
}

/** The folders photos are imported from. */
export function listImportSources(): Promise<ImportSource[]> {
  return transport.call<ImportSource[]>("list_import_sources");
}

/** Adds a folder to import from and starts importing it. */
export function addImportSource(
  path: string,
  watch = true,
  deleteOriginals: OriginalsChoice = "default",
): Promise<ImportSource> {
  return transport.call<ImportSource>("add_import_source", {
    path,
    watch,
    delete_originals: deleteOriginals,
  });
}

/** Sets a folder's own choice about deleting originals (ADR-0017). */
export function setImportSourceDeleteOriginals(
  id: number,
  choice: OriginalsChoice,
): Promise<ImportSource> {
  return transport.call<ImportSource>("set_import_source_delete_originals", {
    id,
    choice,
  });
}

/** Folders whose imported photos' originals can be deleted. */
export function originalsOffers(): Promise<OriginalsOffer[]> {
  return transport.call<OriginalsOffer[]>("delete_originals_offers");
}

/** What deleting a folder's originals would do. */
export function originalsPlan(sourceId: number): Promise<OriginalsPlan> {
  return transport.call<OriginalsPlan>("delete_originals_plan", {
    source_id: sourceId,
  });
}

/**
 * Starts deleting the originals the plan listed; permanent. The library
 * copy of each photo is checked again first.
 */
export function deleteOriginals(
  sourceId: number,
  throughJobId: number,
): Promise<OriginalsStatus> {
  return transport.call<OriginalsStatus>("delete_originals", {
    source_id: sourceId,
    through_job_id: throughJobId,
  });
}

export function originalsStatus(): Promise<OriginalsStatus> {
  return transport.call<OriginalsStatus>("delete_originals_status");
}

/** Stops deleting after the photo being worked on. */
export function cancelDeleteOriginals(): Promise<OriginalsStatus> {
  return transport.call<OriginalsStatus>("cancel_delete_originals");
}

/** Forgets a folder (imported photos stay); returns the remaining folders. */
export function removeImportSource(id: number): Promise<ImportSource[]> {
  return transport.call<ImportSource[]>("remove_import_source", { id });
}

/** Turns automatic import of new photos in a folder on or off. */
export function setImportSourceWatch(
  id: number,
  watch: boolean,
): Promise<ImportSource> {
  return transport.call<ImportSource>("set_import_source_watch", {
    id,
    watch,
  });
}

/** Scans one folder (or all) for new photos now. */
export function scanImportSources(id?: number): Promise<PipelineStatus> {
  return transport.call<PipelineStatus>(
    "scan_import_sources",
    id === undefined ? {} : { id },
  );
}

/** Counts and current work of the import pipeline. */
export function pipelineStatus(): Promise<PipelineStatus> {
  return transport.call<PipelineStatus>("pipeline_status");
}

/** Photos in the import pipeline, newest first. */
export function pipelineJobs(args: JobsArgs = {}): Promise<JobView[]> {
  return transport.call<JobView[]>("pipeline_jobs", args);
}

/** The import pipeline log, newest first. */
export function pipelineLog(args: LogArgs = {}): Promise<LogEntry[]> {
  return transport.call<LogEntry[]>("pipeline_log", args);
}

/** Queues failed photos again (all, or those listed). */
export function retryFailedImports(ids?: number[]): Promise<PipelineStatus> {
  return transport.call<PipelineStatus>(
    "retry_failed_imports",
    ids === undefined ? {} : { ids },
  );
}

/** Subscribes to backend events; returns an unsubscribe function. */
export function onAppEvent(handler: (event: AppEvent) => void): () => void {
  return transport.subscribe(handler);
}

/** Everything known about a photo, formatted for display. */
export function getPhoto(photoId: number): Promise<PhotoDetail> {
  return transport.call<PhotoDetail>("get_photo", { photo_id: photoId });
}

/**
 * URL of a photo's cached image (`grid`: 512 px, `preview`: 2048 px, `full`:
 * native size). `view` picks the file of a RAW+JPEG pair; without it, the
 * `pair_view` setting does.
 */
export function imageUrl(
  photoId: number,
  size: ImageSize,
  view?: PairView,
): string {
  const url = transport.imageUrl(photoId, size, view);
  return imageSession === 0 ? url : `${url}?s=${imageSession}`;
}

/** Counts the folders and libraries opened; see [`startImageSession`]. */
let imageSession = 0;

/**
 * Call when another folder or the library is opened. Photo ids restart in
 * every catalog, so `grid/12` is a different photo in each; a web view
 * reuses an image it already has for the same URL within a page, whatever
 * the cache headers say. A new query makes every URL new. The image
 * request ignores it.
 */
export function startImageSession(): void {
  imageSession += 1;
}

/** A page of photos matching the filters (default: newest first, 200 per page). */
export function queryPhotos(query: PhotoQuery = {}): Promise<PhotoPage> {
  return transport.call<PhotoPage>("query_photos", query);
}

/**
 * Values present in the library, for building filters. With a filter,
 * `total` and `days` count only matching photos; option lists stay complete.
 */
export function photoFacets(filter?: PhotoQuery): Promise<PhotoFacets> {
  return transport.call<PhotoFacets>(
    "photo_facets",
    filter ? { filter } : undefined,
  );
}

/**
 * People in the photos matching `filter` (all photos without one), with at
 * least two photos each, most photos first, with their best photo there.
 */
export function people(filter?: PhotoQuery): Promise<PersonView[]> {
  return transport.call<PersonView[]>(
    "people",
    filter ? { filter } : undefined,
  );
}

/** Names a person, or clears the name with `null` or a blank name. */
export function renamePerson(id: number, name: string | null): Promise<void> {
  return transport.call<void>("rename_person", { id, name });
}

/** Shows the people of `from` as `into` from now on; undone per person
 * with `unmergePerson`. */
export function mergePeople(into: number, from: number[]): Promise<void> {
  return transport.call<void>("merge_people", { into, from });
}

/** Shows a merged person on their own again. */
export function unmergePerson(id: number): Promise<void> {
  return transport.call<void>("unmerge_person", { id });
}

/** Keepers per camera and lens, and focal lengths per camera. */
export function libraryStats(): Promise<LibraryStats> {
  return transport.call<LibraryStats>("library_stats");
}

/**
 * What the stored critiques of one style (the main one unless given) say
 * together; recent ones count more.
 */
export function libraryInsights(
  style?: CriticPreset,
): Promise<LibraryInsights> {
  return transport.call<LibraryInsights>(
    "library_insights",
    style ? { style } : {},
  );
}

/** Changes photos' flags and/or ratings; returns the resulting decisions. */
export function setDecisions(
  changes: DecisionChange[],
): Promise<DecisionView[]> {
  return transport.call<DecisionView[]>("set_decisions", { changes });
}

/**
 * Analyzes photos again (every photo without `photoIds`); earlier results
 * stay in use until replaced.
 */
export function reanalyzePhotos(photoIds?: number[]): Promise<ReanalyzeResult> {
  return transport.call<ReanalyzeResult>(
    "reanalyze_photos",
    photoIds ? { photo_ids: photoIds } : undefined,
  );
}

/** Whether decisions have been written to their XMP sidecars. */
export function sidecarStatus(): Promise<SidecarStatus> {
  return transport.call<SidecarStatus>("sidecar_status");
}

/** How many photos background analysis has finished. */
export function analysisStatus(): Promise<AnalysisStatus> {
  return transport.call<AnalysisStatus>("analysis_status");
}

/** Analyzes these photos next (for example the ones on screen). */
export function prioritizeAnalysis(
  photoIds: number[],
): Promise<AnalysisStatus> {
  return transport.call<AnalysisStatus>("prioritize_analysis", {
    photo_ids: photoIds,
  });
}

/** The series a photo belongs to, with its ranking. */
export function photoSeries(photoId: number): Promise<SeriesView> {
  return transport.call<SeriesView>("photo_series", { photo_id: photoId });
}

/**
 * Splits or joins before a photo (`null` removes the correction): the
 * series (default) or, with `level` "pose", the pose within it.
 */
export function editSeries(
  photoId: number,
  edit: SeriesEditView | null,
  level: SeriesLevelView = "group",
): Promise<SeriesView> {
  return transport.call<SeriesView>("edit_series", {
    photo_id: photoId,
    edit,
    level,
  });
}

/** Makes a photo the best of its series, or withdraws that choice. */
export function chooseBest(
  photoId: number,
  best: boolean,
): Promise<SeriesView> {
  return transport.call<SeriesView>("choose_best", {
    photo_id: photoId,
    best,
  });
}

/** The timeline's series and the runs of single photos between them, in the
 * order of `queryPhotos` (sorts by capture time only). */
export function photoGroups(filter?: PhotoQuery): Promise<PhotoGroup[]> {
  return transport.call<PhotoGroup[]>(
    "photo_groups",
    filter ? { filter } : undefined,
  );
}

/** Days with photos matching `filter`, newest first, each with its best
 * photo. A shoot that goes on after midnight stays with the day it began. */
export function calendarDays(filter?: PhotoQuery): Promise<CalendarDay[]> {
  return transport.call<CalendarDay[]>(
    "calendar_days",
    filter ? { filter } : undefined,
  );
}

/** Projects (the user's and the suggested ones), newest first, with their
 * photos matching `filter`; also those where none matches. */
export function projects(filter?: PhotoQuery): Promise<ProjectView[]> {
  return transport.call<ProjectView[]>(
    "projects",
    filter ? { filter } : undefined,
  );
}

/** Makes a project of these photos; with `wholeSeries`, of their series. */
export function createProject(
  name: string | null,
  photoIds: number[],
  wholeSeries = false,
): Promise<ProjectView> {
  return transport.call<ProjectView>("create_project", {
    name,
    photo_ids: photoIds,
    whole_series: wholeSeries,
  });
}

/** Names a project (`null` or blank clears the name) and keeps it. */
export function renameProject(
  id: number,
  name: string | null,
): Promise<ProjectView> {
  return transport.call<ProjectView>("rename_project", { id, name });
}

/** Keeps a suggested project: it is the user's from now on. */
export function keepProject(id: number): Promise<ProjectView> {
  return transport.call<ProjectView>("keep_project", { id });
}

/** Deletes a project, never its photos; `restoreProject` undoes it. A
 * deleted suggestion is not suggested again. */
export function deleteProject(id: number): Promise<void> {
  return transport.call<void>("delete_project", { id });
}

/** Brings a deleted project back as it was. */
export function restoreProject(id: number): Promise<ProjectView> {
  return transport.call<ProjectView>("restore_project", { id });
}

/** Adds photos to a project; with `wholeSeries`, their whole series. */
export function addToProject(
  id: number,
  photoIds: number[],
  wholeSeries = false,
): Promise<ProjectChange> {
  return transport.call<ProjectChange>("add_to_project", {
    id,
    photo_ids: photoIds,
    whole_series: wholeSeries,
  });
}

/** Takes photos out of a project; they stay in the library. */
export function removeFromProject(
  id: number,
  photoIds: number[],
  wholeSeries = false,
): Promise<ProjectChange> {
  return transport.call<ProjectChange>("remove_from_project", {
    id,
    photo_ids: photoIds,
    whole_series: wholeSeries,
  });
}

/** The projects these photos are in, and how many of them each has. */
export function photoProjects(
  photoIds: number[],
): Promise<ProjectMembership[]> {
  return transport.call<ProjectMembership[]>("photo_projects", {
    photo_ids: photoIds,
  });
}

/** Makes one series of the series (and single photos) of these photos. */
export function mergeSeries(photoIds: number[]): Promise<RegroupResult> {
  return transport.call<RegroupResult>("merge_series", {
    photo_ids: photoIds,
  });
}

/** Breaks a photo's series in two: before the photo `before`, or where the
 * photos differ most. */
export function splitSeries(
  photoId: number,
  before: number | null = null,
): Promise<RegroupResult> {
  return transport.call<RegroupResult>("split_series", {
    photo_id: photoId,
    before,
  });
}

/** Returns a merged or split series to the automatic grouping. */
export function resetSeries(photoId: number): Promise<RegroupResult> {
  return transport.call<RegroupResult>("reset_series", { photo_id: photoId });
}

/** Puts photos back into the series they were in (undo and redo). */
export function assignSeries(
  assignments: SeriesAssignment[],
): Promise<RegroupResult> {
  return transport.call<RegroupResult>("assign_series", { assignments });
}

/** Which hardware local AI models run on (probes it when the choice changed). */
export function aiStatus(): Promise<AiStatus> {
  return transport.call<AiStatus>("ai_status");
}

/** What the personal taste model has learned from picks and rejects. */
export function tasteStatus(): Promise<TasteStatus> {
  return transport.call<TasteStatus>("taste_status");
}

/** Whether photo critiques can run (asks the model server when on). */
export function criticStatus(): Promise<CriticStatus> {
  return transport.call<CriticStatus>("critic_status");
}

/** Progress of critiquing the whole library in the background. */
export function backgroundCritiqueStatus(): Promise<BackgroundCritiqueStatus> {
  return transport.call<BackgroundCritiqueStatus>("background_critique_status");
}

/** Lets background work run although the computer is in use, until it is
 * done, or (`now` false) wait again. */
export function runNow(work: WaitingWork, now: boolean): Promise<null> {
  return transport.call<null>("run_now", { work, now });
}

/** Tells the app the user is active (the background critic yields). */
export function reportActivity(): Promise<null> {
  return transport.call<null>("report_activity");
}

/** A photo's stored critiques, at most one per style, the main style first. */
export function getCritiques(photoId: number): Promise<CritiqueView[]> {
  return transport.call<CritiqueView[]>("get_critiques", {
    photo_id: photoId,
  });
}

/** Asks the model to critique a photo (or returns the stored critique). */
export function critiquePhoto(
  photoId: number,
  style: CriticPreset,
  refresh = false,
): Promise<CritiqueView> {
  return transport.call<CritiqueView>("critique_photo", {
    photo_id: photoId,
    style,
    refresh,
  });
}

/** How many photos a rule matches. */
export function countRulePhotos(photos: PhotoRule): Promise<RuleCount> {
  return transport.call<RuleCount>("count_rule_photos", { photos });
}

/** The AI models the app offers, with licenses and download state. */
export function listModels(): Promise<ModelView[]> {
  return transport.call<ModelView[]>("list_models");
}

/** Starts downloading a model; progress arrives as `model_progress`. */
export function installModel(id: string): Promise<ModelView> {
  return transport.call<ModelView>("install_model", { id });
}

export function cancelModel(id: string): Promise<ModelView> {
  return transport.call<ModelView>("cancel_model", { id });
}

/** Deletes a downloaded model. */
export function removeModel(id: string): Promise<ModelView> {
  return transport.call<ModelView>("remove_model", { id });
}

/** Photos matching a description, best first (needs the CLIP models). */
export function searchPhotos(text: string): Promise<SimilarPhoto[]> {
  return transport.call<SimilarPhoto[]>("search_photos", { text });
}

/** What deleting every reject for good would remove (ADR-0018). */
export function planDeleteRejects(): Promise<RejectDeletePlan> {
  return transport.call<RejectDeletePlan>("plan_delete_rejects");
}

/**
 * Starts deleting every reject, from disk and catalog, in the background.
 * Permanent; the plan is what the user confirmed.
 */
export function deleteRejects(
  plan: Pick<RejectDeletePlan, "photos">,
): Promise<RejectDeleteStatus> {
  const args: DeleteRejectsArgs = { expected_photos: plan.photos };
  return transport.call<RejectDeleteStatus>("delete_rejects", args);
}

export function deleteRejectsStatus(): Promise<RejectDeleteStatus> {
  return transport.call<RejectDeleteStatus>("delete_rejects_status");
}

/** Stops deleting after the photo being worked on. */
export function cancelDeleteRejects(): Promise<RejectDeleteStatus> {
  return transport.call<RejectDeleteStatus>("cancel_delete_rejects");
}

/**
 * Forgets the files of deleted rejects, so importing them again is no
 * longer skipped. Returns how many were remembered.
 */
export function forgetDeletedRejects(): Promise<number> {
  return transport.call<number>("forget_deleted_rejects");
}

/** How many rejected photos `moveRejects` would move, and what can be undone. */
export function planRejectMove(): Promise<RejectMovePlan> {
  return transport.call<RejectMovePlan>("plan_reject_move");
}

/** Moves rejected photos into the library's `_Rejected` folder. */
export function moveRejects(): Promise<RejectMoveResult> {
  return transport.call<RejectMoveResult>("move_rejects");
}

/** Moves the latest batch of moved rejects back. */
export function undoRejectMove(batch: number): Promise<RejectMoveResult> {
  return transport.call<RejectMoveResult>("undo_reject_move", { batch });
}

/** Starts exporting photos (by default the picks); progress arrives as
 * `export_progress`. */
export function startExport(args: ExportArgs): Promise<ExportStatus> {
  return transport.call<ExportStatus>("start_export", args);
}

export function exportStatus(): Promise<ExportStatus> {
  return transport.call<ExportStatus>("export_status");
}

export function cancelExport(): Promise<ExportStatus> {
  return transport.call<ExportStatus>("cancel_export");
}
