use solvarium_io::{MspWriteOpts, parse_mspxml_tables, write_mspxml};

#[test]
fn actuals_split_and_percentages_survive_round_trip() {
    let xml = r#"<Project xmlns="http://schemas.microsoft.com/project">
    <StartDate>2026-02-02T08:00:00</StartDate><StatusDate>2026-02-13T08:00:00</StatusDate>
    <Tasks><Task><UID>1</UID><Name>Install</Name><Duration>PT64H</Duration>
    <ActualStart>2026-02-09T08:00:00</ActualStart><PercentComplete>50</PercentComplete>
    <PhysicalPercentComplete>37</PhysicalPercentComplete><RemainingDuration>PT30H30M</RemainingDuration>
    <Stop>2026-02-12T17:00:00</Stop><Resume>2026-02-16T08:00:00</Resume>
    </Task></Tasks></Project>"#;
    let px = parse_mspxml_tables(xml).unwrap().px;
    assert_eq!(
        px.tables["PROJECT"].rows[0]["last_recalc_date"],
        "2026-02-13 08:00"
    );
    let written = write_mspxml(&px, &MspWriteOpts::default()).unwrap();
    let again = parse_mspxml_tables(&written.xml).unwrap().px;
    for tables in [&px.tables, &again.tables] {
        let task = &tables["TASK"].rows[0];
        assert_eq!(task["status_code"], "TK_Active");
        assert_eq!(task["phys_complete_pct"], "37");
        assert_eq!(task["msp_percent_complete"], "50");
        assert_eq!(task["remain_drtn_hr_cnt"], "30.5");
        assert_eq!(task["act_start_date"], "2026-02-09 08:00");
        assert_eq!(task["act_end_date"], "");
        assert_eq!(task["suspend_date"], "2026-02-12 17:00");
        assert_eq!(task["resume_date"], "2026-02-16 08:00");
    }
}

#[test]
fn percentages_do_not_invent_actuals() {
    let xml = r#"<Project xmlns="http://schemas.microsoft.com/project"><Tasks>
    <Task><UID>1</UID><Name>A</Name><Duration>PT40H</Duration><PercentComplete>100</PercentComplete></Task>
    <Task><UID>2</UID><Name>B</Name><Duration>PT64H</Duration><PercentComplete>50</PercentComplete></Task>
    </Tasks></Project>"#;
    let px = parse_mspxml_tables(xml).unwrap().px;
    let tasks = &px.tables["TASK"].rows;
    assert_eq!(tasks[0]["remain_drtn_hr_cnt"], "0");
    assert_eq!(tasks[1]["remain_drtn_hr_cnt"], "32");
    assert!(
        tasks
            .iter()
            .all(|t| t["act_start_date"].is_empty() && t["act_end_date"].is_empty())
    );
}
