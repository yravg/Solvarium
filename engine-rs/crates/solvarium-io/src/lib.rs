//! Pure-Rust schedule interchange crate (`solvarium-io`):
//! - MS Project XML (MSPDI) zero-DOM streaming parser & writer (`mspxml`)
//! - Milestonium `.yrm` bidirectional parser & writer with SHA-256 checksum (`yrm`)
//! - CSV / tabular activity list & universal XLSX sheet normalizer (`tabular`)
//! - Format detection & import precheck/XML validation (`import_check`)

pub mod date;
pub mod import_check;
pub mod mspxml;
pub mod tabular;
pub mod yrm;

pub use import_check::{
    FormatDetection, ImportCheckDiagnostic, detect_format, no_activities, precheck, xml_problem,
};
pub use mspxml::{
    MspHeader, MspPx, MspTable, MspTablesResult, MspWriteOpts, MspWriteResult, MspWriteWarning,
    is_mspxml, parse_mspxml_tables, write_mspxml,
};
pub use tabular::{
    ActivityListOpts, ActivityListResult, DroppedLink, HeaderCols, HeaderMapping, ListSummary,
    RefusedRow, TabularActivity, TabularCstr, TabularPred, UniversalActivity, UniversalProject,
    UniversalResult, UniversalSheets, map_list_header, normalize_universal_sheets, parse_csv_rows,
    read_activity_list, read_csv_activity_list,
};
pub use yrm::{
    SolvActivity, SolvCalSpec, SolvCstr, SolvPred, SolvProject, SolvResource, YrmDoc, YrmMeta,
    YrmReadOpts, YrmReadResult, YrmWriteInput, project_to_yrm, yrm_to_project,
};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mspxml_roundtrip_basic() {
        let sample = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Project xmlns="http://schemas.microsoft.com/project">
  <SaveVersion>14</SaveVersion>
  <Name>Demo</Name>
  <StartDate>2027-01-04T08:00:00</StartDate>
  <CalendarUID>1</CalendarUID>
  <MinutesPerDay>480</MinutesPerDay>
  <Calendars>
    <Calendar>
      <UID>1</UID><Name>Standard</Name><IsBaseCalendar>1</IsBaseCalendar>
      <WeekDays>
        <WeekDay><DayType>1</DayType><DayWorking>0</DayWorking></WeekDay>
        <WeekDay><DayType>2</DayType><DayWorking>1</DayWorking><WorkingTimes><WorkingTime><FromTime>08:00:00</FromTime><ToTime>12:00:00</ToTime></WorkingTime><WorkingTime><FromTime>13:00:00</FromTime><ToTime>17:00:00</ToTime></WorkingTime></WorkingTimes></WeekDay>
      </WeekDays>
    </Calendar>
  </Calendars>
  <Tasks>
    <Task><UID>0</UID><ID>0</ID><Name>Demo</Name><OutlineLevel>0</OutlineLevel><Summary>1</Summary></Task>
    <Task><UID>1</UID><ID>1</ID><Name>Phase 1</Name><WBS>P1</WBS><OutlineLevel>1</OutlineLevel><Summary>1</Summary></Task>
    <Task><UID>2</UID><ID>2</ID><Name>Excavate</Name><WBS>A10</WBS><OutlineLevel>2</OutlineLevel><Summary>0</Summary><Duration>PT40H0M0S</Duration><Milestone>0</Milestone></Task>
    <Task><UID>3</UID><ID>3</ID><Name>Pour</Name><WBS>A20</WBS><OutlineLevel>2</OutlineLevel><Summary>0</Summary><Duration>PT24H0M0S</Duration><Milestone>0</Milestone><PredecessorLink><PredecessorUID>2</PredecessorUID><Type>1</Type><LinkLag>4800</LinkLag><LagFormat>5</LagFormat></PredecessorLink></Task>
  </Tasks>
</Project>"#;
        assert!(is_mspxml(sample));
        let parsed = parse_mspxml_tables(sample).expect("parse ok");
        assert_eq!(parsed.px.tables["TASK"].rows.len(), 2);
        assert_eq!(parsed.px.tables["TASKPRED"].rows.len(), 1);
        assert_eq!(parsed.px.tables["TASKPRED"].rows[0]["lag_hr_cnt"], "8");

        let written = write_mspxml(&parsed.px, &MspWriteOpts::default()).expect("write ok");
        let reparsed = parse_mspxml_tables(&written.xml).expect("reparse ok");
        assert_eq!(reparsed.px.tables["TASK"].rows.len(), 2);
        assert_eq!(reparsed.px.tables["TASKPRED"].rows.len(), 1);
        assert_eq!(reparsed.px.tables["TASK"].rows[0]["task_code"], "A10");
        assert_eq!(reparsed.px.tables["TASK"].rows[1]["task_code"], "A20");
    }

    #[test]
    fn yrm_roundtrip_basic() {
        let sample = r##"{
          "id": "p-demo",
          "name": "Bridge Demo",
          "today": "2027-01-04",
          "lanes": [{ "id": "l1", "name": "Civil", "color": "#212C5F" }],
          "items": [
            { "id": "A10", "type": "task", "lane": "l1", "name": "Foundations", "start": "2027-01-04", "end": "2027-01-08" },
            { "id": "A20", "type": "task", "lane": "l1", "name": "Deck", "start": "2027-01-11", "end": "2027-01-15", "deps": [{ "id": "A10", "type": "FS", "lag": 0 }] }
          ]
        }"##;
        let r = yrm_to_project(sample, &YrmReadOpts::default()).expect("yrm parse");
        assert_eq!(r.project.activities.len(), 2);
        assert_eq!(r.project.activities[0].dur, 5);
        assert_eq!(r.project.activities[1].preds.len(), 1);
        assert_eq!(r.meta.checksum.len(), 8);

        let out = project_to_yrm(&YrmWriteInput {
            project: r.project,
            start_map: [("A10".to_string(), 0), ("A20".to_string(), 7)]
                .into_iter()
                .collect(),
            finish_map: [("A10".to_string(), 5), ("A20".to_string(), 12)]
                .into_iter()
                .collect(),
            start_iso: Some("2027-01-04".to_string()),
            today_iso: Some("2027-01-04".to_string()),
            id: Some("p-demo".to_string()),
            pretty: false,
        })
        .expect("yrm write");
        let r2 = yrm_to_project(&out, &YrmReadOpts::default()).expect("yrm reparse");
        assert_eq!(r2.project.activities.len(), 2);
        assert_eq!(r2.project.activities[0].dur, 5);
    }

    #[test]
    fn csv_activity_list_basic() {
        let csv = "Activity ID,Activity Name,Duration (days),Predecessors\nA10,Mobilise,5,\nA20,Excavate,10,A10\nA30,Pour,4,A20SS+2\n";
        let res = read_csv_activity_list(
            csv,
            &ActivityListOpts {
                start: Some("2027-01-04".to_string()),
                today: Some("2027-01-04".to_string()),
                name: Some("Test.csv".to_string()),
                sheet_name: None,
            },
        );
        assert!(res.ok);
        assert_eq!(res.activities.len(), 3);
        assert_eq!(res.activities[2].preds[0].link_type, "SS");
        assert_eq!(res.activities[2].preds[0].lag, 2);
        assert!(res.list.as_ref().and_then(|l| l.makespan).is_some());
    }

    #[test]
    fn detect_format_and_precheck() {
        assert_eq!(detect_format(b"ERMHDR\t20.12", "x.xer").kind, "XER");
        assert_eq!(
            detect_format(
                b"<Project xmlns=\"http://schemas.microsoft.com/project\"></Project>",
                "a.xml"
            )
            .kind,
            "MSPXML"
        );
        assert!(!precheck(b"", "empty.xml").ok);
        assert!(xml_problem("<Project><Task></Project>").ok);
        assert!(!xml_problem("<Project><Task>").ok);
    }
}
