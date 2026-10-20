# Solvarium report standard v1.0 (row 12, boards 56-60)

One report standard for every vessel type. Each vessel uses the same DPR core.
The vessel type adds only a profile block in section 5. The add-in writes the
standard as the read-only workbook `Solvarium_Report_Standard_v1.0.xlsx` with
sheets DPR core, Codes, DSV, HLV, PLV, MOM, POB and Rules. You open it from
Templates > Standards. Templates > New book writes the files for a new project.

All names below are synthetic: Operator B, Contractor A, DSV Petrel,
DSV Shearwater, HLV Aurora, PLB Kestrel, PLB Heron, Condor, CSV Meridian and
AHT Tern.

## 1. Record, cut-off and report day (XLG-141)

- There is one record per vessel per cut-off.
- The cut-off is 06:00 LT. Each record stores its time zone. The project
  default is UTC+07:00.
- A report day runs from 06:00 on the previous day to 06:00 on the cut-off
  day. For example, DSV Petrel DPR-0113 covers 13 Feb 06:00 - 14 Feb 06:00.
- POB, ROB and gas are snapshots taken at the cut-off.
- Issue the DPR by 12:00 on the cut-off day. The Operator signs it by 18:00
  on the next day.
- The report number is the campaign day, set automatically. Solvarium flags
  gaps and duplicates.
- The MOM number is the DPR number of the same cut-off.

## 2. File name (XLG-141)

`<PRJ>-<VSL>_<DOC>_<YYMMDD>_R<n>` where YYMMDD is the cut-off date.

- `P1-DSV_Petrel_DPR-0113_260214_R0.xlsx`
- `P1-DSV_Petrel_MOM-0113_260214_R0.docx`
- `P1-HLV_Aurora_2WLA_260201_R1.xlsm`

Solvarium refuses these names: browser copies such as `(23)`, `_signed`,
`_REV1` and personal initials.

## 3. Revision and sign-off (XLG-142)

- R0 is the first issue at the cut-off.
- R1 and later revisions need a reason and the list of changed sections.
  Solvarium blocks a reissue that changes nothing.
- A signed revision is locked. Older revisions stay read-only and are marked
  superseded.
- A revision of day N re-totals day N+1 and every later day.
- Three roles sign:
  - prepared: the Contractor A planner
  - reviewed: the OIM or OCM
  - acknowledged: the Operator B representative
- Each signature records its method, digital or wet. A PAdES signature keeps
  the text layer of the PDF.

## 4. DPR core (XLG-140, board 56)

Sections:

| Sec | Name | Notes |
|---|---|---|
| 0 | Header | report no, cut-off, revision, vessel and type, mode, water depth |
| 1 | Position and weather | 4 time slots 12:00 / 18:00 / 24:00 / 06:00, position, wind, Hs, swell; Hs / wind / current limit per operation from the profile, a breach opens a WX row |
| 2 | HSE | 14 counters (today only), LTI-free days (derived), inductions and helicopter briefings, SORC (act / condition / safe, CY / CTR, cards per man-hour), drills by type with dates, PTW owner x type x state, man-hours = POB x 12 h per group, in / out 500 m, mob vs execution |
| 3 | Time log (coded) | 24.0 h per stream with no gap and no overlap; stream; activity code; activity ID; party; critical and weather-agreed flags |
| 4 | Progress | status, actual dates, weight from the template |
| 5 | Profile block | DSV, HLV or PLV (boards 57-59) |
| 6 | Downtime | derived from section 3 by class and party |
| 7 | Consumables | MGO, FW ledger: opening (= last ROB) + received - transferred - used = ROB; endurance = ROB / 7-day average use |
| 8 | Spread and movement | role, on / off hire, ETA, passage plan |
| 9 | POB snapshot | at the cut-off, from the roster |
| 10 | Movement | POB today = yesterday + in - out |
| 11 | Look-ahead | 24 h and 72 h from the schedule |
| 12 | Concerns | flag "carry to MOM" |
| 13 | Sign-off | three roles and the method |

The core has 33 fields. Previous and to-date columns are never fields:
Solvarium computes them from the day records.

## 5. Activity code tree (XLG-143)

The code is `CLASS.OP.SUB`. There is one tree for DSV, HLV and PLV. The six
classes are the charter categories. The totals below are from the DSV Petrel
log, 114 days:

| Class | Name | Hours |
|---|---|---|
| OP | Operational | 1,890 |
| WX | Weather | 312 |
| SBO | Standby (Operator) | 236 |
| SBC | Standby (Contractor) | 98 |
| BD | Breakdown | 64 |
| MD | Mob / Demob | 136 |
| | Total | 2,736 |

Examples: `OP.TIE.FLANGE`, `OP.LAY.FJC`, `OP.LIFT.SETDOWN`, `WX.HS.AGREED`,
`BD.TENS.T2`.

## 6. Extraction (XLG-144)

Each field has an extraction class:

| Class | Meaning | Core fields |
|---|---|---|
| A | read automatically | 23 |
| B | read, then a person confirms | 9 |
| C | typed | 1 |

- Read the native xlsx first, a text PDF next and OCR last. For an
  image-only scan, use its native twin when one exists. Image-only scans:
  Heron 290 (2025, native twins exist), Condor 124 (mostly MWS
  certificates), Kestrel 26.
- Solvarium never reads or stores personal identity data: names, date of
  birth, passport or ID number, client personnel ID, medical detail. The
  hidden embarkation sheet in old Kestrel DPRs is skipped.

## 7. DSV profile (XLG-145..148, board 57)

- Air diving: a dive log per dive. Each diver is shown by role ID only
  (Diver 02, Diver 03 ...). The log has depth, bottom time, decompression
  (SurD-O2) and in-water hours.
  - Example, DPR-0113: 8 dives, maximum depth 46.8 m, bottom time 226 min,
    8 SurD runs (496 min).
- Spools and tie-ins: the spool list with weights and earned progress.
  - Example: SL-01..05 weighted 92.5, earned 84.0 = 90.8 %. Forecast finish
    28 Feb 10:00.
- SIMOPS with the other vessels of the spread.
- Saturation diving variant (DSV Shearwater):
  - bell runs and storage depth (72 msw)
  - teams and their days in saturation (warning at 28 days)
  - decompression day counter
  - heliox stock in m3 and in days
  - ROV dives
- Diving gas ledger (block 5E), per mix: O2 for SurD in air diving; heliox
  2 / 5 / 13 / 20 % and O2 in SAT. Opening + received - used = remaining, days
  of cover from the 7-day use, snapshot at the cut-off. Example: O2 1,840 m3
  opening, 212 used, 1,628 left, 7.7 d.
- KPIs: dives today and to date, maximum depth, bottom time, diver hours in
  water, spool progress.

## 8. HLV profile (XLG-149..152, board 58)

- Lift register. Hook load = (dry + rigging) x DAF x (1 + contingency).
  Utilisation above 90 % is flagged. A lift cannot be set to "ready" without
  its MWS certificate of approval (CoA).
  - Example: the PB-06 topside, 3,247 t at 28 m radius, is 90.2 % of 3,600 t.
    It is flagged until its CoA is linked.
- Pile register: step status C (done) / P (in progress) / L (later) for
  upend, stab, drive, re-strike, grip and grout. Also target and true
  penetration, blows and refusal.
- Topside and hook-up checklist: steps done of steps applicable.
- Sea state and crane limits for each operation, checked against the
  forecast window.
- Weighted WBS. A platform weighs 0.25: jacket 0.194 + topside 0.056.
  - Example: project 81.2 %.
- Downtime flags on every time log row: critical / non-critical and weather
  agreed / not agreed.
- KPIs: lifts and tonnes per day, piles per day and to date, hours per pile,
  open hook-up items, crane utilisation, weighted progress, next critical
  lift.

## 9. PLV profile (XLG-153..156, board 59)

- Production per line and shift. The planner types joints only. Solvarium
  derives these values:
  - metres = joints x joint length (12.2 m, stored once per line in
    Settings)
  - KP to = KP from + metres / 1000
  - joints per hour, from productive OP.LAY hours
- Example, PLB Kestrel DPR-0057 (27 Nov 06:00 - 28 Nov 06:00), L2:
  - day shift: 41 joints, 500.2 m
  - night shift: 37 joints, 451.4 m
  - total: 78 joints, 951.6 m, KP 6.515 to 7.466
- Line quantity is versioned with a change note. For example, L2 changed
  from 1,060 to 1,057 joints. Solvarium derives balance and lay days.
- NDT and repair log: joint, method, defect, repair hours, cut-out, result.
  Repair rate = repairs / joints welded.
- Special operations: start-up, A&R, crossings, lay-down and the riser or
  spool interface.
- Anchor pattern: 8-point mooring. Anchor runs come from the time log
  (OP.ANCH).
- PLB downtime sub-codes under BD:
  - BD.ANCH anchor winch, BD.TENS tensioner, BD.AR A&R winch
  - BD.CONV conveyor, BD.WELD welding, BD.NDT crawler
  - BD.FJC coating, BD.REP weld repair
- PLB Heron: one record with two prints, the Operator layout and the coded
  table (Code > WPK > SubCode = CLASS.OP.SUB). The "Previous" value is never
  typed.
- KPIs at Kestrel campaign close (101 DPRs, 2,602 joints, 31.7 km):
  - joints per lay day L1 / L2 / L3 / L4 = 30 / 47 / 44 / 52, peak 78
  - repair rate 1.8 %
  - downtime 18.2 % of calendar hours, weather 1.6 %

## 10. MOM standard (XLG-157, board 60)

- There is one MOM per vessel per cut-off. Its number is the DPR number.
- The MOM has nine fixed items. Each item is filled from the DPR record of
  the same cut-off:
  1. HSE
  2. Weather
  3. Marine
  4. Progress
  5. QA / QC
  6. PTW
  7. Personnel
  8. Subcontractors and MWS
  9. AOB (DPR section 12 concerns)
- Each item has an action table with these columns: action ID, action,
  owner, due date, status (open / closed) and the MOM it came from.
- The owner is a role, never a name.
- An open action carries to the next MOM until someone closes it.

## 11. POB roster (XLG-158, board 60)

- Kept columns:
  - person ref (e.g. P-0412), role, company, group
  - nationality as a country code (for counts only)
  - cabin / bunk, shift, arrival and transport, planned departure
  - days on board (derived)
  - cert status (valid / expiring in 30 d / expired only)
- Never a column: name, date of birth, passport or ID number and expiry,
  client personnel ID, medical detail.
- Snapshot checks at 06:00: duplicate person ref, expired cert on board,
  POB above capacity, departure without an arrival. A failed check blocks
  the issue of the DPR. It does not block data entry.

## 12. Template builder, New book (XLG-159, board 60)

The builder has three steps: Project, Vessels, Files.

- Example project: Offshore Package 2 (P2), Operator B / Contractor A,
  UTC+07:00, cut-off 06:00, first cut-off 01 Mar 2027.
- Vessels and profiles: HLV Aurora (HLV), DSV Petrel (DSV air), PLB Kestrel
  (PLV). CSV Meridian and AHT Tern are lanes only and get no files.
- The builder writes 12 R0 files: four per vessel. Example for HLV Aurora:

  ```
  P2-HLV_Aurora_DPR-0001_270301_R0.xlsx
  P2-HLV_Aurora_MOM-0001_270301_R0.docx
  P2-HLV_Aurora_POB_270301_R0.xlsx
  P2-HLV_Aurora_BOOK_270301_R0.xlsx
  ```

- The builder never overwrites a file that exists. It never edits a signed
  report.

## 13. Open owner questions

1. Is the cut-off 06:00 for every vessel type? The PLV and HLV DPRs used
   24:00, and the PLV consumables used 12:00.
2. Which single project time zone applies? UTC+06:30 and UTC+07:00 are both
   in use.
3. Are HLV weights equal per platform, or weighted by tonnage?
4. Is the PLV repair-rate threshold contractual? A 3 % alert is proposed.
5. Does the lift register hold engineering numbers, or only references?
6. What is the maximum number of days in saturation? 28 is proposed.
7. What does the man-hour "/2" factor in the Heron coded table mean?
8. Is the signed final always a digital PAdES file, with no re-printed
   scans?
9. Does "2WLA" mean a 2-week look-ahead?
10. Is 12 h per man-day the default?
