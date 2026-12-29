//! Build script: rebuild when a migration changes.
//!
//! `sqlx::migrate!()` embeds `migrations/` at compile time, but Cargo only
//! knows to recompile when Rust sources change. Without this, adding a
//! migration could leave a stale binary that silently lacks it.

fn main() {
    println!("cargo:rerun-if-changed=migrations");
}
