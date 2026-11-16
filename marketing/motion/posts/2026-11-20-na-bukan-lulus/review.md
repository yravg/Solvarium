# Review · 2026-11-20 · N/A bukan berarti lulus

## Round 1 (fresh reviewer): RETURN

Scores: hook 7, readability 7, motion 7, composition 7, brand 7; variety 8, accuracy 9, sound 8, Indonesian 8.

### The reviewer's problems

1. **A pop on the drop (6.48-6.65 s):** "bukan lulus" showed full white for about 4 frames before "N/A", dropped, then faded back in on the hit.
2. **The only product screen was weak:** small, grey and in English, on the 1km road demo, while the count that follows is Riverside Depot's.
3. **The app sentence was cut short:** it was complete for only about 1.9 s, and the count scene floated in the top half. Text also crossfaded over text at 11.65, 17.15 and 20.1 s.
4. **No tension in the first 2 s.**
5. **Indonesian:** "N/A bukan berarti lulus", "Di Solvarium: ditandai N/A, lengkap dengan alasannya", "Jadwal sudah di-update?".
6. **Secondary text under 30 px** (card N/A badges, the sample badge).

### Round 1 changes (both frames, one source)

1. **The pop:**
   - The subline rows start hidden in CSS (opacity 0), so no frame can show them early.
   - "N/A" now springs in on the drop at 6.0 s (impact at 6.03); the rows follow at 6.17 and 6.25 on the same spring (`OM.spring(0.12)`).
   - The MP4 checked frame by frame from 5.97 to 6.55 s shows no flash.
2. **A new capture:**
   - `capture-id.mjs` (in this folder) uses the masks of `tools/capture.mjs`, plus a guard for "User You" and e-mail-like text. It ran against my own dev server on port 33142 (empty library, no P6 folder), which is stopped.
   - It captured the strict DCMA 14 on Riverside Depot with the app in Bahasa Indonesia, at deviceScaleFactor 2.
   - New files in `materials/`: `riverside-dcma14-id-checks.png` (2034 x 848, used in the film), `riverside-dcma14-id-row11.png`, `-row13.png`, `-row14.png` (2034 x 52 each) and `riverside-dcma14-id-panel.png` (2880 x 1800, full window, reference only).
   - The Indonesian UI translates the column headers ("Hasil", "Cek", "Aturan") and the score panel. It keeps the check names and the reasons in English, because they are hard-coded in `app/src/analysis/quality/dcma14.js`. So the film keeps "Missed tasks", "CPLI" and "BEI" everywhere, as the app does.
   - **In the film:** the header row ("Hasil", "Cek"), the DCMA 14 band and rows #11, #13 and #14 are laid in at 2x the capture, so the reasons render at about 50 px. #13's reason is cut at its "·" onto two lines.
   - The panel holds from 8.45 to 11.46 s (3.0 s). A teal focus box steps through the rows, and the badge reads "Proyek contoh · Riverside Depot" (34 px).
3. **The sentence and the count scene:**
   - The cards scene starts at 2.0 s (taken from the 2.0-2.45 still), so the whole film is 0.5 s earlier from there.
   - The grid hold now ends at 12.2 s, when the morph into the counts starts.
   - "Teks di aplikasi:" (36 px) and the whole app sentence enter at 12.7 s. The sentence is complete from 12.9 to 16.9 s (4.0 s); it is shown whole, not typed.
   - In 9:16 the counts are 180 px and the squares are 116 px, two rows of 7. That is the largest size that fits 864 px with the right-hand button column clear; the reviewer suggested about 130.
   - The block now runs from y 600 to 1354, centred near 980.
   - Every change of scene is a 0.12 s exit followed by a gap before the next text enters (11.58 → 11.65, 17.02 → 17.15, 19.98 → 20.1).
4. **Hook:** "N/A ≠ lulus" (80 px, the "≠" in teal) rises under the grid at 1.0 s with a pop. To fit it in the 9:16 safe zone, the tiles shrank from 196 to 184 px. It makes no claim about other tools (C18).
5. **Indonesian:** all three lines are replaced as given. POST.md captions now use "bukan berarti lulus" and "Jadwal sudah di-update?".
6. **Small text:** the card N/A pills are now 36 px, the badges 34 px and the labels 36 px. Nothing the film draws is under 30 px at 1080 except the huashu-motion signature, which the engine sizes.

### Checks after the changes

- **`om check`:** 0 errors on both. The 3 warnings are the hook lines' reveal masks at 0.00 s; the poster still shows nothing clipped.
- **9:16 qa:** `9x16/out/9x16-v6.mp4`, 1080 x 1920, 23.0 s, 3.1 MB:
  - ✓ no single-frame pops
  - · still 6.67–7.97, 12.93–14.83, 14.93–16.93, 18.43–19.9, 20.7–21.87 s (reading holds of 2 s or less)
  - · 6 hard cuts: 3.73, 4.53 (flips), 6.0 (the flip to ink), 8.13–8.2 (the ink lifts)
  - · motion contrast 1.85
- **4:5 qa:** `4x5/out/4x5-v6.mp4`, 1080 x 1350, 23.0 s, 3.0 MB:
  - ✓ no single-frame pops
  - · still 6.7–7.97, 13–14.83, 14.93–16.93, 18.5–19.9, 20.73–21.87 s
  - · 7 hard cuts
  - · motion contrast 1.66
- I looked at stills of every scene in both frames (0, 1.6, 4.8, 6.08, 6.4, 7.3, 9.9, 10.6, 12.0, 12.4, 14.0, 15.4, 18.6 and 22.6 s) and at the 6.0 s drop from the MP4.

## Round 2 review (PASS) and polish

Fresh reviewer, round 2: **PASS**, every axis 8 or more. The coordinator asked for five final polish items, applied to both frames from the one source and rendered as v7.

1. **Shake (6.05-6.23 s):** the impact shake now moves the slam text, not the stage. The ink ground stays put, so no paper shows at the edges. Edge scan of the v7 frames at 6.00, 6.07, 6.10, 6.13, 6.17, 6.20 and 6.30 s in both files: 0 light pixels on the 4 px border.
2. **Sound into the end card (around 20.0 s):**
   - The bed ends with `ending: 'ring'` instead of `'button'`, so it no longer stops under the logo.
   - The four scene labels that sat off the 0.5 s grid (proof 7.95, count 11.65, advice 17.15, end 20.1) now sit on it (8.0, 11.5, 17.0, 20.0); the pictures keep their times. `om sound` now reports the beat bending by 0 ms (it was up to 100 ms).
   - A soft reversed swell (`reverse`, 0.45 s, gain 0.3) fills the breath under the empty frame and lands on the end section's downbeat at 20.0 s.
   - The new section re-enters with its own kick at 20.002 s, a real attack, not a click. The chime sits at the wordmark settle, 20.25 s.
   - Measured in 10 ms windows: 19.87-19.99 s is about -24 dB (it was silence), and 20.00 s is -13 dB.
3. **Indonesian lines:**
   - "Masih jadwal awal? / N/A itu wajar"
   - "Sudah ada update progres? / Muat baseline-nya dulu"
   - CTA: "Ikuti kami: satu perbaikan jadwal setiap hari"
   - The POST.md captions match: the CTA in five captions, plus the advice lines in the LinkedIn, Instagram and Facebook captions and the native-reader list.
4. **Card flips:**
   - Perspective is now 5200 (was 1400), and the first half eases in and out over 0.16 s.
   - The focus step-up is 1.02 (was 1.035).
   - Measured card edge during the flips (2.85, 2.9, 3.65, 4.45 s), shadow included: 9:16 at least 51 px left and 123 px right; 4:5 at least 50 px each side.
5. **The sample pill:**
   - 9:16: the pill is at y 600, the panel at y 692, and the capture scale is 1.96x (reasons still about 51 px).
   - 4:5: the pill is at y 360 and the panel at y 452.
   - Measured on 9.9 and 11.2 s stills: 34 px between the headline's descenders and the pill, and 35 px between the pill and the panel, on both frames.

### Checks

- **`om check`:** 0 errors on both. The 3 warnings are the hook lines' reveal masks at 0.00 s; the poster still shows nothing clipped.
- **9:16 qa:** `9x16/out/9x16-v7.mp4`, 1080 x 1920, 23.0 s, 3.0 MB:
  - ✓ no single-frame pops
  - · still 6.67–7.97, 12.93–14.83, 14.93–16.93, 18.43–19.9, 20.7–21.87 s
  - · 4 hard cuts: 6.0 (the flip to ink) and 8.13–8.2 (the ink lifts)
  - · motion contrast 1.89
- **4:5 qa:** `4x5/out/4x5-v7.mp4`, 1080 x 1350, 23.0 s, 3.0 MB:
  - ✓ no single-frame pops
  - · still 6.7–7.97, 13–14.83, 14.93–16.93, 18.53–19.9, 20.73–21.87 s
  - · 7 hard cuts: the flips, the flip to ink, the ink lift
  - · motion contrast 1.7
- **Frames I looked at** (taken from the v7 MP4s, both frames): 5.90, 6.00, 6.07, 6.10, 6.13, 6.17, 6.20, 6.30 s; 19.90, 19.97, 20.03, 20.10, 20.17, 20.25, 20.33, 20.40 s; and the advice (18.8 s) and end card (22.5 s) with the new words.
