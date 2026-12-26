//! Running the model with llama.cpp (`spikes/llama/results.md`).

use std::num::NonZeroU32;
use std::path::PathBuf;
use std::time::Instant;

use llama_cpp_2::context::LlamaContext;
use llama_cpp_2::context::params::LlamaContextParams;
use llama_cpp_2::context::session::{LlamaStateSeqFlags, SeqState};
use llama_cpp_2::llama_backend::LlamaBackend;
use llama_cpp_2::llama_batch::LlamaBatch;
use llama_cpp_2::model::params::LlamaModelParams;
use llama_cpp_2::model::{LlamaChatMessage, LlamaModel};
use llama_cpp_2::mtmd::{
    MtmdBitmap, MtmdContext, MtmdContextParams, MtmdInputChunks, MtmdInputText, mtmd_default_marker,
};
use llama_cpp_2::sampling::LlamaSampler;
use llama_cpp_2::token::LlamaToken;
use llama_cpp_2::token::data::LlamaTokenData;
use llama_cpp_2::token::data_array::LlamaTokenDataArray;
use llama_cpp_2::{LlamaBackendDeviceType, LogOptions, json_schema_to_grammar};
use picturesque_core::base64;
use picturesque_core::critic_protocol::{HelperReply, HelperRequest};

/// The instructions (about 1,400 tokens), the image (about 430 at 768 px)
/// and the reply fit with room to spare.
const CONTEXT: u32 = 3072;
const BATCH: u32 = 1024;
/// Low: critiques should be steady, not creative.
const TEMPERATURE: f32 = 0.2;

/// A loaded model and its vision projector.
struct Loaded {
    model: PathBuf,
    mmproj: PathBuf,
    gpu: bool,
    llama: LlamaModel,
    mtmd: MtmdContext,
    device: String,
    instructions: Option<Instructions>,
}

/// What the model made of the part of the prompt before the photo. It is
/// the same for every photo, and reading it takes longer than reading the
/// photo, so it is kept (about 200 MB) for the next one.
struct Instructions {
    text: String,
    state: SeqState,
    /// Position after the text.
    end: i32,
}

pub struct Engine {
    backend: Option<LlamaBackend>,
    loaded: Option<Loaded>,
    threads: i32,
}

impl Engine {
    pub fn new() -> Self {
        Self {
            backend: None,
            loaded: None,
            threads: std::thread::available_parallelism()
                .map_or(4, |n| n.get())
                .try_into()
                .unwrap_or(4),
        }
    }

    pub fn critique(&mut self, request: &HelperRequest) -> HelperReply {
        let start = Instant::now();
        match self.run(request) {
            Ok((text, device)) => HelperReply::Done {
                text,
                device,
                seconds: start.elapsed().as_secs_f32(),
            },
            Err(message) => HelperReply::Failed { message },
        }
    }

    fn backend(&mut self) -> Result<&LlamaBackend, String> {
        if self.backend.is_none() {
            // GPU backends and the best CPU variant are libraries beside
            // the helper.
            let exe = std::env::current_exe().map_err(|e| e.to_string())?;
            if let Some(dir) = exe.parent() {
                llama_cpp_2::llama_backend::load_backends_from_path(dir);
            }
            let mut backend = LlamaBackend::init().map_err(|e| e.to_string())?;
            backend.void_logs();
            // The vision projector logs on its own.
            llama_cpp_2::send_logs_to_tracing(LogOptions::default().with_logs_enabled(false));
            self.backend = Some(backend);
        }
        Ok(self.backend.as_ref().expect("just set"))
    }

    /// Loads the request's model unless it is the loaded one.
    fn load(&mut self, request: &HelperRequest) -> Result<(), String> {
        if let Some(l) = &self.loaded
            && l.model == request.model
            && l.mmproj == request.mmproj
            && l.gpu == request.gpu
        {
            return Ok(());
        }
        self.loaded = None;
        let threads = self.threads;
        let backend = self.backend()?;
        let gpu = request.gpu.then(gpu_device).flatten();
        let params =
            LlamaModelParams::default().with_n_gpu_layers(if gpu.is_some() { 999 } else { 0 });
        let llama = LlamaModel::load_from_file(backend, &request.model, &params)
            .map_err(|e| format!("cannot load the model: {e}"))?;
        let mtmd = MtmdContext::init_from_file(
            request
                .mmproj
                .to_str()
                .ok_or("the projector's path is not UTF-8")?,
            &llama,
            &MtmdContextParams {
                use_gpu: gpu.is_some(),
                print_timings: false,
                n_threads: threads,
                media_marker: std::ffi::CString::new(mtmd_default_marker())
                    .expect("the marker has no NUL"),
                image_min_tokens: -1,
                image_max_tokens: -1,
            },
        )
        .map_err(|e| format!("cannot load the vision projector: {e}"))?;
        if !mtmd.support_vision() {
            return Err("the projector does not handle images".into());
        }
        self.loaded = Some(Loaded {
            model: request.model.clone(),
            mmproj: request.mmproj.clone(),
            gpu: request.gpu,
            llama,
            mtmd,
            device: gpu.unwrap_or_else(|| "CPU".into()),
            instructions: None,
        });
        Ok(())
    }

    fn run(&mut self, request: &HelperRequest) -> Result<(String, String), String> {
        self.load(request)?;
        let threads = match request.threads {
            0 => self.threads,
            n => i32::try_from(n).unwrap_or(self.threads).min(self.threads),
        };
        let backend = self.backend.as_ref().expect("loaded with the model");
        let loaded = self.loaded.as_mut().expect("just loaded");
        let llama = &loaded.llama;

        let template = llama
            .chat_template(None)
            .map_err(|e| format!("the model has no chat template: {e}"))?;
        let message = |role: &str, content: String| {
            LlamaChatMessage::new(role.into(), content).map_err(|e| e.to_string())
        };
        // Without a photo the prompt is all there is.
        let marker = if request.image.is_empty() {
            ""
        } else {
            mtmd_default_marker()
        };
        let prompt = llama
            .apply_chat_template(
                &template,
                &[
                    message("system", request.system.clone())?,
                    message("user", format!("{marker}{}", request.prompt))?,
                ],
                true,
            )
            .map_err(|e| e.to_string())?;

        // The instructions, and the part that differs from request to request.
        let (before, rest) = prompt.split_at(if marker.is_empty() {
            0
        } else {
            prompt
                .find(marker)
                .ok_or("the model's chat template drops the photo")?
        });

        let bitmap = if marker.is_empty() {
            None
        } else {
            let jpeg = base64::decode(&request.image).ok_or("the image is not base64")?;
            Some(
                MtmdBitmap::from_buffer(&loaded.mtmd, &jpeg, false)
                    .map_err(|e| format!("cannot read the image: {e}"))?,
            )
        };
        let images: Vec<&MtmdBitmap> = bitmap.iter().collect();
        let instructions = if before.is_empty() {
            None
        } else {
            Some(tokenize(&loaded.mtmd, before, true, &[])?)
        };
        let rest = tokenize(&loaded.mtmd, rest, before.is_empty(), &images)?;
        let tokens = instructions
            .as_ref()
            .map_or(0, MtmdInputChunks::total_tokens)
            + rest.total_tokens();
        if tokens + request.max_tokens as usize > CONTEXT as usize {
            return Err(format!("the prompt is too long ({tokens} tokens)"));
        }

        let mut ctx = llama
            .new_context(
                backend,
                LlamaContextParams::default()
                    .with_n_ctx(NonZeroU32::new(CONTEXT))
                    .with_n_batch(BATCH)
                    .with_n_threads(threads)
                    .with_n_threads_batch(threads),
            )
            .map_err(|e| format!("cannot start the model: {e}"))?;
        let start = match &instructions {
            None => 0,
            Some(instructions) => match recall(&loaded.instructions, before, &mut ctx) {
                Some(end) => end,
                None => {
                    let end = instructions
                        .eval_chunks(&mut loaded.mtmd, &mut ctx, 0, 0, BATCH as i32, false)
                        .map_err(|e| format!("cannot read the instructions: {e}"))?;
                    // Without it, the next photo only takes longer.
                    loaded.instructions = ctx
                        .state_seq_get(0, LlamaStateSeqFlags::empty())
                        .ok()
                        .map(|state| Instructions {
                            text: before.to_owned(),
                            state,
                            end,
                        });
                    end
                }
            },
        };
        let n_past = rest
            .eval_chunks(&mut loaded.mtmd, &mut ctx, start, 0, BATCH as i32, true)
            .map_err(|e| format!("cannot read the photo: {e}"))?;

        // A grammar from the schema makes the reply valid JSON.
        let grammar = json_schema_to_grammar(&request.schema)
            .map_err(|e| format!("invalid reply schema: {e}"))?;
        let mut writer = Writer {
            grammar: LlamaSampler::grammar(llama, &grammar, "root").map_err(|e| e.to_string())?,
            choice: LlamaSampler::chain_simple([
                LlamaSampler::temp(TEMPERATURE),
                LlamaSampler::dist(0x5EED),
            ]),
        };
        let vocab = llama.vocab();
        let mut text = Vec::new();
        let mut batch = LlamaBatch::new(1, 1);
        let end = n_past + i32::try_from(request.max_tokens).unwrap_or(i32::MAX);
        for position in n_past..end {
            let token = writer.next(&ctx)?;
            if vocab.is_eog(token) {
                break;
            }
            text.extend(vocab.token_to_piece(token, false, None));
            batch.clear();
            batch
                .add(token, position, &[0], true)
                .map_err(|e| e.to_string())?;
            ctx.decode(&mut batch)
                .map_err(|e| format!("the model failed: {e}"))?;
        }
        Ok((
            String::from_utf8_lossy(&text).into_owned(),
            loaded.device.clone(),
        ))
    }
}

/// Chooses the reply's tokens.
struct Writer {
    /// Keeps the reply valid JSON of the schema.
    grammar: LlamaSampler,
    choice: LlamaSampler,
}

impl Writer {
    /// The token after the last evaluated one.
    ///
    /// Holding the whole vocabulary against the grammar takes 15 to 30 ms, up
    /// to as long as the model itself. So one token is chosen first, and the
    /// others are only looked at when it does not fit, which leaves the odds
    /// of each the same.
    fn next(&mut self, ctx: &LlamaContext) -> Result<LlamaToken, String> {
        let mut choose = |mut from: LlamaTokenDataArray| {
            from.apply_sampler(&mut self.choice);
            from.selected_token()
                .ok_or_else(|| "the model chose no token".to_owned())
        };
        let mut token = choose(ctx.token_data_array_ith(-1))?;
        let mut alone = LlamaTokenDataArray::new(vec![LlamaTokenData::new(token, 1.0, 0.0)], false);
        alone.apply_sampler(&mut self.grammar);
        if alone.data[0].logit() == f32::NEG_INFINITY {
            let mut fitting = ctx.token_data_array_ith(-1);
            fitting.apply_sampler(&mut self.grammar);
            token = choose(fitting)?;
        }
        self.grammar
            .try_accept(token)
            .map_err(|e| format!("the reply left its schema: {e}"))?;
        Ok(token)
    }
}

fn tokenize(
    mtmd: &MtmdContext,
    text: &str,
    start: bool,
    images: &[&MtmdBitmap],
) -> Result<MtmdInputChunks, String> {
    mtmd.tokenize(
        MtmdInputText {
            text: text.to_owned(),
            add_special: start,
            parse_special: true,
        },
        images,
    )
    .map_err(|e| format!("cannot prepare the prompt: {e}"))
}

/// Puts kept instructions into a new context, if they are the same `text`;
/// returns the position after them.
fn recall(kept: &Option<Instructions>, text: &str, ctx: &mut LlamaContext) -> Option<i32> {
    let kept = kept.as_ref().filter(|k| k.text == text)?;
    if ctx.state_seq_set(&kept.state, 0).is_ok() {
        return Some(kept.end);
    }
    // Whatever was read of it must not stay.
    ctx.clear_kv_cache();
    None
}

/// The GPU to use: a discrete or integrated GPU llama.cpp found (Vulkan or
/// Metal), by its description; `None` to use the CPU.
fn gpu_device() -> Option<String> {
    llama_cpp_2::list_llama_ggml_backend_devices()
        .into_iter()
        .find(|d| {
            matches!(
                d.device_type,
                LlamaBackendDeviceType::Gpu | LlamaBackendDeviceType::IntegratedGpu
            ) && !is_software(&d.description)
        })
        .map(|d| d.description)
}

/// Software Vulkan drivers are much slower than the CPU path (ADR-0006).
fn is_software(description: &str) -> bool {
    let d = description.to_lowercase();
    ["llvmpipe", "lavapipe", "swiftshader"]
        .iter()
        .any(|s| d.contains(s))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn software_renderers_are_not_gpus() {
        assert!(is_software("llvmpipe (LLVM 19.1.7, 256 bits)"));
        assert!(is_software("SwiftShader Device (Subzero)"));
        assert!(!is_software("AMD Radeon 780M Graphics (RADV PHOENIX)"));
    }
}
