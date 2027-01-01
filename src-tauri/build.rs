fn main() {
    // ONNX Runtime's WebGPU provider links libwebgpu_dawn.dylib through
    // @rpath. Let the executable find it in the app bundle
    // (tauri.macos.conf.json puts it there) and, for a plain cargo build,
    // next to itself; without an rpath macOS stops the app at launch.
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!("cargo:rustc-link-arg-bins=-Wl,-rpath,@executable_path/../Frameworks");
        println!("cargo:rustc-link-arg-bins=-Wl,-rpath,@executable_path");
    }
    tauri_build::build();
}
