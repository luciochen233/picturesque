//! [`Critic`] adapters (ADR-0016): the built-in critic's helper process and
//! servers with an OpenAI-compatible chat API.

mod helper;
mod http;

pub use helper::{HelperCritic, IDLE, locate as locate_helper};
pub use http::HttpCritic;

use picturesque_app::ports::critic::{Critic, CriticBackend, CriticError, CriticRequest};
use picturesque_core::base64;
use picturesque_core::critic_protocol::HelperRequest;

/// Sends each request to the backend it names.
#[derive(Debug, Clone, Default)]
pub struct CriticAdapter {
    pub http: HttpCritic,
    pub helper: HelperCritic,
}

impl CriticAdapter {
    pub fn new() -> Self {
        Self::default()
    }
}

/// The request's image as a small JPEG in base64.
fn encoded(r: &CriticRequest<'_>) -> Result<Option<String>, CriticError> {
    r.image
        .map(|image| {
            crate::images::jpeg_for_upload(image, r.max_edge)
                .map(|jpeg| base64::encode(&jpeg))
                .map_err(CriticError::Image)
        })
        .transpose()
}

impl Critic for CriticAdapter {
    fn models(&self, server: &str) -> Result<Vec<String>, CriticError> {
        self.http.models(server)
    }

    fn builtin_problem(&self) -> Option<String> {
        self.helper.problem()
    }

    fn ask(&self, r: &CriticRequest<'_>) -> Result<String, CriticError> {
        match r.backend {
            CriticBackend::Server { url, model } => self.http.ask(url, model, r),
            CriticBackend::Builtin { model, mmproj, gpu } => {
                let image = encoded(r)?.unwrap_or_default();
                let request = HelperRequest {
                    model: model.to_path_buf(),
                    mmproj: mmproj.to_path_buf(),
                    gpu,
                    system: r.system.to_owned(),
                    prompt: r.prompt.to_owned(),
                    image,
                    schema: r.schema.to_string(),
                    max_tokens: 0,
                    threads: 0,
                };
                self.helper.ask(request, r.background)
            }
        }
    }

    fn interrupt(&self) {
        self.helper.interrupt();
    }

    fn release(&self) {
        self.helper.release();
    }
}
