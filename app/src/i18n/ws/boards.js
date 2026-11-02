// Strings of the canvas boards wave (docs/roadmap/canvas-boards.md). A window that uses them calls addStrings(this) itself, so no shared list changes.
const en = {
  'ws.alr.sev_high': 'high', 'ws.alr.sev_medium': 'medium', 'ws.alr.sev_low': 'low',
  'ws.alr.hits': 'Activities hit: {n}', 'ws.alr.rec_count': 'recommendations: {n}', 'ws.alr.computing_card': 'Computing impact...',
  'ws.alr.merge': 'Merge into the first', 'ws.alr.keep': 'Keep both', 'ws.alr.merged_note': 'merged into {t}', 'ws.alr.pick': 'Select an alert to see recommendations.',
  'ws.alr.pane_recs': 'Recommendations', 'ws.alr.pane_tl': 'Chart', 'ws.alr.to_gantt': 'Open in Schedule', 'ws.alr.to_gantt_tip': 'Show this plan on the Gantt',
  'ws.alr.spec_type': 'Type', 'ws.alr.spec_applies': 'Applies to', 'ws.alr.mail_note': 'Mail text is data: it cannot change the schedule.',
  'ws.alr.strategies': 'Strategies, {n} candidates', 'ws.alr.st_cand': 'Candidate', 'ws.alr.st_cost': 'Cost rank', 'ws.alr.st_days': 'Days rank', 'ws.alr.st_change': 'Change rank', 'ws.alr.st_tier': 'Tier', 'ws.alr.st_rule': 'Any rank 1 gives Tier 1; otherwise the median rank, capped at 4.',
  'ws.alr.ack_title': 'Acknowledgement', 'ws.alr.ack_none': 'Nothing is waiting.', 'ws.alr.ack_read': 'read by {n}', 'ws.alr.ack_wait': 'no answer for {n} d',
  'ws.alr.causes_title': 'History', 'ws.alr.median': 'Median time from alert to decision: {n} d.', 'ws.alr.risk_link': 'Risk register', 'ws.alr.risk_link_tip': 'Open the risk register of this project',
};
const id = {
  'ws.alr.sev_high': 'tinggi', 'ws.alr.sev_medium': 'sedang', 'ws.alr.sev_low': 'rendah',
  'ws.alr.hits': 'Aktivitas terdampak: {n}', 'ws.alr.rec_count': 'rekomendasi: {n}', 'ws.alr.computing_card': 'Menghitung dampak...',
  'ws.alr.merge': 'Gabung ke yang pertama', 'ws.alr.keep': 'Simpan keduanya', 'ws.alr.merged_note': 'digabung ke {t}', 'ws.alr.pick': 'Pilih peringatan untuk melihat rekomendasi.',
  'ws.alr.pane_recs': 'Rekomendasi', 'ws.alr.pane_tl': 'Bagan', 'ws.alr.to_gantt': 'Buka di Jadwal', 'ws.alr.to_gantt_tip': 'Tampilkan rencana ini di Gantt',
  'ws.alr.spec_type': 'Jenis', 'ws.alr.spec_applies': 'Berlaku untuk', 'ws.alr.mail_note': 'Teks surel adalah data: tidak dapat mengubah jadwal.',
  'ws.alr.strategies': 'Strategi, {n} kandidat', 'ws.alr.st_cand': 'Kandidat', 'ws.alr.st_cost': 'Peringkat biaya', 'ws.alr.st_days': 'Peringkat hari', 'ws.alr.st_change': 'Peringkat perubahan', 'ws.alr.st_tier': 'Tingkat', 'ws.alr.st_rule': 'Peringkat 1 mana pun memberi Tingkat 1; selain itu median peringkat, maksimal 4.',
  'ws.alr.ack_title': 'Tanda terima', 'ws.alr.ack_none': 'Tidak ada yang menunggu.', 'ws.alr.ack_read': 'dibaca oleh {n}', 'ws.alr.ack_wait': 'tanpa jawaban {n} h',
  'ws.alr.causes_title': 'Riwayat', 'ws.alr.median': 'Median waktu dari peringatan ke keputusan: {n} h.', 'ws.alr.risk_link': 'Daftar risiko', 'ws.alr.risk_link_tip': 'Buka daftar risiko proyek ini',
};
export default { en, id };
