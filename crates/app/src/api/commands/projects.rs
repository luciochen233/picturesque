//! Projects: photos that belong together beyond one series (ADR-0025).

use super::super::*;
use super::library::filter_args;
use crate::projects::{
    CreateProjectArgs, PhotoProjectsArgs, ProjectArgs, ProjectPhotosArgs, RenameProjectArgs,
};

/// The commands this module handles.
pub(in crate::api) const COMMANDS: &[&str] = &[
    "projects",
    "create_project",
    "rename_project",
    "keep_project",
    "delete_project",
    "restore_project",
    "add_to_project",
    "remove_from_project",
    "photo_projects",
];

impl Api {
    pub(in crate::api) fn projects_command(
        &self,
        command: &str,
        args: Value,
    ) -> Result<Value, ApiError> {
        match command {
            "projects" => {
                let filter = filter_args(command, args)?;
                respond(
                    self.projects
                        .projects(filter.as_ref())
                        .map_err(catalog_error)?,
                )
            }
            "create_project" => {
                let args: CreateProjectArgs = parse_args(command, args)?;
                respond(self.projects.create(&args).map_err(project_error)?)
            }
            "rename_project" => {
                let args: RenameProjectArgs = parse_args(command, args)?;
                respond(self.projects.rename(&args).map_err(project_error)?)
            }
            "keep_project" => {
                let args: ProjectArgs = parse_args(command, args)?;
                respond(self.projects.keep(args).map_err(project_error)?)
            }
            "delete_project" => {
                let args: ProjectArgs = parse_args(command, args)?;
                self.projects.delete(args).map_err(project_error)?;
                Ok(Value::Null)
            }
            "restore_project" => {
                let args: ProjectArgs = parse_args(command, args)?;
                respond(self.projects.restore(args).map_err(project_error)?)
            }
            "add_to_project" => {
                let args: ProjectPhotosArgs = parse_args(command, args)?;
                respond(self.projects.add(&args).map_err(project_error)?)
            }
            "remove_from_project" => {
                let args: ProjectPhotosArgs = parse_args(command, args)?;
                respond(self.projects.remove(&args).map_err(project_error)?)
            }
            "photo_projects" => {
                let args: PhotoProjectsArgs = parse_args(command, args)?;
                respond(self.projects.of_photos(&args).map_err(project_error)?)
            }
            _ => Err(unknown_command(command)),
        }
    }
}
