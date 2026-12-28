// Resource loading level (G38, R-12). en.js and id.js are claimed elsewhere, so Validation adds its own rows.
import { addStrings } from '../../../i18n/index.js';

const STRINGS: Record<'en' | 'id', Record<string, string>> = {
  en: {
    'quality.res_level_title': 'Resource loading',
    'quality.res_level_value': '{level} · L1 {l1} · L2 {l2} · L3 {l3} · L4 {l4}',
    'quality.res_level_hint_L1': 'No activity has a resource. Assign one, even a placeholder trade, to reach level 2.',
    'quality.res_level_hint_L2': 'Replace each placeholder with a named trade, or use the same trade on every activity of a work package, to reach level 3.',
    'quality.res_level_hint_L3': 'Enter budgeted labour units on each assignment to reach level 4.',
    'quality.res_level_hint_L4': 'Assignments carry budgeted labour units.',
  },
  id: {
    'quality.res_level_title': 'Pemuatan sumber daya',
    'quality.res_level_value': '{level} · L1 {l1} · L2 {l2} · L3 {l3} · L4 {l4}',
    'quality.res_level_hint_L1': 'Tidak ada aktivitas yang punya sumber daya. Tugaskan satu, meski tenaga pengganti, untuk mencapai tingkat 2.',
    'quality.res_level_hint_L2': 'Ganti setiap tenaga pengganti dengan tenaga bernama, atau pakai tenaga yang sama pada setiap aktivitas satu paket kerja, untuk mencapai tingkat 3.',
    'quality.res_level_hint_L3': 'Isi unit tenaga teranggarkan pada setiap penugasan untuk mencapai tingkat 4.',
    'quality.res_level_hint_L4': 'Penugasan sudah memuat unit tenaga teranggarkan.',
  },
};

addStrings(STRINGS);
