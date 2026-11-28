fn main() {
    // Windows gives the main thread a 1 MB stack. Tauri runs synchronous commands there, and in
    // debug builds `save_config_cmd` (a large LensConfig, copied a few times, plus everything it
    // re-applies) came close enough that small additions overflowed it in the failsafe E2E
    // ("thread 'main' has overflowed its stack", exit 0xC00000FD). 8 MB, like Linux.
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") && std::env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("msvc") {
        println!("cargo:rustc-link-arg-bins=/STACK:8388608");
    }
    tauri_build::build()
}
