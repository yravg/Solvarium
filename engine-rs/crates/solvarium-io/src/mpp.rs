//! MPP14 progress fields and split ranges, supplementary to the base task reader.
use crate::date::{days_from_civil, weekday_mon0};
use serde::Serialize;
use std::{
    collections::{BTreeMap, BTreeSet},
    io::{self, Cursor, Read},
};

const DAY: i64 = 86_400;
const STATUS_DATE: u32 = 37_748_805;
const MINUTES_PER_DAY: u32 = 37_748_765;

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MppProgress {
    pub status_date: Option<i64>,
    pub tasks: BTreeMap<u32, MppTaskProgress>,
}

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MppTaskProgress {
    pub stop: Option<i64>,
    pub resume: Option<i64>,
    pub split_parts: Vec<[i64; 2]>,
}

type Streams<'a> = cfb::CompoundFile<Cursor<&'a [u8]>>;

fn stream(file: &mut Streams<'_>, path: &str) -> io::Result<Option<Vec<u8>>> {
    if !file.is_stream(path) {
        return Ok(None);
    }
    let mut stream = file.open_stream(path)?;
    let mut data = Vec::new();
    stream.read_to_end(&mut data)?;
    Ok(Some(data))
}

fn u16_at(buf: &[u8], at: usize) -> Option<u16> {
    Some(u16::from_le_bytes(
        buf.get(at..at.checked_add(2)?)?.try_into().ok()?,
    ))
}

fn u32_at(buf: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_le_bytes(
        buf.get(at..at.checked_add(4)?)?.try_into().ok()?,
    ))
}

fn u32_usize(buf: &[u8], at: usize) -> Option<usize> {
    Some(u32_at(buf, at)? as usize)
}

fn property(buf: &[u8], key: u32) -> Option<&[u8]> {
    let mut at = 16usize;
    for _ in 0..u16_at(buf, 12)? {
        let size = u32_usize(buf, at)?;
        let end = at.checked_add(12)?.checked_add(size)?;
        let value = buf.get(at + 12..end)?;
        if u32_at(buf, at + 4)? == key {
            return Some(value);
        }
        at = end.checked_add(size % 2)?;
    }
    None
}

fn timestamp(buf: &[u8], at: usize) -> Option<i64> {
    let raw = u32_at(buf, at)?;
    let day = raw >> 16;
    let ticks = raw as u16;
    if !(2..65_535).contains(&day) || (ticks > 14_400 && ticks != u16::MAX) {
        return None;
    }
    let seconds = if ticks == u16::MAX {
        0
    } else {
        i64::from(ticks) * 6
    };
    Some((days_from_civil(1983, 12, 31) + i64::from(day)) * DAY + seconds)
}

#[derive(Clone, Copy)]
struct Field {
    id: u16,
    offset: usize,
    block: usize,
}

fn fields(bytes: &[u8]) -> Vec<Field> {
    let mut prev = 0;
    let mut block = 0;
    bytes
        .as_chunks::<28>()
        .0
        .iter()
        .filter_map(|row| {
            let offset = usize::from(u16_at(row, 4)?);
            if offset == 65_535 || matches!(u16_at(row, 20)?, 11 | 100) {
                return None;
            }
            block += usize::from(offset < prev);
            prev = offset;
            Some(Field {
                id: u16_at(row, 12)?,
                offset,
                block,
            })
        })
        .collect()
}

fn fixed_rows(meta: &[u8], width: usize) -> impl Iterator<Item = &[u8]> {
    meta.get(16..)
        .unwrap_or_default()
        .chunks_exact(width)
        .take(u32_usize(meta, 8).unwrap_or(0))
}

fn fixed_offsets(meta: &[u8], width: usize, len: usize) -> BTreeSet<usize> {
    fixed_rows(meta, width)
        .filter_map(|row| u32_usize(row, 4))
        .filter(|offset| *offset < len)
        .chain([len])
        .collect()
}

fn fixed_record<'a>(data: &'a [u8], offsets: &BTreeSet<usize>, at: usize) -> Option<&'a [u8]> {
    let end = *offsets
        .range((std::ops::Bound::Excluded(at), std::ops::Bound::Unbounded))
        .next()?;
    data.get(at..end)
}

#[derive(Default)]
struct Task {
    actual_start: Option<i64>,
    actual_finish: Option<i64>,
    stop: Option<i64>,
    resume: Option<i64>,
    parts: Vec<[i64; 2]>,
}

fn read_tasks(meta: &[u8], data: &[u8], map: Option<&[u8]>) -> BTreeMap<u32, Task> {
    let offset_of = |id| {
        if let Some(map) = map {
            fields(map)
                .iter()
                .find(|field| field.id == id && field.block == 0)
                .map(|field| field.offset)
        } else {
            match id {
                86 => Some(0),
                100 => Some(16),
                99 => Some(20),
                41 => Some(72),
                42 => Some(76),
                _ => None,
            }
        }
    };
    let Some(uid) = offset_of(86) else {
        return BTreeMap::new();
    };
    let [stop, resume, actual_start, actual_finish] = [100, 99, 41, 42].map(offset_of);
    let offsets = fixed_offsets(meta, 47, data.len());
    fixed_rows(meta, 47)
        .filter_map(|row| {
            if u16_at(row, 0)? & 4 != 0 {
                return None;
            }
            let task = fixed_record(data, &offsets, u32_usize(row, 4)?)?;
            Some((
                u32_at(task, uid)?,
                Task {
                    stop: stop.and_then(|at| timestamp(task, at)),
                    resume: resume.and_then(|at| timestamp(task, at)),
                    actual_start: actual_start.and_then(|at| timestamp(task, at)),
                    actual_finish: actual_finish.and_then(|at| timestamp(task, at)),
                    parts: Vec::new(),
                },
            ))
        })
        .collect()
}

// The existing MPP importer uses the Standard calendar. Skip a profile if
// projecting it on that calendar disagrees with the stored assignment finish.
fn next_shift(mut time: i64) -> (i64, i64) {
    loop {
        let day = time.div_euclid(DAY);
        if weekday_mon0(day) < 5 {
            for (start_hour, finish_hour) in [(8, 12), (13, 17)] {
                let start = (day * 24 + start_hour) * 3600;
                let finish = (day * 24 + finish_hour) * 3600;
                if time < finish {
                    return (start.max(time), finish);
                }
            }
        }
        time = (day + 1) * DAY;
    }
}

fn add_work(mut time: i64, mut seconds: i64) -> i64 {
    while seconds > 0 {
        let (start, finish) = next_shift(time);
        let taken = seconds.min(finish - start);
        time = start + taken;
        seconds -= taken;
    }
    time
}

#[derive(Clone, Copy)]
struct WorkProfile<'a> {
    bytes: &'a [u8],
    actual: bool,
}

impl WorkProfile<'_> {
    fn ranges(self, start: i64, finish: i64) -> Option<Vec<[i64; 2]>> {
        let (at, width): (usize, usize) = if self.actual { (36, 20) } else { (44, 28) };
        let count = usize::from(u16_at(self.bytes, 0)?);
        if count == 0 {
            let work = f64::from_le_bytes(self.bytes.get(16..24)?.try_into().ok()?);
            return Some(
                if !self.actual && work.is_finite() && work > 0.0 && finish > start {
                    vec![[start, finish]]
                } else {
                    Vec::new()
                },
            );
        }
        let body_end = count.checked_mul(width).and_then(|n| at.checked_add(n))?;
        let body = self.bytes.get(at..body_end)?;
        let mut ranges = Vec::new();
        let mut prev_work = 0.0;
        let mut prev_seconds = 0;
        let mut cursor = start;
        for record in body.chunks_exact(width) {
            let work = f64::from_le_bytes(record[..8].try_into().ok()?);
            let seconds = (i64::from(u32_at(record, width - 4)?) * 3 + 2) / 4;
            if !work.is_finite()
                || work < prev_work
                || seconds < prev_seconds
                || seconds > 3_200 * DAY
            {
                return None;
            }
            if seconds > prev_seconds {
                let from = next_shift(cursor).0;
                cursor = add_work(from, seconds - prev_seconds);
                if cursor > finish {
                    return None;
                }
                if work > prev_work {
                    ranges.push([from, cursor]);
                }
            }
            prev_seconds = seconds;
            prev_work = work;
        }
        (cursor == finish).then_some(ranges)
    }
}

fn variable_profiles<'a>(meta: &[u8], data: &'a [u8]) -> BTreeMap<(u32, u16), &'a [u8]> {
    let count = u32_usize(meta, 8).unwrap_or(0);
    meta.get(24..)
        .unwrap_or_default()
        .as_chunks::<12>()
        .0
        .iter()
        .take(count)
        .filter_map(|row| {
            let key = u16_at(row, 8)?;
            if !matches!(key, 49 | 50) {
                return None;
            }
            let at = u32_usize(row, 4)?;
            let size = u32_usize(data, at)?;
            let blob_start = at.checked_add(4)?;
            let blob_end = blob_start.checked_add(size)?;
            let blob = data.get(blob_start..blob_end)?;
            Some(((u32_at(row, 0)?, key), blob))
        })
        .collect()
}

fn append_assignments(
    tasks: &mut BTreeMap<u32, Task>,
    meta: &[u8],
    data: &[u8],
    vm: &[u8],
    vd: &[u8],
) {
    let profiles = variable_profiles(vm, vd);
    let offsets = fixed_offsets(meta, 34, data.len());
    for row in fixed_rows(meta, 34).filter(|row| row[0] == 0) {
        let Some(record) = u32_usize(row, 4).and_then(|at| fixed_record(data, &offsets, at)) else {
            continue;
        };
        let Some((id, task_uid, start, finish)) = (|| {
            Some((
                u32_at(record, 0)?,
                u32_at(record, 4)?,
                timestamp(record, 12)?,
                timestamp(record, 16)?,
            ))
        })() else {
            continue;
        };
        let Some(task) = tasks.get_mut(&task_uid) else {
            continue;
        };
        let actual_end = task
            .actual_finish
            .or(task.stop)
            .filter(|end| {
                task.actual_start
                    .is_some_and(|actual_start| actual_start < *end)
            })
            .map(|stop| stop.min(finish));
        if let Some(end) = actual_end.filter(|end| *end > start) {
            let ranges = profiles.get(&(id, 50)).and_then(|bytes| {
                (WorkProfile {
                    bytes,
                    actual: true,
                })
                .ranges(start, end)
            });
            task.parts.extend(
                ranges
                    .filter(|ranges| !ranges.is_empty())
                    .unwrap_or_else(|| vec![[start, end]]),
            );
        }
        if task.actual_finish.is_some() {
            continue;
        }
        let from = task.resume.unwrap_or(start).max(start);
        if from < finish {
            let ranges = profiles.get(&(id, 49)).and_then(|bytes| {
                (WorkProfile {
                    bytes,
                    actual: false,
                })
                .ranges(from, finish)
            });
            task.parts
                .extend(ranges.unwrap_or_else(|| vec![[from, finish]]));
        }
    }
}

fn split_parts(mut ranges: Vec<[i64; 2]>) -> Vec<[i64; 2]> {
    ranges.sort_unstable();
    let mut result: Vec<[i64; 2]> = Vec::new();
    for [start, finish] in ranges {
        if let Some(prev) = result.last_mut()
            && (start <= prev[1] || next_shift(prev[1]).0 >= start)
        {
            prev[1] = prev[1].max(finish);
        } else {
            result.push([start, finish]);
        }
    }
    if result.len() < 2 {
        return Vec::new();
    }
    result
        .into_iter()
        .map(|[s, f]| [s * 1000, f * 1000])
        .collect()
}

/// Decode unencrypted MPP14 compound documents. Dates are UTC wall-clock
/// milliseconds, with no conversion from the source's local clock.
pub fn decode_progress(bytes: &[u8]) -> io::Result<MppProgress> {
    let mut file = cfb::CompoundFile::open(Cursor::new(bytes))?;
    let root = stream(&mut file, "/Props14")?
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "missing MPP14 properties"))?;
    let base = ["/   114", "/   214", ""]
        .into_iter()
        .find(|base| file.is_storage(format!("{base}/TBkndTask")))
        .unwrap_or("");
    let props = stream(&mut file, &format!("{base}/Props"))?.unwrap_or_default();
    let prop = |key| property(&props, key).or_else(|| property(&root, key));
    let status_date = prop(STATUS_DATE)
        .and_then(|buf| timestamp(buf, 0))
        .map(|time| time * 1000);
    let mut read_table = |table, stream_name| {
        stream(&mut file, &format!("{base}/{table}/{stream_name}")).map(Option::unwrap_or_default)
    };
    let task_meta = read_table("TBkndTask", "FixedMeta")?;
    let task_data = read_table("TBkndTask", "FixedData")?;
    let mut tasks = read_tasks(
        &task_meta,
        &task_data,
        prop(131_092).or_else(|| prop(50_331_668)),
    );
    if prop(MINUTES_PER_DAY)
        .and_then(|buf| u32_at(buf, 0))
        .unwrap_or(480)
        == 480
    {
        append_assignments(
            &mut tasks,
            &read_table("TBkndAssn", "FixedMeta")?,
            &read_table("TBkndAssn", "FixedData")?,
            &read_table("TBkndAssn", "VarMeta")?,
            &read_table("TBkndAssn", "Var2Data")?,
        );
    }
    let tasks = tasks
        .into_iter()
        .filter_map(|(id, task)| {
            let stop = task.stop.map(|time| time * 1000);
            let resume = task.resume.map(|time| time * 1000);
            let split_parts = split_parts(task.parts);
            (stop.is_some() || resume.is_some() || !split_parts.is_empty()).then_some((
                id,
                MppTaskProgress {
                    stop,
                    resume,
                    split_parts,
                },
            ))
        })
        .collect();
    Ok(MppProgress { status_date, tasks })
}

#[cfg(test)]
#[path = "mpp_tests.rs"]
mod tests;
