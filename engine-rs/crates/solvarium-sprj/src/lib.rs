//! Spider Project native `.sprj` files, read in Rust.
//!
//! Port of the table framing of `app/src/io/sprj.js` (the JavaScript reader stays the reference for the
//! schedule tables). This crate reads only the access restriction: table kind 142 (access rights) and
//! kind 143 (users), see [`read_access`].

pub mod access;
mod tags;

pub use access::{AccessRight, Login, NotSprj, Secret, SprjAccess, User, read_access};
pub use tags::Value;
