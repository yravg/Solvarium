//! Spider Project native `.sprj` files: lossless binary layout parser, round-trip preserver,
//! structured validator, and access-rights reader (tables 142 / 143).

pub mod access;
pub mod document;
pub mod slv_bridge;
mod tags;

pub use access::{AccessRight, Login, NotSprj, Secret, SprjAccess, User, read_access};
pub use document::{
    DictEntry, RawTag, SPRJ_MAGIC, SprjDiagnostic, SprjLayout, SprjProject, SprjRecord, SprjTable,
    SprjValidation, kind_key, parse_sprj_layout, preserve_sprj_roundtrip, serialize_record,
    validate_sprj,
};
pub use slv_bridge::{slv_to_sprj_bytes, sprj_bytes_to_slv};
pub use tags::Value;
