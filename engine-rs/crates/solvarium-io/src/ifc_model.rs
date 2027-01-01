//! Unified IFC STEP (`IFC2X3`, `IFC4`, `IFC4X3_ADD2`) and version-pinned IFCX (`ifcx_alpha`)
//! building-model + 4D schedule parser, writer, and independent validator.
//!
//! Schedule entities (`IfcWorkPlan`, `IfcWorkSchedule`, `IfcTask`, `IfcRelSequence`,
//! `IfcWorkCalendar`) are delegated to [`crate::ifc43`] with zero duplicate parsing.

use std::collections::{BTreeMap, BTreeSet, HashMap};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use solvarium_core::slv_codec::sha256_hex;

use crate::ifc43::{IfcReadResult, IfcScheduleInput, parse_ifc43_schedule, write_ifc43_schedule};

/// Maximum accepted IFC / IFCX payload size (100 MB).
pub const MAX_IFC_MODEL_BYTES: usize = 100 * 1024 * 1024;
/// Pinned buildingSMART IFC5-development IFCX version supported by this module.
pub const IFCX_PINNED_VERSION: &str = "ifcx_alpha";
/// Default core import URI for pinned `ifcx_alpha` documents.
pub const IFCX_CORE_IMPORT_URI: &str =
    "https://ifcx.dev/@standards.buildingsmart.org/ifc/core/ifc@v5a.ifcx";
/// Maximum unknown raw STEP entities copied into `unknown_fields` to bound memory.
const MAX_PRESERVED_UNKNOWN_ENTITIES: usize = 256;
/// Maximum elements parsed per model to guard against pathological files.
const MAX_ELEMENTS: usize = 50_000;

const IFC_GUID_CHARS: &[u8; 64] =
    b"0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$";

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BimUnits {
    pub length: f64,
    pub area: f64,
    pub volume: f64,
    pub weight: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub length_name: Option<String>,
}

impl Default for BimUnits {
    fn default() -> Self {
        Self {
            length: 1.0,
            area: 1.0,
            volume: 1.0,
            weight: 1.0,
            length_name: Some("METRE".to_string()),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BimBoundingBox {
    pub min: [f64; 3],
    pub max: [f64; 3],
    pub o: [f64; 3],
    pub u: [f64; 3],
    pub v: [f64; 3],
    pub w: [f64; 3],
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BimMesh {
    pub positions: Vec<f64>,
    pub normals: Vec<f64>,
    pub indices: Vec<u32>,
    #[serde(default = "default_mesh_color")]
    pub color: [f64; 4],
}

fn default_mesh_color() -> [f64; 4] {
    [0.62, 0.72, 0.84, 1.0]
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BimSpatialNode {
    pub id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub express_id: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub path: Option<String>,
    pub guid: String,
    pub cls: String,
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub elevation: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub world_placement: Option<Frame3>,
    #[serde(default)]
    pub children: Vec<BimSpatialNode>,
    #[serde(default)]
    pub element_ids: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BimElement {
    pub id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub express_id: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub path: Option<String>,
    pub guid: String,
    pub cls: String,
    pub name: String,
    #[serde(default)]
    pub storey: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub world_placement: Option<Frame3>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub quantity_types: BTreeMap<String, BTreeMap<String, String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub discipline: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub area_module: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub deck: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub facility: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub commissioning_system: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub family: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub activity_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub r#box: Option<BimBoundingBox>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mesh: Option<BimMesh>,
    #[serde(default)]
    pub props: BTreeMap<String, BTreeMap<String, Value>>,
    #[serde(default)]
    pub qsets: BTreeMap<String, BTreeMap<String, Value>>,
    #[serde(default)]
    pub unknown_attrs: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BimModelSnapshot {
    pub format: String,
    pub schema: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ifcx_version: Option<String>,
    pub source_file: String,
    pub source_sha256: String,
    #[serde(default)]
    pub units: BimUnits,
    #[serde(default)]
    pub spatial: BimSpatialNode,
    #[serde(default)]
    pub elements: Vec<BimElement>,
    #[serde(default)]
    pub unknown_fields: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IfcModelParseResult {
    pub ok: bool,
    pub format: String,
    pub schema: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ifcx_version: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error_code: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model: Option<BimModelSnapshot>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub schedule: Option<IfcReadResult>,
    pub source_sha256: String,
    #[serde(default)]
    pub warnings: Vec<String>,
    #[serde(default)]
    pub errors: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IfcModelWriteInput {
    pub model: BimModelSnapshot,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub schedule: Option<IfcScheduleInput>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub author: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub timestamp: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IfcModelWriteResult {
    pub ok: bool,
    pub format: String,
    pub schema: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ifcx_version: Option<String>,
    pub text: String,
    pub sha256: String,
    pub element_count: usize,
    pub task_count: usize,
    #[serde(default)]
    pub warnings: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IfcValidationReport {
    pub ok: bool,
    pub format: String,
    pub schema: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ifcx_version: Option<String>,
    pub sha256: String,
    pub entity_count: usize,
    pub element_count: usize,
    pub task_count: usize,
    pub dangling_refs: usize,
    #[serde(default)]
    pub warnings: Vec<String>,
    #[serde(default)]
    pub errors: Vec<String>,
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

fn fail_parse(
    format: &str,
    code: &str,
    msg: impl Into<String>,
    sha: String,
) -> IfcModelParseResult {
    IfcModelParseResult {
        ok: false,
        format: format.to_string(),
        schema: String::new(),
        ifcx_version: None,
        error_code: Some(code.to_string()),
        model: None,
        schedule: None,
        source_sha256: sha,
        warnings: Vec::new(),
        errors: vec![msg.into()],
    }
}

fn deterministic_guid(seed: &str) -> String {
    crate::ifc43::deterministic_ifc_guid(&format!("MODEL:{seed}"))
}

fn step_escape(s: &str) -> String {
    let quoted = crate::ifc43::step_escape(s);
    quoted[1..quoted.len() - 1].to_owned()
}

fn valid_global_id(id: &str) -> bool {
    id.len() == 22
        && matches!(id.as_bytes()[0], b'0'..=b'3')
        && id.as_bytes().iter().all(|b| IFC_GUID_CHARS.contains(b))
}

fn step_real(value: f64) -> String {
    let mut number = value.to_string();
    if !number.contains('.') {
        number.push('.');
    }
    number
}

fn is_spatial_class(class: &str) -> bool {
    matches!(
        class,
        "IFCPROJECT"
            | "IFCSITE"
            | "IFCBUILDING"
            | "IFCBUILDINGSTOREY"
            | "IFCSPACE"
            | "IFCFACILITY"
            | "IFCFACILITYPARTCOMMON"
            | "IFCBRIDGE"
            | "IFCBRIDGEPART"
            | "IFCMARINEFACILITY"
            | "IFCMARINEPART"
            | "IFCROAD"
            | "IFCROADPART"
            | "IFCRAILWAY"
            | "IFCRAILWAYPART"
    )
}

fn step_product_class(class: &str) -> (&str, &str) {
    match class {
        "IFCDISTRIBUTIONELEMENT"
        | "IFCFURNISHINGELEMENT"
        | "IFCCIVILELEMENT"
        | "IFCEARTHWORKSELEMENT"
        | "IFCDEEPFOUNDATION"
        | "IFCBUILTELEMENT"
        | "IFCFLOWSEGMENT"
        | "IFCFLOWTERMINAL"
        | "IFCFLOWFITTING"
        | "IFCFLOWCONTROLLER"
        | "IFCFLOWMOVINGDEVICE"
        | "IFCFLOWSTORAGEDEVICE"
        | "IFCENERGYCONVERSIONDEVICE" => (class, ""),
        "IFCBUILDINGELEMENTPROXY"
        | "IFCWALL"
        | "IFCWALLSTANDARDCASE"
        | "IFCCOLUMN"
        | "IFCBEAM"
        | "IFCSLAB"
        | "IFCFOOTING"
        | "IFCMEMBER"
        | "IFCPLATE"
        | "IFCROOF"
        | "IFCSTAIR"
        | "IFCRAMP"
        | "IFCRAMPFLIGHT"
        | "IFCCURTAINWALL"
        | "IFCCOVERING"
        | "IFCRAILING"
        | "IFCBUILDINGELEMENTPART"
        | "IFCTANK"
        | "IFCPUMP"
        | "IFCVALVE"
        | "IFCPIPEFITTING"
        | "IFCDUCTFITTING"
        | "IFCCABLECARRIERFITTING"
        | "IFCCHIMNEY"
        | "IFCTRACKELEMENT"
        | "IFCPIPESEGMENT"
        | "IFCDUCTSEGMENT"
        | "IFCCABLECARRIERSEGMENT"
        | "IFCGEOGRAPHICELEMENT"
        | "IFCPAVEMENT"
        | "IFCKERB"
        | "IFCRAIL"
        | "IFCBEARING"
        | "IFCSIGN"
        | "IFCSIGNAL" => (class, ",$"),
        "IFCMECHANICALFASTENER" => (class, ",$,$,$"),
        "IFCPILE" => (class, ",$,$"),
        "IFCCOLUMNSTANDARDCASE" => ("IFCCOLUMN", ",$"),
        "IFCBEAMSTANDARDCASE" => ("IFCBEAM", ",$"),
        "IFCSLABSTANDARDCASE" => ("IFCSLAB", ",$"),
        "IFCMEMBERSTANDARDCASE" => ("IFCMEMBER", ",$"),
        "IFCPLATESTANDARDCASE" => ("IFCPLATE", ",$"),
        "IFCSTAIRFLIGHT" | "IFCDOOR" | "IFCWINDOW" => (class, ",$,$,$,$,$"),
        "IFCREINFORCINGBAR" => (class, ",$,$,$,$,$,$"),
        "IFCREINFORCINGMESH" => (class, ",$,$,$,$,$,$,$,$,$,$"),
        _ => ("IFCBUILDINGELEMENTPROXY", ",$"),
    }
}

fn step_unescape(s: &str) -> String {
    s.replace("''", "'")
}

fn pretty_ifc_class(raw: &str) -> String {
    let up = raw.trim().to_ascii_uppercase();
    let stripped = up
        .strip_prefix("IFC")
        .unwrap_or(&up)
        .trim_end_matches("STANDARDCASE");
    match stripped {
        "BUILDINGELEMENTPROXY" => "IfcBuildingElementProxy".to_string(),
        "BUILDINGSTOREY" => "IfcBuildingStorey".to_string(),
        "CURTAINWALL" => "IfcCurtainWall".to_string(),
        "PIPESEGMENT" => "IfcPipeSegment".to_string(),
        "DUCTSEGMENT" => "IfcDuctSegment".to_string(),
        "CABLECARRIERSEGMENT" => "IfcCableCarrierSegment".to_string(),
        "FURNISHINGELEMENT" => "IfcFurnishingElement".to_string(),
        "CIVILELEMENT" => "IfcCivilElement".to_string(),
        "BUILTELEMENT" => "IfcBuiltElement".to_string(),
        "EQUIPMENTELEMENT" => "IfcDistributionElement".to_string(),
        "REINFORCINGBAR" => "IfcReinforcingBar".to_string(),
        "REINFORCINGMESH" => "IfcReinforcingMesh".to_string(),
        "STAIRFLIGHT" => "IfcStairFlight".to_string(),
        "RAMPFLIGHT" => "IfcRampFlight".to_string(),
        "DEEPFOUNDATION" => "IfcDeepFoundation".to_string(),
        "FACILITYPARTCOMMON" => "IfcFacilityPartCommon".to_string(),
        "BRIDGEPART" => "IfcBridgePart".to_string(),
        "MARINEFACILITY" => "IfcMarineFacility".to_string(),
        "MARINEPART" => "IfcMarinePart".to_string(),
        "ROADPART" => "IfcRoadPart".to_string(),
        "RAILWAYPART" => "IfcRailwayPart".to_string(),
        "PIPEFITTING" => "IfcPipeFitting".to_string(),
        "DUCTFITTING" => "IfcDuctFitting".to_string(),
        "CABLECARRIERFITTING" => "IfcCableCarrierFitting".to_string(),
        "MECHANICALFASTENER" => "IfcMechanicalFastener".to_string(),
        "TRACKELEMENT" => "IfcTrackElement".to_string(),
        other => {
            let mut chars = other.chars();
            match chars.next() {
                Some(first) => format!("Ifc{}{}", first, chars.as_str().to_ascii_lowercase()),
                None => "IfcBuildingElementProxy".to_string(),
            }
        }
    }
}

fn step_class_upper(cls: &str) -> String {
    let up = cls.trim().to_ascii_uppercase();
    if up.starts_with("IFC") {
        up
    } else if up.is_empty() {
        "IFCBUILDINGELEMENTPROXY".to_string()
    } else {
        format!("IFC{up}")
    }
}

fn is_supported_step_schema(schema: &str) -> bool {
    let up = schema.trim().to_ascii_uppercase();
    up == "IFC2X3"
        || up.starts_with("IFC2X3_")
        || up == "IFC4"
        || up.starts_with("IFC4_")
        || up == "IFC4X3"
        || up.starts_with("IFC4X3_")
}

fn is_building_element_class(ty: &str) -> bool {
    matches!(
        ty,
        "IFCBUILDINGELEMENTPROXY"
            | "IFCWALL"
            | "IFCWALLSTANDARDCASE"
            | "IFCCOLUMN"
            | "IFCCOLUMNSTANDARDCASE"
            | "IFCBEAM"
            | "IFCBEAMSTANDARDCASE"
            | "IFCSLAB"
            | "IFCSLABSTANDARDCASE"
            | "IFCFOOTING"
            | "IFCPILE"
            | "IFCMEMBER"
            | "IFCMEMBERSTANDARDCASE"
            | "IFCPLATE"
            | "IFCPLATESTANDARDCASE"
            | "IFCROOF"
            | "IFCSTAIR"
            | "IFCSTAIRFLIGHT"
            | "IFCRAMP"
            | "IFCRAMPFLIGHT"
            | "IFCDOOR"
            | "IFCWINDOW"
            | "IFCCURTAINWALL"
            | "IFCCOVERING"
            | "IFCRAILING"
            | "IFCBUILDINGELEMENTPART"
            | "IFCREINFORCINGBAR"
            | "IFCREINFORCINGMESH"
            | "IFCTANK"
            | "IFCPUMP"
            | "IFCVALVE"
            | "IFCPIPEFITTING"
            | "IFCDUCTFITTING"
            | "IFCCABLECARRIERFITTING"
            | "IFCCHIMNEY"
            | "IFCTRACKELEMENT"
            | "IFCMECHANICALFASTENER"
            | "IFCPIPESEGMENT"
            | "IFCDUCTSEGMENT"
            | "IFCCABLECARRIERSEGMENT"
            | "IFCDISTRIBUTIONELEMENT"
            | "IFCEQUIPMENTELEMENT"
            | "IFCFURNISHINGELEMENT"
            | "IFCCIVILELEMENT"
            | "IFCGEOGRAPHICELEMENT"
            | "IFCEARTHWORKSELEMENT"
            | "IFCPAVEMENT"
            | "IFCKERB"
            | "IFCRAIL"
            | "IFCTRACK"
            | "IFCBEARING"
            | "IFCSIGN"
            | "IFCSIGNAL"
            | "IFCDEEPFOUNDATION"
            | "IFCBUILTELEMENT"
            | "IFCFLOWSEGMENT"
            | "IFCFLOWTERMINAL"
            | "IFCFLOWFITTING"
            | "IFCFLOWCONTROLLER"
            | "IFCFLOWMOVINGDEVICE"
            | "IFCFLOWSTORAGEDEVICE"
            | "IFCENERGYCONVERSIONDEVICE"
    )
}

fn infer_discipline_from_class(cls: &str, name: &str) -> String {
    let ucls = cls.to_ascii_uppercase();
    let uname = name.to_ascii_uppercase();
    if ucls.contains("FOOTING")
        || ucls.contains("PILE")
        || uname.contains("PILE")
        || uname.contains("FOUNDATION")
    {
        "Civil".to_string()
    } else if ucls.contains("COLUMN")
        || ucls.contains("BEAM")
        || ucls.contains("MEMBER")
        || ucls.contains("PLATE")
        || ucls.contains("SLAB")
        || ucls.contains("WALL")
    {
        "Structure".to_string()
    } else if ucls.contains("PIPE")
        || uname.contains("PIPE")
        || uname.contains("SPRAY")
        || uname.contains("MANIFOLD")
    {
        "Piping".to_string()
    } else if ucls.contains("CABLE") || uname.contains("ELEC") || uname.contains("SUBSTAT") {
        "Electrical".to_string()
    } else if ucls.contains("DUCT") {
        "HVAC".to_string()
    } else {
        "Equipment".to_string()
    }
}

fn discipline_color(discipline: Option<&str>) -> [f64; 4] {
    match discipline.unwrap_or("").to_ascii_lowercase().as_str() {
        "civil" => [0.58, 0.56, 0.52, 1.0],
        "structure" | "structural" => [0.36, 0.55, 0.78, 1.0],
        "piping" => [0.24, 0.68, 0.52, 1.0],
        "equipment" => [0.82, 0.56, 0.24, 1.0],
        "electrical" | "e&i" => [0.76, 0.38, 0.58, 1.0],
        _ => [0.62, 0.72, 0.84, 1.0],
    }
}

fn box_from_min_max(min: [f64; 3], max: [f64; 3]) -> BimBoundingBox {
    BimBoundingBox {
        min,
        max,
        o: min,
        u: [max[0] - min[0], 0.0, 0.0],
        v: [0.0, max[1] - min[1], 0.0],
        w: [0.0, 0.0, max[2] - min[2]],
    }
}

/// Deterministically triangulate a bounding box into a 24-vertex, 12-triangle mesh with unit normals.
pub fn mesh_from_box(b: &BimBoundingBox, color: [f64; 4]) -> BimMesh {
    let [x0, y0, z0] = b.min;
    let [x1, y1, z1] = b.max;
    let faces: [([[f64; 3]; 4], [f64; 3]); 6] = [
        (
            [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]],
            [0.0, 0.0, 1.0],
        ),
        (
            [[x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0]],
            [0.0, 0.0, -1.0],
        ),
        (
            [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]],
            [0.0, -1.0, 0.0],
        ),
        (
            [[x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1]],
            [0.0, 1.0, 0.0],
        ),
        (
            [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]],
            [1.0, 0.0, 0.0],
        ),
        (
            [[x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1]],
            [-1.0, 0.0, 0.0],
        ),
    ];
    let mut positions = Vec::with_capacity(24 * 3);
    let mut normals = Vec::with_capacity(24 * 3);
    let mut indices = Vec::with_capacity(36);
    for (fi, (quad, n)) in faces.iter().enumerate() {
        let base = (fi as u32) * 4;
        for v in quad {
            positions.extend_from_slice(v);
            normals.extend_from_slice(n);
        }
        indices.extend_from_slice(&[base, base + 1, base + 2, base, base + 2, base + 3]);
    }
    BimMesh {
        positions,
        normals,
        indices,
        color,
    }
}

fn box_from_positions(positions: &[f64]) -> Option<BimBoundingBox> {
    if positions.len() < 3 {
        return None;
    }
    let mut min = [f64::INFINITY; 3];
    let mut max = [f64::NEG_INFINITY; 3];
    for chunk in positions.as_chunks::<3>().0 {
        for i in 0..3 {
            if chunk[i].is_finite() {
                if chunk[i] < min[i] {
                    min[i] = chunk[i];
                }
                if chunk[i] > max[i] {
                    max[i] = chunk[i];
                }
            }
        }
    }
    if min[0].is_finite() && max[0].is_finite() {
        Some(box_from_min_max(min, max))
    } else {
        None
    }
}

fn compute_flat_normals(positions: &[f64], indices: &[u32]) -> Vec<f64> {
    let vcount = positions.len() / 3;
    let mut normals = vec![0.0_f64; vcount * 3];
    for tri in indices.as_chunks::<3>().0 {
        let (a, b, c) = (tri[0] as usize, tri[1] as usize, tri[2] as usize);
        if a >= vcount || b >= vcount || c >= vcount {
            continue;
        }
        let p0 = [positions[a * 3], positions[a * 3 + 1], positions[a * 3 + 2]];
        let p1 = [positions[b * 3], positions[b * 3 + 1], positions[b * 3 + 2]];
        let p2 = [positions[c * 3], positions[c * 3 + 1], positions[c * 3 + 2]];
        let e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
        let e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
        let nx = e1[1] * e2[2] - e1[2] * e2[1];
        let ny = e1[2] * e2[0] - e1[0] * e2[2];
        let nz = e1[0] * e2[1] - e1[1] * e2[0];
        for idx in [a, b, c] {
            normals[idx * 3] += nx;
            normals[idx * 3 + 1] += ny;
            normals[idx * 3 + 2] += nz;
        }
    }
    for i in 0..vcount {
        let nx = normals[i * 3];
        let ny = normals[i * 3 + 1];
        let nz = normals[i * 3 + 2];
        let len = (nx * nx + ny * ny + nz * nz).sqrt();
        if len > 1e-12 {
            normals[i * 3] = nx / len;
            normals[i * 3 + 1] = ny / len;
            normals[i * 3 + 2] = nz / len;
        } else {
            normals[i * 3 + 2] = 1.0;
        }
    }
    normals
}

// ---------------------------------------------------------------------------
// STEP Part 21 tokenization helpers
// ---------------------------------------------------------------------------

#[derive(Debug, Clone)]
struct StepEntity {
    id: u64,
    ty: String,
    raw_args: String,
    args: Vec<String>,
}

fn split_step_args(s: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut depth = 0i32;
    let mut in_str = false;
    let mut start = 0usize;
    let bytes = s.as_bytes();
    let mut i = 0usize;
    while i < bytes.len() {
        let b = bytes[i];
        if in_str {
            if b == b'\'' {
                if i + 1 < bytes.len() && bytes[i + 1] == b'\'' {
                    i += 2;
                    continue;
                }
                in_str = false;
            }
            i += 1;
            continue;
        }
        match b {
            b'\'' => in_str = true,
            b'(' => depth += 1,
            b')' => {
                if depth == 0 {
                    out.push(s[start..i].trim().to_string());
                    return out;
                }
                depth -= 1;
            }
            b',' if depth == 0 => {
                out.push(s[start..i].trim().to_string());
                start = i + 1;
            }
            _ => {}
        }
        i += 1;
    }
    if start <= s.len() {
        let tail = s[start..].trim();
        if !tail.is_empty() || !out.is_empty() {
            out.push(tail.to_string());
        }
    }
    out
}

fn parse_step_string(tok: &str) -> Option<String> {
    let t = tok.trim();
    if t.len() >= 2 && t.starts_with('\'') && t.ends_with('\'') {
        Some(crate::ifc43::decode_step_string(&step_unescape(
            &t[1..t.len() - 1],
        )))
    } else {
        None
    }
}

fn parse_step_ref(tok: &str) -> Option<u64> {
    let t = tok.trim();
    t.strip_prefix('#')?.parse::<u64>().ok()
}

fn parse_step_refs(tok: &str) -> Vec<u64> {
    let mut out = Vec::new();
    let bytes = tok.as_bytes();
    let mut i = 0usize;
    while i < bytes.len() {
        if bytes[i] == b'#' {
            let start = i + 1;
            let mut end = start;
            while end < bytes.len() && bytes[end].is_ascii_digit() {
                end += 1;
            }
            if end > start
                && let Ok(id) = tok[start..end].parse::<u64>()
            {
                out.push(id);
            }
            i = end;
        } else {
            i += 1;
        }
    }
    out
}

fn parse_step_num(tok: &str) -> Option<f64> {
    tok.trim().parse::<f64>().ok().filter(|v| v.is_finite())
}

fn parse_step_vec3(tok: &str) -> [f64; 3] {
    let inner = tok.trim().trim_start_matches('(').trim_end_matches(')');
    let mut nums = [0.0_f64; 3];
    for (idx, part) in inner.split(',').take(3).enumerate() {
        if let Some(n) = parse_step_num(part) {
            nums[idx] = n;
        }
    }
    nums
}

fn parse_step_typed_value(tok: &str) -> Value {
    let t = tok.trim();
    if t.is_empty() || t == "$" || t == "*" {
        return Value::Null;
    }
    if let Some(s) = parse_step_string(t) {
        return Value::String(s);
    }
    if let Some(open) = t.find('(')
        && t.ends_with(')')
    {
        let inner = t[open + 1..t.len() - 1].trim();
        if let Some(s) = parse_step_string(inner) {
            return Value::String(s);
        }
        if inner == ".T." {
            return Value::Bool(true);
        }
        if inner == ".F." {
            return Value::Bool(false);
        }
        if let Some(n) = parse_step_num(inner) {
            return json!(n);
        }
        return Value::String(inner.to_string());
    }
    if t == ".T." {
        return Value::Bool(true);
    }
    if t == ".F." {
        return Value::Bool(false);
    }
    if let Some(n) = parse_step_num(t) {
        return json!(n);
    }
    Value::String(t.to_string())
}

fn parse_step_entities(text: &str) -> (String, BTreeMap<u64, StepEntity>, Vec<u64>, Vec<String>) {
    let mut header_lines = Vec::new();
    let mut entities = BTreeMap::new();
    let mut duplicate_ids = Vec::new();

    use crate::ifc43::{extract_schema, split_step_statements, strip_step_comments};

    let clean = strip_step_comments(text);
    let schema = extract_schema(&clean);
    let mut section = "";
    for statement in split_step_statements(&clean) {
        match statement.as_str() {
            "HEADER" => section = "header",
            "DATA" => section = "data",
            "ENDSEC" => section = "",
            _ if section == "header" => header_lines.push(statement),
            _ if section == "data" => {
                let Some((id, body)) = statement.strip_prefix('#').and_then(|s| s.split_once('='))
                else {
                    continue;
                };
                let (Ok(id), Some((kind, arguments))) =
                    (id.trim().parse::<u64>(), body.trim().split_once('('))
                else {
                    continue;
                };
                let Some(arguments) = arguments.strip_suffix(')') else {
                    continue;
                };
                let entity = StepEntity {
                    id,
                    ty: kind.trim().to_ascii_uppercase(),
                    raw_args: arguments.to_owned(),
                    args: split_step_args(arguments),
                };
                if entities.insert(id, entity).is_some() {
                    duplicate_ids.push(id);
                }
            }
            _ => {}
        }
    }

    (schema, entities, duplicate_ids, header_lines)
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Frame3 {
    pub p: [f64; 3],
    pub x: [f64; 3],
    pub y: [f64; 3],
    pub z: [f64; 3],
}

impl Default for Frame3 {
    fn default() -> Self {
        Self {
            p: [0.0, 0.0, 0.0],
            x: [1.0, 0.0, 0.0],
            y: [0.0, 1.0, 0.0],
            z: [0.0, 0.0, 1.0],
        }
    }
}

fn vec_dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn vec_unit(v: [f64; 3]) -> [f64; 3] {
    let l = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt();
    if l > 1e-12 {
        [v[0] / l, v[1] / l, v[2] / l]
    } else {
        [0.0, 0.0, 1.0]
    }
}

fn vec_cross(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn frame_apply(f: Frame3, v: [f64; 3]) -> [f64; 3] {
    [
        f.x[0] * v[0] + f.y[0] * v[1] + f.z[0] * v[2],
        f.x[1] * v[0] + f.y[1] * v[1] + f.z[1] * v[2],
        f.x[2] * v[0] + f.y[2] * v[1] + f.z[2] * v[2],
    ]
}

fn frame_point(f: Frame3, v: [f64; 3]) -> [f64; 3] {
    let r = frame_apply(f, v);
    [f.p[0] + r[0], f.p[1] + r[1], f.p[2] + r[2]]
}

fn frame_compose(parent: Frame3, child: Frame3) -> Frame3 {
    Frame3 {
        p: frame_point(parent, child.p),
        x: frame_apply(parent, child.x),
        y: frame_apply(parent, child.y),
        z: frame_apply(parent, child.z),
    }
}

fn relative_frame(parent: Frame3, world: Frame3) -> Frame3 {
    let inverse = |v| {
        [
            vec_dot(v, parent.x),
            vec_dot(v, parent.y),
            vec_dot(v, parent.z),
        ]
    };
    Frame3 {
        p: inverse(std::array::from_fn(|i| world.p[i] - parent.p[i])),
        x: inverse(world.x),
        y: inverse(world.y),
        z: inverse(world.z),
    }
}

fn rigid(frame: Frame3) -> bool {
    frame
        .p
        .iter()
        .chain(&frame.x)
        .chain(&frame.y)
        .chain(&frame.z)
        .all(|v| v.is_finite())
        && [frame.x, frame.y, frame.z]
            .iter()
            .all(|&v| (vec_dot(v, v) - 1.0).abs() < 1e-7)
        && vec_dot(vec_cross(frame.x, frame.y), frame.z) > 1.0 - 1e-7
}

fn resolve_axis3(entities: &BTreeMap<u64, StepEntity>, id: u64) -> Option<Frame3> {
    let e = entities.get(&id)?;
    if e.ty != "IFCAXIS2PLACEMENT3D" {
        return None;
    }
    let p = e
        .args
        .first()
        .and_then(|t| parse_step_ref(t))
        .and_then(|pid| entities.get(&pid))
        .filter(|pe| pe.ty == "IFCCARTESIANPOINT")
        .and_then(|pe| pe.args.first())
        .map(|a| parse_step_vec3(a))
        .unwrap_or([0.0, 0.0, 0.0]);
    let z_raw = e
        .args
        .get(1)
        .and_then(|t| parse_step_ref(t))
        .and_then(|did| entities.get(&did))
        .filter(|de| de.ty == "IFCDIRECTION")
        .and_then(|de| de.args.first())
        .map(|a| parse_step_vec3(a))
        .unwrap_or([0.0, 0.0, 1.0]);
    let z = vec_unit(z_raw);
    let x_raw = e
        .args
        .get(2)
        .and_then(|t| parse_step_ref(t))
        .and_then(|did| entities.get(&did))
        .filter(|de| de.ty == "IFCDIRECTION")
        .and_then(|de| de.args.first())
        .map(|a| parse_step_vec3(a))
        .unwrap_or([1.0, 0.0, 0.0]);
    let d = vec_dot(x_raw, z);
    let x = vec_unit([
        x_raw[0] - d * z[0],
        x_raw[1] - d * z[1],
        x_raw[2] - d * z[2],
    ]);
    let y = vec_cross(z, x);
    Some(Frame3 { p, x, y, z })
}

fn resolve_placement(entities: &BTreeMap<u64, StepEntity>, id: u64, depth: u8) -> Option<Frame3> {
    if depth > 32 {
        return None;
    }
    let e = entities.get(&id)?;
    if e.ty != "IFCLOCALPLACEMENT" {
        return None;
    }
    let own = e
        .args
        .get(1)
        .and_then(|t| parse_step_ref(t))
        .and_then(|aid| resolve_axis3(entities, aid))?;
    if let Some(parent_id) = e.args.first().and_then(|t| parse_step_ref(t))
        && let Some(parent) = resolve_placement(entities, parent_id, depth + 1)
    {
        return Some(frame_compose(parent, own));
    }
    Some(own)
}

fn extract_geometry(
    entities: &BTreeMap<u64, StepEntity>,
    shape_id: u64,
    world: Frame3,
    color: [f64; 4],
) -> (Option<BimBoundingBox>, Option<BimMesh>) {
    let Some(pds) = entities.get(&shape_id) else {
        return (None, None);
    };
    if pds.ty != "IFCPRODUCTDEFINITIONSHAPE" {
        return (None, None);
    }
    let rep_ids = pds
        .args
        .get(2)
        .map(|a| parse_step_refs(a))
        .unwrap_or_default();
    for rid in rep_ids {
        let Some(rep) = entities.get(&rid) else {
            continue;
        };
        if rep.ty != "IFCSHAPEREPRESENTATION" {
            continue;
        }
        let item_ids = rep
            .args
            .get(3)
            .map(|a| parse_step_refs(a))
            .unwrap_or_default();
        for iid in item_ids {
            let Some(it) = entities.get(&iid) else {
                continue;
            };
            if it.ty == "IFCBOUNDINGBOX" {
                let c = it
                    .args
                    .first()
                    .and_then(|t| parse_step_ref(t))
                    .and_then(|pid| entities.get(&pid))
                    .and_then(|pe| pe.args.first())
                    .map(|a| parse_step_vec3(a))
                    .unwrap_or([0.0, 0.0, 0.0]);
                let dx = it
                    .args
                    .get(1)
                    .and_then(|a| parse_step_num(a))
                    .unwrap_or(1.0);
                let dy = it
                    .args
                    .get(2)
                    .and_then(|a| parse_step_num(a))
                    .unwrap_or(1.0);
                let dz = it
                    .args
                    .get(3)
                    .and_then(|a| parse_step_num(a))
                    .unwrap_or(1.0);
                let p0 = frame_point(world, c);
                let p1 = frame_point(world, [c[0] + dx, c[1] + dy, c[2] + dz]);
                let b = box_from_min_max(
                    [p0[0].min(p1[0]), p0[1].min(p1[1]), p0[2].min(p1[2])],
                    [p0[0].max(p1[0]), p0[1].max(p1[1]), p0[2].max(p1[2])],
                );
                let m = mesh_from_box(&b, color);
                return (Some(b), Some(m));
            }
            if it.ty == "IFCEXTRUDEDAREASOLID" {
                let Some(prof_id) = it.args.first().and_then(|t| parse_step_ref(t)) else {
                    continue;
                };
                let Some(prof) = entities.get(&prof_id) else {
                    continue;
                };
                let pos = it
                    .args
                    .get(1)
                    .and_then(|t| parse_step_ref(t))
                    .and_then(|aid| resolve_axis3(entities, aid))
                    .unwrap_or_default();
                let dir = it
                    .args
                    .get(2)
                    .and_then(|t| parse_step_ref(t))
                    .and_then(|did| entities.get(&did))
                    .and_then(|de| de.args.first())
                    .map(|a| parse_step_vec3(a))
                    .unwrap_or([0.0, 0.0, 1.0]);
                let depth = it
                    .args
                    .get(3)
                    .and_then(|a| parse_step_num(a))
                    .unwrap_or(1.0);
                let (px, py) = if prof.ty.contains("CIRCLE") {
                    let r = prof
                        .args
                        .get(3)
                        .and_then(|a| parse_step_num(a))
                        .unwrap_or(0.5);
                    (r * 2.0, r * 2.0)
                } else if prof.ty.contains("RECTANGLE") {
                    let x = prof
                        .args
                        .get(3)
                        .and_then(|a| parse_step_num(a))
                        .unwrap_or(1.0);
                    let y = prof
                        .args
                        .get(4)
                        .and_then(|a| parse_step_num(a))
                        .unwrap_or(1.0);
                    (x, y)
                } else {
                    continue;
                };
                let f = frame_compose(world, pos);
                let corners = [
                    frame_point(f, [-px / 2.0, -py / 2.0, 0.0]),
                    frame_point(f, [px / 2.0, py / 2.0, 0.0]),
                    frame_point(
                        f,
                        [
                            -px / 2.0 + dir[0] * depth,
                            -py / 2.0 + dir[1] * depth,
                            dir[2] * depth,
                        ],
                    ),
                    frame_point(
                        f,
                        [
                            px / 2.0 + dir[0] * depth,
                            py / 2.0 + dir[1] * depth,
                            dir[2] * depth,
                        ],
                    ),
                ];
                let mut min = [f64::INFINITY; 3];
                let mut max = [f64::NEG_INFINITY; 3];
                for c in corners {
                    for k in 0..3 {
                        min[k] = min[k].min(c[k]);
                        max[k] = max[k].max(c[k]);
                    }
                }
                let b = box_from_min_max(min, max);
                let m = mesh_from_box(&b, color);
                return (Some(b), Some(m));
            }
            if it.ty == "IFCTRIANGULATEDFACESET" {
                let Some(coord_id) = it.args.first().and_then(|t| parse_step_ref(t)) else {
                    continue;
                };
                let Some(coord_ent) = entities.get(&coord_id) else {
                    continue;
                };
                let raw_pts = coord_ent.args.first().map(String::as_str).unwrap_or("");
                let mut positions = Vec::new();
                for tup in raw_pts.split("),(") {
                    let v = parse_step_vec3(tup);
                    let wv = frame_point(world, v);
                    positions.extend_from_slice(&wv);
                }
                let raw_idx = it.args.get(3).map(String::as_str).unwrap_or("");
                let mut indices = Vec::new();
                for tup in raw_idx.split("),(") {
                    let inner = tup.trim().trim_start_matches('(').trim_end_matches(')');
                    for part in inner.split(',') {
                        if let Ok(one_based) = part.trim().parse::<u32>()
                            && one_based >= 1
                        {
                            indices.push(one_based - 1);
                        }
                    }
                }
                if !positions.is_empty() && indices.len() >= 3 {
                    let normals = compute_flat_normals(&positions, &indices);
                    let b = box_from_positions(&positions);
                    let m = BimMesh {
                        positions,
                        normals,
                        indices,
                        color,
                    };
                    return (b, Some(m));
                }
            }
        }
    }
    (None, None)
}

const SI_PREFIXES: [(&str, f64); 17] = [
    ("EXA", 1e18),
    ("PETA", 1e15),
    ("TERA", 1e12),
    ("GIGA", 1e9),
    ("MEGA", 1e6),
    ("KILO", 1e3),
    ("HECTO", 1e2),
    ("DECA", 1e1),
    ("$", 1.0),
    ("DECI", 1e-1),
    ("CENTI", 1e-2),
    ("MILLI", 1e-3),
    ("MICRO", 1e-6),
    ("NANO", 1e-9),
    ("PICO", 1e-12),
    ("FEMTO", 1e-15),
    ("ATTO", 1e-18),
];

fn si_prefix_scale(prefix: &str) -> f64 {
    SI_PREFIXES
        .iter()
        .find(|(name, _)| prefix.trim().trim_matches('.').eq_ignore_ascii_case(name))
        .map_or(1.0, |(_, scale)| *scale)
}

fn si_export_prefix(scale: f64, power: i32) -> Option<String> {
    SI_PREFIXES
        .iter()
        .find(|(_, base)| (scale / base.powi(power) - 1.0).abs() < 1e-9)
        .map(|(prefix, _)| {
            if *prefix == "$" {
                "$".to_owned()
            } else {
                format!(".{prefix}.")
            }
        })
}

fn parse_units(entities: &BTreeMap<u64, StepEntity>) -> BimUnits {
    let mut units = BimUnits::default();
    let assigned = entities
        .values()
        .find(|e| e.ty == "IFCPROJECT")
        .and_then(|e| e.args.get(8))
        .and_then(|arg| parse_step_ref(arg))
        .and_then(|id| entities.get(&id))
        .and_then(|e| e.args.first())
        .map(|arg| parse_step_refs(arg).into_iter().collect::<BTreeSet<_>>());
    for e in entities
        .values()
        .filter(|e| assigned.as_ref().is_none_or(|ids| ids.contains(&e.id)))
    {
        if e.ty == "IFCCONVERSIONBASEDUNIT" || e.ty == "IFCCONVERSIONBASEDUNITWITHOFFSET" {
            let kind = e.args.get(1).map(String::as_str).unwrap_or_default();
            let ratio = e
                .args
                .get(3)
                .and_then(|a| parse_step_ref(a))
                .and_then(|id| entities.get(&id));
            if let Some(ratio) = ratio {
                let value = ratio
                    .args
                    .first()
                    .and_then(|a| parse_step_typed_value(a).as_f64());
                let base = ratio
                    .args
                    .get(1)
                    .and_then(|a| parse_step_ref(a))
                    .and_then(|id| entities.get(&id))
                    .filter(|unit| unit.ty == "IFCSIUNIT")
                    .and_then(|unit| unit.args.get(2))
                    .map(|prefix| si_prefix_scale(prefix));
                if let (Some(value), Some(base)) = (value, base) {
                    match kind {
                        ".LENGTHUNIT." => {
                            units.length = value * base;
                            units.length_name = e.args.get(2).and_then(|a| parse_step_string(a));
                        }
                        ".AREAUNIT." => units.area = value * base.powi(2),
                        ".VOLUMEUNIT." => units.volume = value * base.powi(3),
                        ".MASSUNIT." => units.weight = value * base,
                        _ => {}
                    }
                }
            }
            continue;
        }
        if e.ty != "IFCSIUNIT" {
            continue;
        }
        let kind = e
            .args
            .get(1)
            .map(|s| s.trim().trim_matches('.').to_ascii_uppercase())
            .unwrap_or_default();
        let prefix = e.args.get(2).map(String::as_str).unwrap_or("$");
        let name = e
            .args
            .get(3)
            .map(|s| s.trim().trim_matches('.').to_ascii_uppercase())
            .unwrap_or_default();
        let scale = si_prefix_scale(prefix);
        match kind.as_str() {
            "LENGTHUNIT" => {
                units.length = scale;
                units.length_name = Some(if prefix != "$" && !prefix.is_empty() {
                    format!("{}{}", prefix.trim_matches('.'), name)
                } else {
                    name
                });
            }
            "AREAUNIT" => units.area = scale * scale,
            "VOLUMEUNIT" => units.volume = scale * scale * scale,
            "MASSUNIT" => units.weight = scale,
            _ => {}
        }
    }
    units
}

/// Parse an IFC STEP (`IFC2X3`, `IFC4`, `IFC4X3_ADD2`) model + optional 4D schedule.
pub fn parse_ifc_model(bytes: &[u8], filename: Option<&str>) -> IfcModelParseResult {
    let sha = sha256_hex(bytes);
    if bytes.is_empty() {
        return fail_parse("ifc-step", "malformed", "Empty IFC file.", sha);
    }
    if bytes.len() > MAX_IFC_MODEL_BYTES {
        return fail_parse(
            "ifc-step",
            "size",
            format!(
                "IFC file exceeds maximum supported size ({} MB).",
                MAX_IFC_MODEL_BYTES / (1024 * 1024)
            ),
            sha,
        );
    }
    if bytes.len() >= 4 && &bytes[0..4] == b"PK\x03\x04" {
        return fail_parse(
            "ifc-step",
            "unsupported",
            "Binary .ifczip archives are not directly supported; extract the .ifc STEP file first.",
            sha,
        );
    }
    let text = String::from_utf8_lossy(bytes);
    let trimmed = text.trim_start_matches('\u{feff}').trim_start();
    if trimmed.starts_with('<') && (trimmed.contains("ifcXML") || trimmed.contains("<uos")) {
        return fail_parse(
            "ifc-step",
            "unsupported",
            "Legacy ifcXML is not supported; use IFC STEP (.ifc) or IFCX (.ifcx).",
            sha,
        );
    }
    if !trimmed.starts_with("ISO-10303-21;") || !trimmed.trim_end().ends_with("END-ISO-10303-21;") {
        return fail_parse(
            "ifc-step",
            "malformed",
            "The IFC STEP header or end marker is missing.",
            sha,
        );
    }

    let (schema, entities, dup_ids, header_lines) = parse_step_entities(&text);
    if schema.is_empty() {
        return fail_parse(
            "ifc-step",
            "malformed",
            "Missing FILE_SCHEMA in IFC STEP header.",
            sha,
        );
    }
    if !is_supported_step_schema(&schema) {
        return IfcModelParseResult {
            schema: schema.clone(),
            ..fail_parse(
                "ifc-step",
                "schema",
                format!("Unsupported IFC schema '{schema}' (supported: IFC2X3, IFC4, IFC4X3)."),
                sha,
            )
        };
    }

    if !dup_ids.is_empty() {
        return fail_parse("ifc-step", "malformed", "Duplicate STEP entity IDs.", sha);
    }

    let mut warnings = Vec::new();
    let units = parse_units(&entities);

    // Relationships: spatial aggregation, containment, properties, systems
    let mut agg_children: HashMap<u64, Vec<u64>> = HashMap::new();
    let mut contained_in: HashMap<u64, u64> = HashMap::new();
    let mut storey_elements: HashMap<u64, Vec<u64>> = HashMap::new();
    let mut el_psets: HashMap<u64, Vec<u64>> = HashMap::new();
    let mut el_system: HashMap<u64, String> = HashMap::new();

    for e in entities.values() {
        match e.ty.as_str() {
            "IFCRELAGGREGATES" => {
                if let Some(parent) = e.args.get(4).and_then(|a| parse_step_ref(a)) {
                    let kids = e
                        .args
                        .get(5)
                        .map(|a| parse_step_refs(a))
                        .unwrap_or_default();
                    agg_children.entry(parent).or_default().extend(kids);
                }
            }
            "IFCRELCONTAINEDINSPATIALSTRUCTURE" => {
                if let Some(structure) = e.args.get(5).and_then(|a| parse_step_ref(a)) {
                    let items = e
                        .args
                        .get(4)
                        .map(|a| parse_step_refs(a))
                        .unwrap_or_default();
                    for item in items {
                        contained_in.insert(item, structure);
                        storey_elements.entry(structure).or_default().push(item);
                    }
                }
            }
            "IFCRELDEFINESBYPROPERTIES" => {
                if let Some(prop_def) = e.args.get(5).and_then(|a| parse_step_ref(a)) {
                    let items = e
                        .args
                        .get(4)
                        .map(|a| parse_step_refs(a))
                        .unwrap_or_default();
                    for item in items {
                        el_psets.entry(item).or_default().push(prop_def);
                    }
                }
            }
            "IFCRELASSIGNSTOGROUP" => {
                if let Some(grp_id) = e.args.get(6).and_then(|a| parse_step_ref(a))
                    && let Some(grp) = entities.get(&grp_id)
                    && (grp.ty == "IFCSYSTEM" || grp.ty == "IFCGROUP")
                {
                    let sys_name = grp
                        .args
                        .get(2)
                        .and_then(|a| parse_step_string(a))
                        .unwrap_or_else(|| format!("System #{grp_id}"));
                    let items = e
                        .args
                        .get(4)
                        .map(|a| parse_step_refs(a))
                        .unwrap_or_default();
                    for item in items {
                        el_system.insert(item, sys_name.clone());
                    }
                }
            }
            _ => {}
        }
    }

    // Parse property sets & quantity sets
    let mut qto_types = HashMap::new();
    let mut pset_map: HashMap<u64, (bool, String, BTreeMap<String, Value>)> = HashMap::new();
    for e in entities.values() {
        if e.ty == "IFCPROPERTYSET" {
            let name = e
                .args
                .get(2)
                .and_then(|a| parse_step_string(a))
                .unwrap_or_else(|| format!("Pset_{}", e.id));
            let mut props = BTreeMap::new();
            for pid in e
                .args
                .get(4)
                .map(|a| parse_step_refs(a))
                .unwrap_or_default()
            {
                if let Some(pe) = entities.get(&pid)
                    && pe.ty == "IFCPROPERTYSINGLEVALUE"
                    && let Some(k) = pe.args.first().and_then(|a| parse_step_string(a))
                {
                    let v = pe
                        .args
                        .get(2)
                        .map(|a| parse_step_typed_value(a))
                        .unwrap_or(Value::Null);
                    props.insert(k, v);
                }
            }
            pset_map.insert(e.id, (false, name, props));
        } else if e.ty == "IFCELEMENTQUANTITY" {
            let name = e
                .args
                .get(2)
                .and_then(|a| parse_step_string(a))
                .unwrap_or_else(|| format!("Qto_{}", e.id));
            let mut qvals = BTreeMap::new();
            let mut types = BTreeMap::new();
            for qid in e
                .args
                .get(5)
                .map(|a| parse_step_refs(a))
                .unwrap_or_default()
            {
                if let Some(qe) = entities.get(&qid)
                    && let Some(k) = qe.args.first().and_then(|a| parse_step_string(a))
                {
                    let v = qe
                        .args
                        .get(3)
                        .map(|a| parse_step_typed_value(a))
                        .unwrap_or(Value::Null);
                    types.insert(k.clone(), qe.ty.clone());
                    qvals.insert(k, v);
                }
            }
            qto_types.insert(e.id, types);
            pset_map.insert(e.id, (true, name, qvals));
        }
    }

    // Parse building elements
    let mut elements = Vec::new();
    let mut express_to_el_id: HashMap<u64, String> = HashMap::new();
    let mut unknown_entities = Vec::new();

    for e in entities.values() {
        if !is_building_element_class(&e.ty) {
            if !matches!(
                e.ty.as_str(),
                "IFCPROJECT"
                    | "IFCSITE"
                    | "IFCBUILDING"
                    | "IFCBUILDINGSTOREY"
                    | "IFCRELAGGREGATES"
                    | "IFCRELCONTAINEDINSPATIALSTRUCTURE"
                    | "IFCRELDEFINESBYPROPERTIES"
                    | "IFCRELASSIGNSTOGROUP"
                    | "IFCSYSTEM"
                    | "IFCGROUP"
                    | "IFCPROPERTYSET"
                    | "IFCPROPERTYSINGLEVALUE"
                    | "IFCELEMENTQUANTITY"
                    | "IFCQUANTITYLENGTH"
                    | "IFCQUANTITYAREA"
                    | "IFCQUANTITYVOLUME"
                    | "IFCQUANTITYWEIGHT"
                    | "IFCUNITASSIGNMENT"
                    | "IFCSIUNIT"
                    | "IFCOWNERHISTORY"
                    | "IFCPERSON"
                    | "IFCORGANIZATION"
                    | "IFCPERSONANDORGANIZATION"
                    | "IFCAPPLICATION"
                    | "IFCGEOMETRICREPRESENTATIONCONTEXT"
                    | "IFCGEOMETRICREPRESENTATIONSUBCONTEXT"
                    | "IFCLOCALPLACEMENT"
                    | "IFCAXIS2PLACEMENT3D"
                    | "IFCAXIS2PLACEMENT2D"
                    | "IFCCARTESIANPOINT"
                    | "IFCDIRECTION"
                    | "IFCPRODUCTDEFINITIONSHAPE"
                    | "IFCSHAPEREPRESENTATION"
                    | "IFCEXTRUDEDAREASOLID"
                    | "IFCRECTANGLEPROFILEDEF"
                    | "IFCCIRCLEPROFILEDEF"
                    | "IFCBOUNDINGBOX"
                    | "IFCTRIANGULATEDFACESET"
                    | "IFCCARTESIANPOINTLIST3D"
                    | "IFCTASK"
                    | "IFCTASKTIME"
                    | "IFCWORKPLAN"
                    | "IFCWORKSCHEDULE"
                    | "IFCWORKCALENDAR"
                    | "IFCWORKTIME"
                    | "IFCRECURRENCEPATTERN"
                    | "IFCTIMEPERIOD"
                    | "IFCRELNESTS"
                    | "IFCRELSEQUENCE"
                    | "IFCLAGTIME"
                    | "IFCRELASSIGNSTOCONTROL"
                    | "IFCRELDECLARES"
            ) && unknown_entities.len() < MAX_PRESERVED_UNKNOWN_ENTITIES
            {
                unknown_entities.push(json!({
                    "expressId": e.id,
                    "type": e.ty,
                    "rawArgs": e.raw_args,
                }));
            }
            continue;
        }
        if elements.len() >= MAX_ELEMENTS {
            warnings.push(format!(
                "Element cap reached ({MAX_ELEMENTS}); remaining elements skipped."
            ));
            break;
        }

        let guid = e
            .args
            .first()
            .and_then(|a| parse_step_string(a))
            .unwrap_or_else(|| deterministic_guid(&format!("el-{}", e.id)));
        let name = e
            .args
            .get(2)
            .and_then(|a| parse_step_string(a))
            .unwrap_or_else(|| format!("Element #{}", e.id));
        let family = e.args.get(4).and_then(|a| parse_step_string(a));
        let tag = e.args.get(7).and_then(|a| parse_step_string(a));
        let mut cls = pretty_ifc_class(&e.ty);

        let storey = contained_in
            .get(&e.id)
            .and_then(|sid| entities.get(sid))
            .and_then(|se| se.args.get(2))
            .and_then(|a| parse_step_string(a))
            .unwrap_or_else(|| "Unassigned".to_string());

        let mut props: BTreeMap<String, BTreeMap<String, Value>> = BTreeMap::new();
        let mut qsets: BTreeMap<String, BTreeMap<String, Value>> = BTreeMap::new();
        let mut quantity_types = BTreeMap::new();
        let mut discipline = None;
        let mut area_module = None;
        let mut deck = None;
        let mut facility = None;
        let mut activity_id = None;
        let mut custom_el_id = tag.clone();
        let mut commissioning_system = el_system.get(&e.id).cloned();
        let mut unknown_attrs = BTreeMap::new();
        if let Some(description) = e.args.get(3).and_then(|a| parse_step_string(a)) {
            unknown_attrs.insert("bsi::ifc::prop::Description".to_owned(), json!(description));
        }
        if e.args.len() > 8 {
            unknown_attrs.insert("ifcStepAdditionalValues".to_owned(), json!(&e.args[8..]));
        }

        if let Some(pids) = el_psets.get(&e.id) {
            for pid in pids {
                if let Some((is_qto, pname, map)) = pset_map.get(pid) {
                    if *is_qto {
                        qsets.insert(pname.clone(), map.clone());
                        if let Some(types) = qto_types.get(pid) {
                            quantity_types.insert(pname.clone(), types.clone());
                        }
                    } else {
                        if pname != "Pset_SolvariumElement" {
                            props.insert(pname.clone(), map.clone());
                            continue;
                        }
                        if let Some(source) = map.get("SourceClass").and_then(Value::as_str) {
                            cls = source.to_owned();
                        }
                        if let Some(v) = map.get("ElementId").and_then(Value::as_str)
                            && !v.is_empty()
                        {
                            custom_el_id = Some(v.to_string());
                        }
                        if let Some(v) = map.get("Discipline").and_then(Value::as_str)
                            && !v.is_empty()
                        {
                            discipline = Some(v.to_string());
                        }
                        if let Some(v) = map.get("AreaModule").and_then(Value::as_str)
                            && !v.is_empty()
                        {
                            area_module = Some(v.to_string());
                        }
                        if let Some(v) = map.get("Deck").and_then(Value::as_str)
                            && !v.is_empty()
                        {
                            deck = Some(v.to_string());
                        }
                        if let Some(v) = map.get("Facility").and_then(Value::as_str)
                            && !v.is_empty()
                        {
                            facility = Some(v.to_string());
                        }
                        if let Some(v) = map.get("CommissioningSystem").and_then(Value::as_str)
                            && !v.is_empty()
                        {
                            commissioning_system = Some(v.to_string());
                        }
                        if let Some(v) = map.get("ActivityId").and_then(Value::as_str)
                            && !v.is_empty()
                        {
                            activity_id = Some(v.to_string());
                        }
                        if let Some(v) = map.get("UnknownAttrsJson").and_then(Value::as_str)
                            && let Ok(Value::Object(obj)) = serde_json::from_str::<Value>(v)
                        {
                            for (k, val) in obj {
                                unknown_attrs.insert(k, val);
                            }
                        }
                    }
                }
            }
        }

        if let Some(original) = props.remove("Pset_SolvariumOriginalProperties")
            && let Some(raw) = original.get("Values").and_then(Value::as_str)
            && let Ok(restored) =
                serde_json::from_str::<BTreeMap<String, BTreeMap<String, Value>>>(raw)
        {
            props.extend(restored);
        }
        if let Some(original) = props.remove("Pset_SolvariumOriginalQuantities")
            && let Some(raw) = original.get("Values").and_then(Value::as_str)
            && let Ok(restored) =
                serde_json::from_str::<BTreeMap<String, BTreeMap<String, Value>>>(raw)
        {
            qsets.extend(restored);
        }
        if discipline.is_none() {
            discipline = Some(infer_discipline_from_class(&cls, &name));
        }

        let world_placement = e
            .args
            .get(5)
            .and_then(|a| parse_step_ref(a))
            .and_then(|pid| resolve_placement(&entities, pid, 0));
        let world = world_placement.unwrap_or_default();
        let color = discipline_color(discipline.as_deref());
        let (bbox, mesh) = e
            .args
            .get(6)
            .and_then(|a| parse_step_ref(a))
            .map(|sid| extract_geometry(&entities, sid, world, color))
            .unwrap_or((None, None));

        let el_id = custom_el_id.unwrap_or_else(|| format!("IFC-{}", e.id));
        express_to_el_id.insert(e.id, el_id.clone());

        elements.push(BimElement {
            id: el_id,
            express_id: Some(e.id),
            path: None,
            guid,
            cls,
            name,
            storey,
            world_placement,
            quantity_types,
            discipline,
            area_module,
            deck,
            facility,
            commissioning_system,
            family,
            activity_id,
            r#box: bbox,
            mesh,
            props,
            qsets,
            unknown_attrs,
        });
    }

    // Build spatial tree recursively from IFCPROJECT
    fn build_spatial(
        id: u64,
        entities: &BTreeMap<u64, StepEntity>,
        agg: &HashMap<u64, Vec<u64>>,
        storey_els: &HashMap<u64, Vec<u64>>,
        el_map: &HashMap<u64, String>,
        visited: &mut BTreeSet<u64>,
        depth: usize,
    ) -> Option<BimSpatialNode> {
        if depth >= 64 || !visited.insert(id) {
            return None;
        }
        let e = entities.get(&id)?;
        if !is_spatial_class(&e.ty) {
            return None;
        }
        let guid = e
            .args
            .first()
            .and_then(|a| parse_step_string(a))
            .unwrap_or_else(|| deterministic_guid(&format!("sp-{id}")));
        let name = e
            .args
            .get(2)
            .and_then(|a| parse_step_string(a))
            .unwrap_or_else(|| pretty_ifc_class(&e.ty));
        let elevation = if e.ty == "IFCBUILDINGSTOREY" {
            e.args.get(9).and_then(|a| parse_step_num(a))
        } else {
            None
        };
        let children = agg
            .get(&id)
            .into_iter()
            .flatten()
            .filter_map(|cid| {
                build_spatial(*cid, entities, agg, storey_els, el_map, visited, depth + 1)
            })
            .collect();
        let element_ids = storey_els
            .get(&id)
            .into_iter()
            .flatten()
            .filter_map(|eid| el_map.get(eid).cloned())
            .collect();
        Some(BimSpatialNode {
            id: format!("SP-{id}"),
            express_id: Some(id),
            path: None,
            guid,
            cls: pretty_ifc_class(&e.ty),
            name,
            elevation,
            world_placement: e
                .args
                .get(5)
                .and_then(|a| parse_step_ref(a))
                .and_then(|id| resolve_placement(entities, id, 0)),
            children,
            element_ids,
        })
    }

    let proj_id = entities
        .values()
        .find(|e| e.ty == "IFCPROJECT")
        .map(|e| e.id);
    let mut visited = BTreeSet::new();
    let spatial = proj_id
        .and_then(|pid| {
            build_spatial(
                pid,
                &entities,
                &agg_children,
                &storey_elements,
                &express_to_el_id,
                &mut visited,
                0,
            )
        })
        .unwrap_or_else(|| BimSpatialNode {
            id: "SP-ROOT".to_string(),
            express_id: None,
            path: None,
            guid: deterministic_guid("sp-root"),
            cls: "IfcProject".to_string(),
            name: filename.unwrap_or("IFC Model").to_string(),
            elevation: None,
            world_placement: None,
            children: Vec::new(),
            element_ids: elements.iter().map(|e| e.id.clone()).collect(),
        });

    // Delegate 4D schedule entities to existing ifc43.rs (zero duplicate schedule parser!)
    let has_tasks = entities.values().any(|e| e.ty == "IFCTASK");
    let schedule = if has_tasks {
        let sched = parse_ifc43_schedule(&text);
        if sched.ok {
            Some(sched)
        } else {
            warnings.extend(sched.warnings);
            None
        }
    } else {
        None
    };

    let mut unknown_fields = BTreeMap::new();
    unknown_fields.insert("headerLines".to_string(), json!(header_lines));
    if !unknown_entities.is_empty() {
        unknown_fields.insert("preservedEntities".to_string(), json!(unknown_entities));
    }

    let model = BimModelSnapshot {
        format: "ifc-step".to_string(),
        schema: schema.clone(),
        ifcx_version: None,
        source_file: filename.unwrap_or("model.ifc").to_string(),
        source_sha256: sha.clone(),
        units,
        spatial,
        elements,
        unknown_fields,
    };

    IfcModelParseResult {
        ok: true,
        format: "ifc-step".to_string(),
        schema,
        ifcx_version: None,
        error_code: None,
        model: Some(model),
        schedule,
        source_sha256: sha,
        warnings,
        errors: Vec::new(),
    }
}

/// Write a `BimModelSnapshot` (+ optional 4D schedule) to schema-valid `IFC4X3_ADD2` STEP text.
type StepAlloc<'a> = dyn FnMut(String) -> u64 + 'a;

fn real_tuple(v: [f64; 3]) -> String {
    format!(
        "({},{},{})",
        step_real(v[0]),
        step_real(v[1]),
        step_real(v[2])
    )
}

#[derive(Clone, Copy)]
struct StepContainer {
    entity: u64,
    placement: Option<u64>,
    world: Frame3,
}

fn emit_placement(alloc: &mut StepAlloc<'_>, parent: StepContainer, world: Frame3) -> u64 {
    let relative = relative_frame(parent.world, world);
    let point = alloc(format!("IFCCARTESIANPOINT({})", real_tuple(relative.p)));
    let axis = alloc(format!("IFCDIRECTION({})", real_tuple(relative.z)));
    let ref_direction = alloc(format!("IFCDIRECTION({})", real_tuple(relative.x)));
    let axes = alloc(format!(
        "IFCAXIS2PLACEMENT3D(#{point},#{axis},#{ref_direction})"
    ));
    let parent = parent
        .placement
        .map_or_else(|| "$".to_owned(), |id| format!("#{id}"));
    alloc(format!("IFCLOCALPLACEMENT({parent},#{axes})"))
}

fn emit_spatial(
    alloc: &mut StepAlloc<'_>,
    node: &BimSpatialNode,
    parent: StepContainer,
    by_element: &mut BTreeMap<String, StepContainer>,
    visited: &mut BTreeSet<String>,
    depth: usize,
) -> Option<u64> {
    if depth >= 64 || !visited.insert(node.id.clone()) {
        return None;
    }
    let class = step_class_upper(&node.cls);
    let (class, tail) = match class.as_str() {
        "IFCSITE" => ("IFCSITE", ",$,$,$,$,$"),
        "IFCBUILDING" => ("IFCBUILDING", ",$,$,$"),
        "IFCBUILDINGSTOREY" => ("IFCBUILDINGSTOREY", ""),
        "IFCSPACE" => ("IFCSPACE", ",$,$"),
        "IFCFACILITY" => ("IFCFACILITY", ""),
        "IFCBRIDGE" | "IFCMARINEFACILITY" | "IFCROAD" | "IFCRAILWAY" => (class.as_str(), ",$"),
        "IFCFACILITYPARTCOMMON"
        | "IFCBRIDGEPART"
        | "IFCMARINEPART"
        | "IFCROADPART"
        | "IFCRAILWAYPART" => (class.as_str(), ",.NOTDEFINED.,$"),
        _ => ("IFCSITE", ",$,$,$,$,$"),
    };
    let world = node
        .world_placement
        .filter(|p| rigid(*p))
        .unwrap_or(parent.world);
    let placement = emit_placement(alloc, parent, world);
    let elevation = node
        .elevation
        .filter(|n| n.is_finite())
        .map_or("$".to_owned(), step_real);
    let tail = if class == "IFCBUILDINGSTOREY" {
        format!(",{elevation}")
    } else {
        tail.to_owned()
    };
    let guid = if valid_global_id(&node.guid) {
        node.guid.clone()
    } else {
        deterministic_guid(&format!("spatial:{}", node.id))
    };
    let id = alloc(format!(
        "{class}('{}',$,'{}',$,$,#{placement},$,$,.ELEMENT.{tail})",
        step_escape(&guid),
        step_escape(&node.name)
    ));
    let container = StepContainer {
        entity: id,
        placement: Some(placement),
        world,
    };
    for element in &node.element_ids {
        by_element.entry(element.clone()).or_insert(container);
    }
    let children: Vec<_> = node
        .children
        .iter()
        .filter_map(|child| emit_spatial(alloc, child, container, by_element, visited, depth + 1))
        .collect();
    emit_aggregate(alloc, container.entity, &children, &node.id);
    Some(id)
}

fn step_refs(ids: &[u64]) -> String {
    ids.iter()
        .map(|id| format!("#{id}"))
        .collect::<Vec<_>>()
        .join(",")
}

fn emit_aggregate(alloc: &mut StepAlloc<'_>, parent: u64, children: &[u64], key: &str) {
    if !children.is_empty() {
        alloc(format!(
            "IFCRELAGGREGATES('{}',$,$,$,#{parent},({}))",
            deterministic_guid(&format!("aggregate:{key}")),
            step_refs(children)
        ));
    }
}

fn scalar_property(value: &Value) -> String {
    match value {
        Value::String(s) => format!("IFCTEXT('{}')", step_escape(s)),
        Value::Bool(b) => format!("IFCBOOLEAN({})", if *b { ".T." } else { ".F." }),
        Value::Number(n) => n
            .as_f64()
            .map(|v| format!("IFCREAL({})", step_real(v)))
            .unwrap_or_else(|| "$".to_owned()),
        Value::Null => "$".to_owned(),
        other => format!("IFCTEXT('{}')", step_escape(&other.to_string())),
    }
}

fn emit_set(
    alloc: &mut StepAlloc<'_>,
    product: u64,
    element: &str,
    name: &str,
    members: &[u64],
    quantity: bool,
) {
    if members.is_empty() {
        return;
    }
    let kind = if quantity {
        "IFCELEMENTQUANTITY"
    } else {
        "IFCPROPERTYSET"
    };
    let method = if quantity { ",$" } else { "" };
    let seed = format!("{kind}:{element}:{name}");
    let id = alloc(format!(
        "{kind}('{}',$,'{}',${method},({}))",
        deterministic_guid(&seed),
        step_escape(name),
        step_refs(members)
    ));
    alloc(format!(
        "IFCRELDEFINESBYPROPERTIES('{}',$,$,$,(#{product}),#{id})",
        deterministic_guid(&format!("rel:{seed}"))
    ));
}

pub fn write_ifc_model(input: &IfcModelWriteInput) -> IfcModelWriteResult {
    let model = &input.model;
    let mut lines = Vec::new();
    let mut next_id: u64 = 1;
    let mut alloc = |body: String| -> u64 {
        let id = next_id;
        next_id += 1;
        lines.push(format!("#{id}={body};"));
        id
    };

    let ts = input.timestamp.as_deref().unwrap_or("2026-12-30T00:00:00");
    let author = input.author.as_deref().unwrap_or("Solvarium");
    let proj_name = if model.spatial.name.is_empty() {
        "Solvarium Model"
    } else {
        model.spatial.name.as_str()
    };

    let prefixes = [
        si_export_prefix(model.units.length, 1),
        si_export_prefix(model.units.area, 2),
        si_export_prefix(model.units.volume, 3),
        si_export_prefix(model.units.weight, 1),
    ];
    let [Some(length), Some(area), Some(volume), Some(weight)] = prefixes else {
        return IfcModelWriteResult {
            ok: false,
            format: "ifc-step".to_owned(),
            schema: "IFC4X3_ADD2".to_owned(),
            ifcx_version: None,
            text: String::new(),
            sha256: String::new(),
            element_count: 0,
            task_count: 0,
            warnings: Vec::new(),
            error: Some(
                "This model uses non-SI unit factors. Use the original model or an SLV archive."
                    .to_owned(),
            ),
        };
    };
    let u_len = alloc(format!("IFCSIUNIT(*,.LENGTHUNIT.,{length},.METRE.)"));
    let u_area = alloc(format!("IFCSIUNIT(*,.AREAUNIT.,{area},.SQUARE_METRE.)"));
    let u_vol = alloc(format!("IFCSIUNIT(*,.VOLUMEUNIT.,{volume},.CUBIC_METRE.)"));
    let u_mass = alloc(format!("IFCSIUNIT(*,.MASSUNIT.,{weight},.GRAM.)"));
    let u_assign = alloc(format!(
        "IFCUNITASSIGNMENT((#{u_len},#{u_area},#{u_vol},#{u_mass}))"
    ));

    let origin = alloc("IFCCARTESIANPOINT((0.,0.,0.))".to_string());
    let dir_z = alloc("IFCDIRECTION((0.,0.,1.))".to_string());
    let dir_x = alloc("IFCDIRECTION((1.,0.,0.))".to_string());
    let world_axis = alloc(format!("IFCAXIS2PLACEMENT3D(#{origin},#{dir_z},#{dir_x})"));
    let geom_ctx = alloc(format!(
        "IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#{world_axis},$)"
    ));

    let proj_guid = if valid_global_id(&model.spatial.guid) {
        model.spatial.guid.clone()
    } else {
        deterministic_guid(&format!("proj-{proj_name}"))
    };
    let proj_id = alloc(format!(
        "IFCPROJECT('{}',$,'{}',$,$,$,$,(#{geom_ctx}),#{u_assign})",
        step_escape(&proj_guid),
        step_escape(proj_name)
    ));
    let root = StepContainer {
        entity: proj_id,
        placement: None,
        world: Frame3::default(),
    };
    let mut by_element = BTreeMap::new();
    let mut visited = BTreeSet::new();
    let mut site_refs: Vec<_> = model
        .spatial
        .children
        .iter()
        .filter_map(|node| emit_spatial(&mut alloc, node, root, &mut by_element, &mut visited, 0))
        .collect();
    let mut unassigned: BTreeMap<String, Vec<String>> = BTreeMap::new();
    for element in &model.elements {
        if !by_element.contains_key(&element.id) {
            let storey = if element.storey.is_empty() {
                "Unassigned"
            } else {
                &element.storey
            };
            unassigned
                .entry(storey.to_owned())
                .or_default()
                .push(element.id.clone());
        }
    }
    if !unassigned.is_empty() {
        let fallback = BimSpatialNode {
            id: "solvarium:unassigned:site".to_owned(),
            cls: "IfcSite".to_owned(),
            name: "Unassigned spatial structure".to_owned(),
            children: vec![BimSpatialNode {
                id: "solvarium:unassigned:building".to_owned(),
                cls: "IfcBuilding".to_owned(),
                name: proj_name.to_owned(),
                children: unassigned
                    .into_iter()
                    .map(|(name, elements)| BimSpatialNode {
                        id: format!("solvarium:unassigned:storey:{name}"),
                        name,
                        cls: "IfcBuildingStorey".to_owned(),
                        element_ids: elements,
                        ..Default::default()
                    })
                    .collect(),
                ..Default::default()
            }],
            ..Default::default()
        };
        if let Some(id) = emit_spatial(
            &mut alloc,
            &fallback,
            root,
            &mut by_element,
            &mut visited,
            0,
        ) {
            site_refs.push(id);
        }
    }
    emit_aggregate(&mut alloc, proj_id, &site_refs, "project");
    let mut storey_members: BTreeMap<u64, Vec<u64>> = BTreeMap::new();
    let mut system_members: BTreeMap<String, Vec<u64>> = BTreeMap::new();

    for el in &model.elements {
        let parent = by_element.get(&el.id).copied().unwrap_or(root);
        let element_frame = el
            .world_placement
            .filter(|p| rigid(*p))
            .unwrap_or(parent.world);
        let placement = emit_placement(&mut alloc, parent, element_frame);
        let mesh = el.mesh.clone().or_else(|| {
            el.r#box
                .as_ref()
                .map(|b| mesh_from_box(b, default_mesh_color()))
        });
        let representation = mesh
            .filter(|mesh| {
                mesh.positions.len() >= 9
                    && mesh.positions.len() % 3 == 0
                    && mesh.positions.iter().all(|v| v.is_finite())
                    && mesh.indices.len() >= 3
                    && mesh.indices.len() % 3 == 0
                    && mesh
                        .indices
                        .iter()
                        .all(|&index| (index as usize) < mesh.positions.len() / 3)
            })
            .map(|mesh| {
                let points = mesh
                    .positions
                    .as_chunks::<3>()
                    .0
                    .iter()
                    .map(|p| {
                        real_tuple(
                            relative_frame(
                                element_frame,
                                Frame3 {
                                    p: *p,
                                    ..Default::default()
                                },
                            )
                            .p,
                        )
                    })
                    .collect::<Vec<_>>()
                    .join(",");
                let faces = mesh
                    .indices
                    .as_chunks::<3>()
                    .0
                    .iter()
                    .map(|p| format!("({},{},{})", p[0] + 1, p[1] + 1, p[2] + 1))
                    .collect::<Vec<_>>()
                    .join(",");
                let vertices = alloc(format!("IFCCARTESIANPOINTLIST3D(({points}),$)"));
                let body = alloc(format!(
                    "IFCTRIANGULATEDFACESET(#{vertices},$,.F.,({faces}),$)"
                ));
                let shape = alloc(format!(
                    "IFCSHAPEREPRESENTATION(#{geom_ctx},'Body','Tessellation',(#{body}))"
                ));
                let product = alloc(format!("IFCPRODUCTDEFINITIONSHAPE($,$,(#{shape}))"));
                format!("#{product}")
            })
            .unwrap_or_else(|| "$".to_owned());

        let guid = if valid_global_id(&el.guid) {
            el.guid.clone()
        } else {
            deterministic_guid(&el.id)
        };
        let fam = el
            .family
            .as_deref()
            .map(|f| format!("'{}'", step_escape(f)))
            .unwrap_or_else(|| "$".to_string());
        let source_class = step_class_upper(&el.cls);
        let (cls_up, extra) = step_product_class(&source_class);
        let description = el
            .unknown_attrs
            .get("bsi::ifc::prop::Description")
            .and_then(Value::as_str)
            .map_or("$".to_owned(), |description| {
                format!("'{}'", step_escape(description))
            });
        let extra = if matches!(cls_up, "IFCDOOR" | "IFCWINDOW" | "IFCMECHANICALFASTENER") {
            let dimension = |index, attr: &str| {
                el.unknown_attrs
                    .get(attr)
                    .and_then(Value::as_f64)
                    .or_else(|| {
                        el.unknown_attrs
                            .get("ifcStepAdditionalValues")
                            .and_then(|v| v.get(index))
                            .and_then(Value::as_str)
                            .and_then(parse_step_num)
                    })
                    .filter(|n| n.is_finite() && *n > 0.0)
                    .map_or("$".to_owned(), step_real)
            };
            let (a, b, tail) = if cls_up == "IFCMECHANICALFASTENER" {
                (
                    "bsi::ifc::prop::NominalDiameter",
                    "bsi::ifc::prop::NominalLength",
                    ",$",
                )
            } else {
                (
                    "bsi::ifc::prop::OverallHeight",
                    "bsi::ifc::prop::OverallWidth",
                    ",$,$,$",
                )
            };
            format!(",{},{}{tail}", dimension(0, a), dimension(1, b))
        } else {
            extra.to_owned()
        };

        let eid = alloc(format!(
            "{cls_up}('{}',$,'{}',{description},{fam},#{placement},{representation},'{}'{extra})",
            step_escape(&guid),
            step_escape(&el.name),
            step_escape(&el.id)
        ));
        if parent.placement.is_some() {
            storey_members.entry(parent.entity).or_default().push(eid);
        }

        if let Some(sys) = &el.commissioning_system
            && !sys.is_empty()
        {
            system_members.entry(sys.clone()).or_default().push(eid);
        }

        // Emit Pset_SolvariumElement for lossless round-trip metadata
        let mut p_ids = Vec::new();
        let mut emit_str_prop = |k: &str, v: &str| {
            let pid = alloc(format!(
                "IFCPROPERTYSINGLEVALUE('{}',$,IFCTEXT('{}'),$)",
                step_escape(k),
                step_escape(v)
            ));
            p_ids.push(pid);
        };
        emit_str_prop("ElementId", &el.id);
        if cls_up != source_class {
            emit_str_prop("SourceClass", &el.cls);
        }
        if let Some(d) = &el.discipline {
            emit_str_prop("Discipline", d);
        }
        if let Some(a) = &el.area_module {
            emit_str_prop("AreaModule", a);
        }
        if let Some(d) = &el.deck {
            emit_str_prop("Deck", d);
        }
        if let Some(f) = &el.facility {
            emit_str_prop("Facility", f);
        }
        if let Some(s) = &el.commissioning_system {
            emit_str_prop("CommissioningSystem", s);
        }
        if let Some(aid) = &el.activity_id {
            emit_str_prop("ActivityId", aid);
        }
        if !el.unknown_attrs.is_empty()
            && let Ok(raw) = serde_json::to_string(&el.unknown_attrs)
        {
            emit_str_prop("UnknownAttrsJson", &raw);
        }
        let pset_refs = p_ids
            .iter()
            .map(|id| format!("#{id}"))
            .collect::<Vec<_>>()
            .join(",");
        let pset_id = alloc(format!(
            "IFCPROPERTYSET('{}',$,'Pset_SolvariumElement',$,({pset_refs}))",
            deterministic_guid(&format!("pset-solv-{}", el.id))
        ));
        alloc(format!(
            "IFCRELDEFINESBYPROPERTIES('{}',$,$,$,(#{eid}),#{pset_id})",
            deterministic_guid(&format!("rel-pset-solv-{}", el.id))
        ));

        let mut keep_original_props = false;
        for (name, values) in &el.props {
            if matches!(
                name.as_str(),
                "Pset_SolvariumElement"
                    | "Pset_SolvariumOriginalProperties"
                    | "Pset_SolvariumOriginalQuantities"
            ) {
                keep_original_props = true;
                continue;
            }
            let members: Vec<_> = values
                .iter()
                .map(|(key, value)| {
                    keep_original_props |= value.is_object() || value.is_array();
                    alloc(format!(
                        "IFCPROPERTYSINGLEVALUE('{}',$,{},$)",
                        step_escape(key),
                        scalar_property(value)
                    ))
                })
                .collect();
            emit_set(&mut alloc, eid, &el.id, name, &members, false);
        }
        if keep_original_props {
            let raw = scalar_property(&json!(serde_json::to_string(&el.props).unwrap_or_default()));
            let member = alloc(format!("IFCPROPERTYSINGLEVALUE('Values',$,{raw},$)"));
            emit_set(
                &mut alloc,
                eid,
                &el.id,
                "Pset_SolvariumOriginalProperties",
                &[member],
                false,
            );
        }
        let mut keep_original_quantities = false;
        for (name, values) in &el.qsets {
            let members: Vec<_> = values
                .iter()
                .filter_map(|(key, value)| {
                    let Some(number) = value.as_f64() else {
                        keep_original_quantities = true;
                        return None;
                    };
                    let kind = el
                        .quantity_types
                        .get(name)
                        .and_then(|types| types.get(key))
                        .map(String::as_str);
                    let kind = match kind {
                        Some(
                            kind @ ("IFCQUANTITYLENGTH" | "IFCQUANTITYAREA" | "IFCQUANTITYVOLUME"
                            | "IFCQUANTITYWEIGHT" | "IFCQUANTITYTIME"),
                        ) => kind,
                        Some("IFCQUANTITYCOUNT") if number >= 0.0 && number.fract() == 0.0 => {
                            return Some(alloc(format!(
                                "IFCQUANTITYCOUNT('{}',$,$,{number:.0},$)",
                                step_escape(key)
                            )));
                        }
                        _ => "IFCQUANTITYNUMBER",
                    };
                    Some(alloc(format!(
                        "{kind}('{}',$,$,{},$)",
                        step_escape(key),
                        step_real(number)
                    )))
                })
                .collect();
            emit_set(&mut alloc, eid, &el.id, name, &members, true);
        }
        if keep_original_quantities {
            let raw = scalar_property(&json!(serde_json::to_string(&el.qsets).unwrap_or_default()));
            let member = alloc(format!("IFCPROPERTYSINGLEVALUE('Values',$,{raw},$)"));
            emit_set(
                &mut alloc,
                eid,
                &el.id,
                "Pset_SolvariumOriginalQuantities",
                &[member],
                false,
            );
        }
    }

    for (container, members) in &storey_members {
        alloc(format!(
            "IFCRELCONTAINEDINSPATIALSTRUCTURE('{}',$,$,$,({}),#{container})",
            deterministic_guid(&format!("contain:{container}")),
            step_refs(members)
        ));
    }

    for (sys_name, members) in &system_members {
        if members.is_empty() {
            continue;
        }
        let sys_id = alloc(format!(
            "IFCSYSTEM('{}',$,'{}',$,$)",
            deterministic_guid(&format!("sys-{sys_name}")),
            step_escape(sys_name)
        ));
        let mrefs = members
            .iter()
            .map(|id| format!("#{id}"))
            .collect::<Vec<_>>()
            .join(",");
        alloc(format!(
            "IFCRELASSIGNSTOGROUP('{}',$,$,$,({mrefs}),$,#{sys_id})",
            deterministic_guid(&format!("rel-sys-{sys_name}"))
        ));
    }

    let mut warnings = Vec::new();
    let mut task_count = 0usize;
    if let Some(sched) = &input.schedule {
        let sched_res = write_ifc43_schedule(sched);
        if sched_res.ok {
            task_count = sched_res.task_count;
            warnings.extend(sched_res.warnings);
            // Offset schedule entity IDs so they merge cleanly without colliding with model IDs
            let offset = next_id + 100;
            let schedule_project = sched_res
                .ifc
                .lines()
                .find(|line| line.contains("=IFCPROJECT("))
                .and_then(|line| line.split_once('='))
                .and_then(|(id, _)| parse_step_ref(id));
            for raw_line in sched_res.ifc.lines() {
                let t = raw_line.trim();
                if t.starts_with('#')
                    && !t.contains("=IFCPROJECT(")
                    && !t.contains("=IFCUNITASSIGNMENT(")
                    && !t.contains("=IFCSIUNIT(")
                {
                    let remapped =
                        offset_step_refs(t, offset, schedule_project.map(|id| (id, proj_id)));
                    lines.push(remapped);
                }
            }
        }
    }

    let mut out = String::with_capacity(lines.len() * 80 + 512);
    out.push_str("ISO-10303-21;\n");
    out.push_str("HEADER;\n");
    out.push_str("FILE_DESCRIPTION(('ViewDefinition [CoordinationView_V2.0]'),'2;1');\n");
    out.push_str(&format!(
        "FILE_NAME('{}.ifc','{}',('{}'),('Solvarium'),'Solvarium IFC4X3 IO','Solvarium','');\n",
        step_escape(proj_name),
        step_escape(ts),
        step_escape(author)
    ));
    out.push_str("FILE_SCHEMA(('IFC4X3_ADD2'));\n");
    out.push_str("ENDSEC;\n");
    out.push_str("DATA;\n");
    for l in &lines {
        out.push_str(l);
        out.push('\n');
    }
    out.push_str("ENDSEC;\n");
    out.push_str("END-ISO-10303-21;\n");

    let sha = sha256_hex(out.as_bytes());
    IfcModelWriteResult {
        ok: true,
        format: "ifc-step".to_string(),
        schema: "IFC4X3_ADD2".to_string(),
        ifcx_version: None,
        text: out,
        sha256: sha,
        element_count: model.elements.len(),
        task_count,
        warnings,
        error: None,
    }
}

fn offset_step_refs(line: &str, offset: u64, project: Option<(u64, u64)>) -> String {
    let mut out = String::with_capacity(line.len() + 16);
    let bytes = line.as_bytes();
    let mut i = 0usize;
    let mut in_str = false;
    while i < bytes.len() {
        let b = bytes[i];
        if in_str {
            out.push(b as char);
            if b == b'\'' {
                if i + 1 < bytes.len() && bytes[i + 1] == b'\'' {
                    out.push('\'');
                    i += 2;
                    continue;
                }
                in_str = false;
            }
            i += 1;
            continue;
        }
        if b == b'\'' {
            in_str = true;
            out.push('\'');
            i += 1;
            continue;
        }
        if b == b'#' {
            let start = i + 1;
            let mut end = start;
            while end < bytes.len() && bytes[end].is_ascii_digit() {
                end += 1;
            }
            if end > start
                && let Ok(id) = line[start..end].parse::<u64>()
            {
                out.push('#');
                let remapped = project
                    .filter(|(old, _)| *old == id)
                    .map_or(id + offset, |(_, new)| new);
                out.push_str(&remapped.to_string());
                i = end;
                continue;
            }
        }
        out.push(b as char);
        i += 1;
    }
    out
}

/// Independent structural and schema validator for IFC STEP files.
pub fn validate_ifc_step(bytes: &[u8]) -> IfcValidationReport {
    let sha = sha256_hex(bytes);
    let mut errors = Vec::new();
    let mut warnings = Vec::new();
    if bytes.is_empty() {
        errors.push("Empty IFC file.".to_string());
        return IfcValidationReport {
            ok: false,
            format: "ifc-step".to_string(),
            schema: String::new(),
            ifcx_version: None,
            sha256: sha,
            entity_count: 0,
            element_count: 0,
            task_count: 0,
            dangling_refs: 0,
            warnings,
            errors,
        };
    }
    if bytes.len() > MAX_IFC_MODEL_BYTES {
        errors.push("IFC file exceeds maximum supported size (100 MB).".to_string());
    }
    let text = String::from_utf8_lossy(bytes);
    let trimmed = text.trim();
    if !trimmed.starts_with("ISO-10303-21;") {
        errors.push("Missing ISO-10303-21; header.".to_string());
    }
    if !trimmed.ends_with("END-ISO-10303-21;") {
        errors.push("Missing END-ISO-10303-21; trailer.".to_string());
    }
    let (schema, entities, dup_ids, _) = parse_step_entities(&text);
    if schema.is_empty() {
        errors.push("Missing FILE_SCHEMA declaration.".to_string());
    } else if !is_supported_step_schema(&schema) {
        errors.push(format!("Unsupported IFC schema '{schema}'."));
    }
    if !dup_ids.is_empty() {
        errors.push(format!(
            "Duplicate STEP entity IDs found ({}).",
            dup_ids.len()
        ));
    }
    let has_project = entities.values().any(|e| e.ty == "IFCPROJECT");
    if !has_project {
        errors.push("Missing required IFCPROJECT entity.".to_string());
    }
    let mut dangling_refs = 0usize;
    let mut element_count = 0usize;
    let mut task_count = 0usize;
    for e in entities.values() {
        if is_building_element_class(&e.ty) {
            element_count += 1;
        }
        if e.ty == "IFCTASK" {
            task_count += 1;
        }
        for r in parse_step_refs(&e.raw_args) {
            if !entities.contains_key(&r) {
                dangling_refs += 1;
            }
        }
    }
    if dangling_refs > 0 {
        warnings.push(format!(
            "Found {dangling_refs} dangling STEP #reference(s)."
        ));
    }
    IfcValidationReport {
        ok: errors.is_empty(),
        format: "ifc-step".to_string(),
        schema,
        ifcx_version: None,
        sha256: sha,
        entity_count: entities.len(),
        element_count,
        task_count,
        dangling_refs,
        warnings,
        errors,
    }
}

// ---------------------------------------------------------------------------
// Version-pinned IFCX (`ifcx_alpha`, buildingSMART/IFC5-development)
// ---------------------------------------------------------------------------

fn json_f64_array(v: &Value) -> Vec<f64> {
    let mut out = Vec::new();
    if let Some(arr) = v.as_array() {
        for item in arr {
            if let Some(n) = item.as_f64() {
                out.push(n);
            } else if let Some(inner) = item.as_array() {
                for sub in inner {
                    if let Some(n) = sub.as_f64() {
                        out.push(n);
                    }
                }
            }
        }
    }
    out
}

fn json_u32_array(v: &Value) -> Vec<u32> {
    let mut out = Vec::new();
    if let Some(arr) = v.as_array() {
        for item in arr {
            if let Some(n) = item.as_u64()
                && let Ok(u) = u32::try_from(n)
            {
                out.push(u);
            }
        }
    }
    out
}

fn apply_xform_to_positions(positions: &mut [f64], mat: &[f64]) {
    if mat.len() != 16 {
        return;
    }
    for chunk in positions.as_chunks_mut::<3>().0 {
        let (x, y, z) = (chunk[0], chunk[1], chunk[2]);
        chunk[0] = mat[0] * x + mat[4] * y + mat[8] * z + mat[12];
        chunk[1] = mat[1] * x + mat[5] * y + mat[9] * z + mat[13];
        chunk[2] = mat[2] * x + mat[6] * y + mat[10] * z + mat[14];
    }
}

/// Parse a version-pinned IFCX (`ifcx_alpha`) JSON document into `BimModelSnapshot`.
fn ifcx_world_frame(
    path: &str,
    nodes: &BTreeMap<String, Map<String, Value>>,
    parents: &HashMap<String, String>,
) -> Option<Frame3> {
    let mut frame = Frame3::default();
    let mut found = false;
    let mut current = Some(path);
    for _ in 0..32 {
        let Some(id) = current else {
            return found.then_some(frame);
        };
        if let Some(transform) = nodes
            .get(id)
            .and_then(|n| n.get("attributes"))
            .and_then(|a| {
                a.get("usd::xformop")
                    .and_then(|x| x.get("transform"))
                    .or_else(|| a.get("usd::xformop::transform"))
            })
        {
            let m = json_f64_array(transform);
            if m.len() != 16 || m[3] != 0.0 || m[7] != 0.0 || m[11] != 0.0 || m[15] != 1.0 {
                return None;
            }
            let local = Frame3 {
                p: [m[12], m[13], m[14]],
                x: [m[0], m[1], m[2]],
                y: [m[4], m[5], m[6]],
                z: [m[8], m[9], m[10]],
            };
            if !rigid(local) {
                return None;
            }
            frame = frame_compose(local, frame);
            found = true;
        }
        current = parents.get(id).map(String::as_str);
    }
    None
}

fn compose_ifcx_nodes(records: &[Value]) -> BTreeMap<String, Map<String, Value>> {
    let mut nodes = BTreeMap::<String, Map<String, Value>>::new();
    for record in records.iter().filter_map(Value::as_object) {
        let Some(path) = record.get("path").and_then(Value::as_str) else {
            continue;
        };
        let node = nodes.entry(path.to_owned()).or_default();
        for (key, value) in record {
            if matches!(key.as_str(), "attributes" | "children" | "inherits")
                && let Some(layer) = value.as_object()
            {
                let target = node.entry(key.clone()).or_insert_with(|| json!({}));
                if let Some(target) = target.as_object_mut() {
                    for (name, value) in layer {
                        if value.is_null() && key != "attributes" {
                            target.remove(name);
                        } else {
                            target.insert(name.clone(), value.clone());
                        }
                    }
                } else {
                    *target = value.clone();
                }
            } else {
                node.insert(key.clone(), value.clone());
            }
        }
    }
    nodes
}

fn ifcx_mesh(
    path: &str,
    nodes: &BTreeMap<String, Map<String, Value>>,
    visited: &mut BTreeSet<String>,
    depth: usize,
) -> BimMesh {
    let mut mesh = BimMesh {
        positions: Vec::new(),
        indices: Vec::new(),
        normals: Vec::new(),
        color: default_mesh_color(),
    };
    let Some(node) = nodes
        .get(path)
        .filter(|_| depth < 32 && visited.insert(path.to_owned()))
    else {
        return mesh;
    };
    if let Some(raw) = node
        .get("attributes")
        .and_then(|a| a.get("usd::usdgeom::mesh"))
        .and_then(Value::as_object)
    {
        let positions = raw.get("points").map(json_f64_array).unwrap_or_default();
        let indices = raw
            .get("faceVertexIndices")
            .map(json_u32_array)
            .unwrap_or_default();
        if positions.len() % 3 == 0
            && indices.len() % 3 == 0
            && indices
                .iter()
                .all(|&index| (index as usize) < positions.len() / 3)
        {
            mesh.positions = positions;
            mesh.indices = indices;
            if let Some(color) = raw
                .get("color")
                .map(json_f64_array)
                .and_then(|v| v.try_into().ok())
            {
                mesh.color = color;
            }
        }
    }
    for child in node
        .get("children")
        .and_then(Value::as_object)
        .into_iter()
        .flat_map(|kids| {
            kids.values()
                .filter_map(Value::as_str)
                .map(|path| (path, false))
        })
        .chain(
            node.get("inherits")
                .and_then(Value::as_object)
                .into_iter()
                .flat_map(|bases| {
                    bases
                        .values()
                        .filter_map(Value::as_str)
                        .map(|path| (path, true))
                }),
        )
    {
        let (child, inherited) = child;
        if !inherited
            && nodes
                .get(child)
                .and_then(|child| child.get("attributes"))
                .and_then(|a| a.get("bsi::ifc::class"))
                .is_some()
        {
            continue;
        }
        let part = ifcx_mesh(child, nodes, visited, depth + 1);
        let offset = (mesh.positions.len() / 3) as u32;
        if mesh.positions.len() + part.positions.len() > 3_000_000 {
            break;
        }
        mesh.positions.extend(part.positions);
        mesh.indices
            .extend(part.indices.into_iter().map(|index| offset + index));
    }
    let attrs = node.get("attributes");
    if let Some(transform) = attrs.and_then(|a| {
        a.get("usd::xformop")
            .and_then(|x| x.get("transform"))
            .or_else(|| a.get("usd::xformop::transform"))
    }) {
        let matrix = json_f64_array(transform);
        if matrix.len() == 16 {
            apply_xform_to_positions(&mut mesh.positions, &matrix);
        }
    }
    mesh
}

pub fn parse_ifcx_model(bytes: &[u8], filename: Option<&str>) -> IfcModelParseResult {
    let sha = sha256_hex(bytes);
    if bytes.is_empty() {
        return fail_parse("ifcx", "malformed", "Empty IFCX file.", sha);
    }
    if bytes.len() > MAX_IFC_MODEL_BYTES {
        return fail_parse(
            "ifcx",
            "size",
            format!(
                "IFCX file exceeds maximum supported size ({} MB).",
                MAX_IFC_MODEL_BYTES / (1024 * 1024)
            ),
            sha,
        );
    }
    if bytes.len() >= 4 && &bytes[0..4] == b"PK\x03\x04" {
        return fail_parse(
            "ifcx",
            "unsupported",
            "Multi-file IFC5-Pack ZIP archives are not yet supported; supply a composed .ifcx JSON file.",
            sha,
        );
    }

    let root: Value = match serde_json::from_slice(bytes) {
        Ok(v) => v,
        Err(e) => {
            return fail_parse("ifcx", "malformed", format!("Invalid IFCX JSON: {e}"), sha);
        }
    };
    let Some(obj) = root.as_object() else {
        return fail_parse("ifcx", "malformed", "IFCX root must be a JSON object.", sha);
    };
    let Some(header) = obj.get("header").and_then(Value::as_object) else {
        return fail_parse(
            "ifcx",
            "malformed",
            "IFCX document missing required 'header' object.",
            sha,
        );
    };
    let version = header
        .get("ifcxVersion")
        .and_then(Value::as_str)
        .unwrap_or("");
    if version != IFCX_PINNED_VERSION {
        return fail_parse(
            "ifcx",
            "unsupported",
            format!(
                "Unsupported IFCX version '{version}' (pinned supported version: '{IFCX_PINNED_VERSION}')."
            ),
            sha,
        );
    }
    let Some(data_arr) = obj.get("data").and_then(Value::as_array) else {
        return fail_parse(
            "ifcx",
            "malformed",
            "IFCX document missing required 'data' array.",
            sha,
        );
    };

    let mut warnings = Vec::new();
    if data_arr.iter().any(|record| {
        record
            .get("path")
            .and_then(Value::as_str)
            .is_none_or(str::is_empty)
    }) {
        return fail_parse(
            "ifcx",
            "malformed",
            "IFCX data records require a non-empty path.",
            sha,
        );
    }
    let node_map = compose_ifcx_nodes(data_arr);
    let mut child_to_parent = HashMap::new();
    let mut inherited_paths = BTreeSet::new();
    for (path, node) in &node_map {
        if let Some(bases) = node.get("inherits").and_then(Value::as_object) {
            inherited_paths.extend(bases.values().filter_map(Value::as_str));
        }
        if let Some(children) = node.get("children").and_then(Value::as_object) {
            for child in children.values().filter_map(Value::as_str) {
                child_to_parent.insert(child.to_owned(), path.clone());
            }
        }
    }

    let mut units = BimUnits::default();
    let mut elements = Vec::new();
    let mut spatial_nodes: HashMap<String, BimSpatialNode> = HashMap::new();

    for (path, nobj) in &node_map {
        let attrs = nobj.get("attributes").and_then(Value::as_object);
        let cls_code = attrs
            .and_then(|a| a.get("bsi::ifc::class"))
            .and_then(|c| c.get("code").and_then(Value::as_str).or_else(|| c.as_str()))
            .unwrap_or("");

        // Units override if present on root/project node
        if let Some(uobj) = attrs
            .and_then(|a| {
                a.get("solvarium::units")
                    .or_else(|| a.get("bsi::ifc::units"))
            })
            .and_then(Value::as_object)
        {
            if let Some(v) = uobj.get("length").and_then(Value::as_f64) {
                units.length = v;
            }
            if let Some(v) = uobj.get("area").and_then(Value::as_f64) {
                units.area = v;
            }
            if let Some(v) = uobj.get("volume").and_then(Value::as_f64) {
                units.volume = v;
            }
            if let Some(v) = uobj.get("weight").and_then(Value::as_f64) {
                units.weight = v;
            }
            if let Some(s) = uobj.get("lengthName").and_then(Value::as_str) {
                units.length_name = Some(s.to_string());
            }
        }

        let name = attrs
            .and_then(|a| a.get("bsi::ifc::prop::Name"))
            .and_then(Value::as_str)
            .unwrap_or(path.as_str())
            .to_string();
        let guid = attrs
            .and_then(|a| a.get("bsi::ifc::prop::GlobalId"))
            .and_then(Value::as_str)
            .map(ToOwned::to_owned)
            .unwrap_or_else(|| deterministic_guid(path));

        let cls_up = step_class_upper(cls_code);
        if is_spatial_class(&cls_up) {
            let elevation = attrs
                .and_then(|a| a.get("bsi::ifc::prop::Elevation"))
                .and_then(Value::as_f64);
            spatial_nodes.insert(
                path.clone(),
                BimSpatialNode {
                    id: path.clone(),
                    express_id: None,
                    path: Some(path.clone()),
                    guid,
                    cls: pretty_ifc_class(&cls_up),
                    name,
                    elevation,
                    world_placement: ifcx_world_frame(path, &node_map, &child_to_parent),
                    children: Vec::new(),
                    element_ids: Vec::new(),
                },
            );
            continue;
        }

        if (inherited_paths.contains(path.as_str()) && !child_to_parent.contains_key(path))
            || cls_code.is_empty()
            || (!is_building_element_class(&cls_up)
                && attrs.and_then(|a| a.get("usd::usdgeom::mesh")).is_none())
        {
            continue;
        }
        if elements.len() >= MAX_ELEMENTS {
            warnings.push(format!(
                "Element cap reached ({MAX_ELEMENTS}); remaining IFCX nodes skipped."
            ));
            break;
        }

        // Determine parent storey name
        let storey = child_to_parent
            .get(path)
            .and_then(|pp| node_map.get(pp))
            .and_then(|pn| pn.get("attributes"))
            .and_then(|a| a.get("bsi::ifc::prop::Name"))
            .and_then(Value::as_str)
            .unwrap_or("Level 0")
            .to_string();

        let mut props: BTreeMap<String, BTreeMap<String, Value>> = BTreeMap::new();
        let mut qsets: BTreeMap<String, BTreeMap<String, Value>> = BTreeMap::new();
        let mut unknown_attrs: BTreeMap<String, Value> = BTreeMap::new();
        let quantity_types = BTreeMap::new();
        let mut discipline = None;
        let mut area_module = None;
        let mut deck = None;
        let mut facility = None;
        let mut commissioning_system = None;
        let mut family = None;
        let mut activity_id = None;
        let mut custom_id = None;
        let mut mesh = ifcx_mesh(path, &node_map, &mut BTreeSet::new(), 0);
        let mut ancestor = child_to_parent.get(path);
        for _ in 0..32 {
            let Some(parent) = ancestor else { break };
            if let Some(transform) = node_map
                .get(parent)
                .and_then(|n| n.get("attributes"))
                .and_then(|a| {
                    a.get("usd::xformop")
                        .and_then(|x| x.get("transform"))
                        .or_else(|| a.get("usd::xformop::transform"))
                })
            {
                let matrix = json_f64_array(transform);
                if matrix.len() == 16 {
                    apply_xform_to_positions(&mut mesh.positions, &matrix);
                }
            }
            ancestor = child_to_parent.get(parent);
        }
        mesh.normals = compute_flat_normals(&mesh.positions, &mesh.indices);
        let box_opt = box_from_positions(&mesh.positions);
        let mut mesh_opt = (!mesh.indices.is_empty()).then_some(mesh);

        if let Some(amap) = attrs {
            for (k, v) in amap {
                if k == "bsi::ifc::class"
                    || k == "bsi::ifc::prop::Name"
                    || k == "bsi::ifc::prop::GlobalId"
                    || k == "usd::xformop::transform"
                {
                    continue;
                }
                if matches!(k.as_str(), "usd::usdgeom::mesh" | "usd::xformop") {
                    continue;
                }
                if let Some(pset_name) = k.strip_prefix("bsi::ifc::pset::") {
                    if let Some(pmap) = v.as_object() {
                        let entry = props.entry(pset_name.to_string()).or_default();
                        for (pk, pv) in pmap {
                            entry.insert(pk.clone(), pv.clone());
                        }
                    }
                    continue;
                }
                if let Some(qset_name) = k.strip_prefix("bsi::ifc::qto::") {
                    if let Some(qmap) = v.as_object() {
                        let entry = qsets.entry(qset_name.to_string()).or_default();
                        for (qk, qv) in qmap {
                            entry.insert(qk.clone(), qv.clone());
                        }
                    }
                    continue;
                }
                match k.as_str() {
                    "solvarium::elementId" => custom_id = v.as_str().map(ToOwned::to_owned),
                    "solvarium::discipline" => discipline = v.as_str().map(ToOwned::to_owned),
                    "solvarium::areaModule" => area_module = v.as_str().map(ToOwned::to_owned),
                    "solvarium::deck" => deck = v.as_str().map(ToOwned::to_owned),
                    "solvarium::facility" => facility = v.as_str().map(ToOwned::to_owned),
                    "solvarium::commissioningSystem" => {
                        commissioning_system = v.as_str().map(ToOwned::to_owned)
                    }
                    "solvarium::family" => family = v.as_str().map(ToOwned::to_owned),
                    "solvarium::activityId" => activity_id = v.as_str().map(ToOwned::to_owned),
                    _ => {
                        unknown_attrs.insert(k.clone(), v.clone());
                    }
                }
            }
        }

        let cls = pretty_ifc_class(&cls_up);
        if discipline.is_none() {
            discipline = Some(infer_discipline_from_class(&cls, &name));
        }
        if let Some(m) = &mut mesh_opt
            && m.color == default_mesh_color()
        {
            m.color = discipline_color(discipline.as_deref());
        }

        let world_placement = ifcx_world_frame(path, &node_map, &child_to_parent);
        let el_id = custom_id.unwrap_or_else(|| path.clone());
        elements.push(BimElement {
            id: el_id,
            express_id: None,
            path: Some(path.clone()),
            guid,
            cls,
            name,
            storey,
            world_placement,
            quantity_types,
            discipline,
            area_module,
            deck,
            facility,
            commissioning_system,
            family,
            activity_id,
            r#box: box_opt,
            mesh: mesh_opt,
            props,
            qsets,
            unknown_attrs,
        });
    }

    // Assemble spatial hierarchy
    fn assemble_ifcx_spatial(
        path: &str,
        node_map: &BTreeMap<String, Map<String, Value>>,
        spatial_nodes: &HashMap<String, BimSpatialNode>,
        elements_by_path: &HashMap<String, String>,
        visited: &mut BTreeSet<String>,
        depth: usize,
    ) -> Option<BimSpatialNode> {
        if depth >= 64 || !visited.insert(path.to_string()) {
            return None;
        }
        let mut node = spatial_nodes.get(path)?.clone();
        if let Some(raw) = node_map.get(path)
            && let Some(kids) = raw.get("children").and_then(Value::as_object)
        {
            for kv in kids.values() {
                if let Some(cp) = kv.as_str() {
                    if let Some(child_sp) = assemble_ifcx_spatial(
                        cp,
                        node_map,
                        spatial_nodes,
                        elements_by_path,
                        visited,
                        depth + 1,
                    ) {
                        node.children.push(child_sp);
                    } else if let Some(eid) = elements_by_path.get(cp) {
                        node.element_ids.push(eid.clone());
                    }
                }
            }
        }
        Some(node)
    }

    let elements_by_path: HashMap<String, String> = elements
        .iter()
        .filter_map(|e| e.path.as_ref().map(|p| (p.clone(), e.id.clone())))
        .collect();
    let root_path = spatial_nodes
        .iter()
        .find(|(_, n)| n.cls == "IfcProject")
        .or_else(|| {
            spatial_nodes
                .iter()
                .find(|(p, _)| !child_to_parent.contains_key(*p))
        })
        .map(|(p, _)| p.clone());
    let mut visited = BTreeSet::new();
    let spatial = root_path
        .as_deref()
        .and_then(|rp| {
            assemble_ifcx_spatial(
                rp,
                &node_map,
                &spatial_nodes,
                &elements_by_path,
                &mut visited,
                0,
            )
        })
        .unwrap_or_else(|| BimSpatialNode {
            id: "ifcx-root".to_string(),
            express_id: None,
            path: Some("ifcx-root".to_string()),
            guid: deterministic_guid("ifcx-root"),
            cls: "IfcProject".to_string(),
            name: filename.unwrap_or("IFCX Model").to_string(),
            elevation: None,
            world_placement: None,
            children: Vec::new(),
            element_ids: elements.iter().map(|e| e.id.clone()).collect(),
        });

    // Preserve unknown top-level keys, header, imports, schemas for lossless round-trip
    let mut unknown_fields = BTreeMap::new();
    unknown_fields.insert("ifcxData".to_owned(), Value::Array(data_arr.clone()));
    unknown_fields.insert("ifcxHeader".to_string(), Value::Object(header.clone()));
    if let Some(imports) = obj.get("imports") {
        unknown_fields.insert("ifcxImports".to_string(), imports.clone());
    }
    if let Some(schemas) = obj.get("schemas") {
        unknown_fields.insert("ifcxSchemas".to_string(), schemas.clone());
    }
    let mut extra_top = Map::new();
    for (k, v) in obj {
        if !matches!(k.as_str(), "header" | "imports" | "schemas" | "data") {
            extra_top.insert(k.clone(), v.clone());
        }
    }
    if !extra_top.is_empty() {
        unknown_fields.insert("ifcxExtraTopLevel".to_string(), Value::Object(extra_top));
    }

    let model = BimModelSnapshot {
        format: "ifcx".to_string(),
        schema: IFCX_PINNED_VERSION.to_string(),
        ifcx_version: Some(IFCX_PINNED_VERSION.to_string()),
        source_file: filename.unwrap_or("model.ifcx").to_string(),
        source_sha256: sha.clone(),
        units,
        spatial,
        elements,
        unknown_fields,
    };

    IfcModelParseResult {
        ok: true,
        format: "ifcx".to_string(),
        schema: IFCX_PINNED_VERSION.to_string(),
        ifcx_version: Some(IFCX_PINNED_VERSION.to_string()),
        error_code: None,
        model: Some(model),
        schedule: None,
        source_sha256: sha,
        warnings,
        errors: Vec::new(),
    }
}

/// Write a `BimModelSnapshot` (+ optional schedule metadata) to version-pinned `ifcx_alpha` JSON.
pub fn write_ifcx_model(input: &IfcModelWriteInput) -> IfcModelWriteResult {
    let model = &input.model;
    let ts = input
        .timestamp
        .as_deref()
        .unwrap_or("2026-12-30T00:00:00.000Z");
    let author = input.author.as_deref().unwrap_or("Solvarium");
    let proj_name = if model.spatial.name.is_empty() {
        "Solvarium Model"
    } else {
        model.spatial.name.as_str()
    };

    let mut header = model
        .unknown_fields
        .get("ifcxHeader")
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default();
    header.entry("id".to_string()).or_insert_with(|| {
        json!(format!(
            "solvarium:project:{}",
            deterministic_guid(proj_name)
        ))
    });
    header.insert("ifcxVersion".to_string(), json!(IFCX_PINNED_VERSION));
    header
        .entry("dataVersion".to_string())
        .or_insert_with(|| json!("1.0.0"));
    header
        .entry("author".to_string())
        .or_insert_with(|| json!(author));
    header
        .entry("timestamp".to_string())
        .or_insert_with(|| json!(ts));

    let imports = model
        .unknown_fields
        .get("ifcxImports")
        .cloned()
        .unwrap_or_else(|| json!([{ "uri": IFCX_CORE_IMPORT_URI }]));
    let schemas = model
        .unknown_fields
        .get("ifcxSchemas")
        .cloned()
        .unwrap_or_else(|| json!({}));

    let mut data_nodes: Vec<Value> = Vec::new();
    let root_path = model
        .spatial
        .path
        .clone()
        .unwrap_or_else(|| "project-root".to_string());
    let site_path = "site-default".to_string();
    let bldg_path = "building-main".to_string();

    // Group elements by storey
    let mut storey_groups: BTreeMap<String, Vec<&BimElement>> = BTreeMap::new();
    for el in &model.elements {
        let s = if el.storey.is_empty() {
            "Level 0".to_string()
        } else {
            el.storey.clone()
        };
        storey_groups.entry(s).or_default().push(el);
    }
    if storey_groups.is_empty() {
        storey_groups.insert("Level 0".to_string(), Vec::new());
    }

    let mut bldg_children = Map::new();
    for sname in storey_groups.keys() {
        let spath = format!(
            "storey-{}",
            sname
                .to_ascii_lowercase()
                .chars()
                .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
                .collect::<String>()
        );
        bldg_children.insert(sname.clone(), json!(spath));
    }

    let mut root_attrs = Map::new();
    root_attrs.insert(
        "bsi::ifc::class".to_string(),
        json!({ "code": "IfcProject", "uri": "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcProject" }),
    );
    root_attrs.insert("bsi::ifc::prop::Name".to_string(), json!(proj_name));
    root_attrs.insert(
        "bsi::ifc::prop::GlobalId".to_string(),
        json!(if model.spatial.guid.is_empty() {
            deterministic_guid(&root_path)
        } else {
            model.spatial.guid.clone()
        }),
    );
    root_attrs.insert("solvarium::units".to_string(), json!(model.units));
    if let Some(sched) = &input.schedule {
        root_attrs.insert("solvarium::schedule".to_string(), json!(sched));
    }

    data_nodes.push(json!({
        "path": root_path,
        "children": { "Site": site_path },
        "attributes": Value::Object(root_attrs),
    }));
    data_nodes.push(json!({
        "path": site_path,
        "children": { "Building": bldg_path },
        "attributes": {
            "bsi::ifc::class": { "code": "IfcSite", "uri": "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcSite" },
            "bsi::ifc::prop::Name": "Default Site",
            "bsi::ifc::prop::GlobalId": deterministic_guid("site-default"),
        },
    }));
    data_nodes.push(json!({
        "path": bldg_path,
        "children": Value::Object(bldg_children.clone()),
        "attributes": {
            "bsi::ifc::class": { "code": "IfcBuilding", "uri": "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcBuilding" },
            "bsi::ifc::prop::Name": proj_name,
            "bsi::ifc::prop::GlobalId": deterministic_guid("building-main"),
        },
    }));

    for (sname, els) in &storey_groups {
        let spath = bldg_children
            .get(sname)
            .and_then(Value::as_str)
            .unwrap_or("storey-0")
            .to_string();
        let mut s_children = Map::new();
        for el in els {
            let epath = el.path.clone().unwrap_or_else(|| el.id.clone());
            s_children.insert(el.id.clone(), json!(epath));
        }
        data_nodes.push(json!({
            "path": spath,
            "children": Value::Object(s_children),
            "attributes": {
                "bsi::ifc::class": { "code": "IfcBuildingStorey", "uri": "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcBuildingStorey" },
                "bsi::ifc::prop::Name": sname,
                "bsi::ifc::prop::GlobalId": deterministic_guid(&spath),
            },
        }));

        for el in els {
            let epath = el.path.clone().unwrap_or_else(|| el.id.clone());
            let mut attrs = Map::new();
            attrs.insert(
                "bsi::ifc::class".to_string(),
                json!({
                    "code": el.cls,
                    "uri": format!("https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/{}", el.cls)
                }),
            );
            attrs.insert("bsi::ifc::prop::Name".to_string(), json!(el.name));
            attrs.insert(
                "bsi::ifc::prop::GlobalId".to_string(),
                json!(if el.guid.is_empty() {
                    deterministic_guid(&el.id)
                } else {
                    el.guid.clone()
                }),
            );
            attrs.insert("solvarium::elementId".to_string(), json!(el.id));
            if let Some(d) = &el.discipline {
                attrs.insert("solvarium::discipline".to_string(), json!(d));
            }
            if let Some(a) = &el.area_module {
                attrs.insert("solvarium::areaModule".to_string(), json!(a));
            }
            if let Some(d) = &el.deck {
                attrs.insert("solvarium::deck".to_string(), json!(d));
            }
            if let Some(f) = &el.facility {
                attrs.insert("solvarium::facility".to_string(), json!(f));
            }
            if let Some(s) = &el.commissioning_system {
                attrs.insert("solvarium::commissioningSystem".to_string(), json!(s));
            }
            if let Some(f) = &el.family {
                attrs.insert("solvarium::family".to_string(), json!(f));
            }
            if let Some(aid) = &el.activity_id {
                attrs.insert("solvarium::activityId".to_string(), json!(aid));
            }
            for (pname, pmap) in &el.props {
                attrs.insert(format!("bsi::ifc::pset::{pname}"), json!(pmap));
            }
            for (qname, qmap) in &el.qsets {
                attrs.insert(format!("bsi::ifc::qto::{qname}"), json!(qmap));
            }
            let mesh = el.mesh.clone().or_else(|| {
                el.r#box
                    .as_ref()
                    .map(|b| mesh_from_box(b, discipline_color(el.discipline.as_deref())))
            });
            if let Some(m) = mesh {
                let pts: Vec<[f64; 3]> = m.positions.as_chunks::<3>().0.to_vec();
                attrs.insert(
                    "usd::usdgeom::mesh".to_string(),
                    json!({
                        "points": pts,
                        "faceVertexIndices": m.indices,
                        "normals": m.normals,
                        "color": m.color,
                    }),
                );
            }
            for (uk, uv) in &el.unknown_attrs {
                attrs.entry(uk.clone()).or_insert_with(|| uv.clone());
            }
            data_nodes.push(json!({
                "path": epath,
                "attributes": Value::Object(attrs),
            }));
        }
    }

    let mut root = Map::new();
    root.insert("header".to_string(), Value::Object(header));
    root.insert("imports".to_string(), imports);
    root.insert("schemas".to_string(), schemas);
    if let Some(original) = model
        .unknown_fields
        .get("ifcxData")
        .and_then(Value::as_array)
    {
        data_nodes = original.clone();
        if let Some(schedule) = &input.schedule {
            data_nodes.push(
                json!({ "path": root_path, "attributes": { "solvarium::schedule": schedule } }),
            );
        }
    }
    root.insert("data".to_string(), Value::Array(data_nodes));
    if let Some(extra) = model
        .unknown_fields
        .get("ifcxExtraTopLevel")
        .and_then(Value::as_object)
    {
        for (k, v) in extra {
            root.entry(k.clone()).or_insert_with(|| v.clone());
        }
    }

    let text =
        serde_json::to_string_pretty(&Value::Object(root)).unwrap_or_else(|_| "{}".to_string());
    let sha = sha256_hex(text.as_bytes());
    let task_count = input.schedule.as_ref().map_or(0, |s| s.activities.len());

    IfcModelWriteResult {
        ok: true,
        format: "ifcx".to_string(),
        schema: IFCX_PINNED_VERSION.to_string(),
        ifcx_version: Some(IFCX_PINNED_VERSION.to_string()),
        text,
        sha256: sha,
        element_count: model.elements.len(),
        task_count,
        warnings: Vec::new(),
        error: None,
    }
}

/// Independent structural and schema validator for version-pinned IFCX (`ifcx_alpha`) files.
pub fn validate_ifcx(bytes: &[u8]) -> IfcValidationReport {
    let sha = sha256_hex(bytes);
    let mut errors = Vec::new();
    let mut warnings = Vec::new();
    if bytes.is_empty() {
        errors.push("Empty IFCX file.".to_string());
        return IfcValidationReport {
            ok: false,
            format: "ifcx".to_string(),
            schema: String::new(),
            ifcx_version: None,
            sha256: sha,
            entity_count: 0,
            element_count: 0,
            task_count: 0,
            dangling_refs: 0,
            warnings,
            errors,
        };
    }
    if bytes.len() > MAX_IFC_MODEL_BYTES {
        errors.push("IFCX file exceeds maximum supported size (100 MB).".to_string());
    }
    let root: Value = match serde_json::from_slice(bytes) {
        Ok(v) => v,
        Err(e) => {
            errors.push(format!("Invalid JSON: {e}"));
            return IfcValidationReport {
                ok: false,
                format: "ifcx".to_string(),
                schema: String::new(),
                ifcx_version: None,
                sha256: sha,
                entity_count: 0,
                element_count: 0,
                task_count: 0,
                dangling_refs: 0,
                warnings,
                errors,
            };
        }
    };
    let version = root
        .get("header")
        .and_then(|h| h.get("ifcxVersion"))
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    if version != IFCX_PINNED_VERSION {
        errors.push(format!(
            "Unsupported or missing header.ifcxVersion '{version}' (expected '{IFCX_PINNED_VERSION}')."
        ));
    }
    let Some(data) = root.get("data").and_then(Value::as_array) else {
        errors.push("Missing 'data' array.".to_string());
        return IfcValidationReport {
            ok: false,
            format: "ifcx".to_string(),
            schema: version.clone(),
            ifcx_version: (!version.is_empty()).then_some(version),
            sha256: sha,
            entity_count: 0,
            element_count: 0,
            task_count: 0,
            dangling_refs: 0,
            warnings,
            errors,
        };
    };

    let mut paths = BTreeSet::new();
    let mut element_count = 0usize;
    let mut task_count = 0usize;
    for node in data {
        let Some(p) = node.get("path").and_then(Value::as_str) else {
            errors.push("IFCX data node missing 'path'.".to_string());
            continue;
        };
        paths.insert(p.to_string());
        if let Some(attrs) = node.get("attributes").and_then(Value::as_object) {
            if let Some(cls) = attrs
                .get("bsi::ifc::class")
                .and_then(|c| c.get("code").and_then(Value::as_str).or_else(|| c.as_str()))
                && is_building_element_class(&step_class_upper(cls))
            {
                element_count += 1;
            }
            if let Some(sched) = attrs.get("solvarium::schedule")
                && let Some(acts) = sched.get("activities").and_then(Value::as_array)
            {
                task_count += acts.len();
            }
            if let Some(mesh) = attrs.get("usd::usdgeom::mesh").and_then(Value::as_object) {
                let pts = mesh.get("points").map(json_f64_array).unwrap_or_default();
                let vcount = pts.len() / 3;
                let idxs = mesh
                    .get("faceVertexIndices")
                    .map(json_u32_array)
                    .unwrap_or_default();
                if idxs.iter().any(|&i| (i as usize) >= vcount) {
                    errors.push(format!(
                        "IFCX node '{p}' has out-of-bounds mesh vertex index."
                    ));
                }
            }
        }
    }

    let mut dangling_refs = 0usize;
    for node in data {
        if let Some(kids) = node.get("children").and_then(Value::as_object) {
            for kv in kids.values() {
                if let Some(cp) = kv.as_str()
                    && !paths.contains(cp)
                {
                    dangling_refs += 1;
                }
            }
        }
    }
    if dangling_refs > 0 {
        errors.push(format!(
            "Found {dangling_refs} dangling IFCX child reference(s)."
        ));
    }
    if root.get("imports").and_then(Value::as_array).is_none() {
        warnings.push("IFCX document has no 'imports' array.".to_string());
    }

    IfcValidationReport {
        ok: errors.is_empty(),
        format: "ifcx".to_string(),
        schema: version.clone(),
        ifcx_version: (!version.is_empty()).then_some(version),
        sha256: sha,
        entity_count: data.len(),
        element_count,
        task_count,
        dangling_refs,
        warnings,
        errors,
    }
}
