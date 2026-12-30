//! Spider Project native `.sprj` files: lossless binary layout parser, round-trip preserver,
//! structured validator, and access-rights reader (tables 142 / 143).

pub mod access;
pub mod document;
pub mod knowledge;
pub mod slv_bridge;
pub mod spider_carry;
pub mod spider_edit;
pub mod spider_json;
pub mod spider_model;
pub mod spider_org;
mod tags;

pub use access::{AccessRight, Login, NotSprj, Secret, SprjAccess, User, read_access};
pub use document::{
    DictEntry, RawTag, SPRJ_MAGIC, SprjDiagnostic, SprjLayout, SprjProject, SprjRecord, SprjTable,
    SprjValidation, kind_key, parse_sprj_layout, preserve_sprj_roundtrip, serialize_record,
    validate_sprj,
};
pub use knowledge::{SPRJ_KNOWLEDGE_JSON, SprjKnowledge, sprj_knowledge};
pub use slv_bridge::{slv_to_sprj_bytes, sprj_bytes_to_slv};
pub use spider_carry::{
    CARRY_MAX_CHARS, CarriedAttribute, SpiderCarry, SpiderCarryCounts, build_spider_carry,
    carried_attributes, spider_from_source,
};
pub use spider_edit::{
    EDIT_KINDS_COVERED, EDIT_KINDS_UNCOVERED, SpiderEditEntry, SyncSpiderResult,
    format_spider_dir_date, sync_spider_source_with_base,
};
pub use spider_json::{
    KEEP_WHOLE, MS_DAY, SPIDER_REF_COLS, SPIDER_SOURCE_MAX_CHARS, SPIDER_SOURCE_SOFT_CHARS,
    SPIDER_VIRTUAL, SpiderCalendar, SpiderCalendarException, SpiderCalendarModel, SpiderJsonError,
    SpiderProjectDiff, SpiderRepeat, SpiderStaleExport, SpiderVariableLoadItem,
    SpiderVariableLoadResult, SpiderWeek, add_spider_period, diff_projects, fix_cyrillic_str,
    format_spider_date, intersect_shifts, parse_spider_date, parse_spider_json,
    project_to_spider_tab_text, read_spider_calendar_model, reduce_spider_source,
    repair_spider_text, spider_fingerprint, spider_load, spider_resource_fingerprint,
    spider_stale_export, spider_var_min, spider_variable_load,
};
pub use spider_model::{
    MODEL_EXT_MAX_CHARS, SpiderImportMapEntry, SpiderModelExtResult, SpiderModelReport, extra_keys,
    spider_import_map, spider_model_ext,
};
pub use spider_org::{SpiderOrgResult, SpiderProgrammeResult, spider_org, spider_programme};
pub use tags::Value;
