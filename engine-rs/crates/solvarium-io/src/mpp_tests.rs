use super::*;
use std::io::Write;

fn clock(day: u32, hour: u32) -> i64 {
    days_from_civil(2026, 2, day) * DAY + i64::from(hour) * 3600
}

fn packed(day: u32, hour: u32) -> u32 {
    let days = days_from_civil(2026, 2, day) - days_from_civil(1983, 12, 31);
    ((days as u32) << 16) | (hour * 600)
}

fn put(buf: &mut [u8], at: usize, value: u32) {
    buf[at..at + 4].copy_from_slice(&value.to_le_bytes());
}

fn put_date(buf: &mut [u8], at: usize, day: u32, hour: u32) {
    put(buf, at, packed(day, hour));
}

fn props(rows: &[(u32, Vec<u8>)]) -> Vec<u8> {
    let mut result = vec![0; 16];
    put(&mut result, 12, rows.len() as u32);
    for (key, value) in rows {
        result.extend((value.len() as u32).to_le_bytes());
        result.extend(key.to_le_bytes());
        result.extend([0; 4]);
        result.extend(value);
        if value.len() % 2 != 0 {
            result.push(0);
        }
    }
    result
}

fn fixed_meta(width: usize) -> Vec<u8> {
    let mut result = vec![0; 16 + width];
    put(&mut result, 0, 0xfadfadba);
    put(&mut result, 8, 1);
    result
}

fn write_stream(file: &mut cfb::CompoundFile<Cursor<Vec<u8>>>, path: &str, bytes: &[u8]) {
    file.create_stream(path).unwrap().write_all(bytes).unwrap();
}

fn compound() -> Vec<u8> {
    let mut file = cfb::CompoundFile::create(Cursor::new(Vec::new())).unwrap();
    file.create_storage_all("/   114/TBkndTask").unwrap();
    file.create_storage_all("/   114/TBkndAssn").unwrap();
    write_stream(
        &mut file,
        "/Props14",
        &props(&[(STATUS_DATE, u32::MAX.to_le_bytes().to_vec())]),
    );
    let descriptor = |(field, offset, category, size): (u16, u16, u16, u16)| {
        let mut row = [0; 28];
        put(&mut row, 4, u32::from(offset));
        put(&mut row, 12, u32::from(field) | 0x0b40_0000);
        put(&mut row, 20, u32::from(category) | (u32::from(size) << 16));
        row
    };
    let map = [
        (86, 0, 3, 4),
        (23, 4, 3, 4),
        (29, 8, 3, 4),
        (35, 12, 19, 4),
        (36, 16, 19, 4),
        (41, 20, 19, 4),
        (42, 24, 19, 4),
        (31, 28, 3, 4),
        (32, 32, 2, 2),
        (1119, 34, 2, 2),
        (100, 40, 19, 4),
        (99, 44, 19, 4),
    ]
    .into_iter()
    .flat_map(descriptor)
    .collect();
    write_stream(
        &mut file,
        "/   114/Props",
        &props(&[
            (131_092, map),
            (MINUTES_PER_DAY, 480u32.to_le_bytes().to_vec()),
            (STATUS_DATE, packed(12, 8).to_le_bytes().to_vec()),
        ]),
    );

    let mut task = vec![0; 48];
    put(&mut task, 0, 1);
    put(&mut task, 4, 1);
    put(&mut task, 8, 24_000);
    put_date(&mut task, 12, 9, 8);
    put_date(&mut task, 16, 19, 17);
    put_date(&mut task, 20, 9, 8);
    put(&mut task, 24, u32::MAX);
    put(&mut task, 28, 14_400);
    put(&mut task, 32, 40 | (37 << 16));
    put_date(&mut task, 40, 10, 17);
    put_date(&mut task, 44, 13, 8);
    write_stream(&mut file, "/   114/TBkndTask/FixedMeta", &fixed_meta(47));
    write_stream(&mut file, "/   114/TBkndTask/FixedData", &task);

    let mut task_var = vec![0; 36];
    put(&mut task_var, 8, 1);
    put(&mut task_var, 24, 1);
    put(&mut task_var, 32, 0x0b40_000e);
    let name: Vec<u8> = "Split foundation\0"
        .encode_utf16()
        .flat_map(u16::to_le_bytes)
        .collect();
    let mut task_var_data = (name.len() as u32).to_le_bytes().to_vec();
    task_var_data.extend(name);
    write_stream(&mut file, "/   114/TBkndTask/VarMeta", &task_var);
    write_stream(&mut file, "/   114/TBkndTask/Var2Data", &task_var_data);

    let mut assignment = vec![0; 110];
    put(&mut assignment, 0, 1);
    put(&mut assignment, 4, 1);
    put_date(&mut assignment, 12, 9, 8);
    put_date(&mut assignment, 16, 19, 17);
    write_stream(&mut file, "/   114/TBkndAssn/FixedMeta", &fixed_meta(34));
    write_stream(&mut file, "/   114/TBkndAssn/FixedData", &assignment);
    let mut var_meta = vec![0; 36];
    put(&mut var_meta, 8, 1);
    put(&mut var_meta, 24, 1);
    put(&mut var_meta, 32, 0x0f40_0031);
    write_stream(&mut file, "/   114/TBkndAssn/VarMeta", &var_meta);

    let mut blob = vec![0; 44 + 3 * 28];
    put(&mut blob, 0, 3);
    for (i, (work, elapsed)) in [(480_000.0f64, 480), (480_000.0, 1440), (1_440_000.0, 2400)]
        .into_iter()
        .enumerate()
    {
        let at = 44 + i * 28;
        blob[at..at + 8].copy_from_slice(&work.to_le_bytes());
        put(&mut blob, at + 24, elapsed * 80);
    }
    let mut var_data = (blob.len() as u32).to_le_bytes().to_vec();
    var_data.extend(blob);
    write_stream(&mut file, "/   114/TBkndAssn/Var2Data", &var_data);
    file.into_inner().into_inner()
}

#[test]
fn reads_project_status_date_and_fixed_stop_resume() {
    let decoded = decode_progress(&compound()).unwrap();
    assert_eq!(decoded.status_date, Some(clock(12, 8) * 1000));
    let task = &decoded.tasks[&1];
    assert_eq!(task.stop, Some(clock(10, 17) * 1000));
    assert_eq!(task.resume, Some(clock(13, 8) * 1000));
    assert_eq!(timestamp(&u32::MAX.to_le_bytes(), 0), None);
    assert!(decode_progress(b"not a compound file").is_err());
}

#[test]
fn reads_arbitrary_planned_parts_and_the_actual_portion() {
    let bytes = compound();
    if let Some(path) = std::env::var_os("SOLV_WRITE_MPP_TEST_FIXTURE") {
        std::fs::write(path, &bytes).unwrap();
    }
    let decoded = decode_progress(&bytes).unwrap();
    assert_eq!(
        decoded.tasks[&1].split_parts,
        [
            [clock(9, 8) * 1000, clock(10, 17) * 1000],
            [clock(13, 8) * 1000, clock(13, 17) * 1000],
            [clock(18, 8) * 1000, clock(19, 17) * 1000],
        ]
    );
}

#[test]
fn merges_assignments_and_regular_nonworking_gaps() {
    assert!(
        split_parts(vec![
            [clock(13, 8), clock(13, 17)],
            [clock(16, 8), clock(16, 17)],
            [clock(13, 13), clock(13, 17)],
        ])
        .is_empty()
    );
    assert_eq!(
        split_parts(vec![
            [clock(16, 8), clock(16, 17)],
            [clock(13, 8), clock(13, 12)],
            [clock(13, 14), clock(13, 17)],
        ])
        .len(),
        2
    );
}
