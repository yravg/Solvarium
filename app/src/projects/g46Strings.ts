// G46 strings. en.js and id.js are claimed, so this screen adds its own en + id rows.
import { addStrings } from '../i18n/index.js';

export const G46_STRINGS: Record<'en' | 'id', Record<string, string>> = {
  en: {
    'projects.support_allow': 'Allow support staff to open this project',
    'projects.support_owner_only': 'Only the project owner or an admin can change this.',
    'ws.rvux.shelf_trial': 'Trial projects',
    'projects.trial_lead': 'Sample projects you can open during the free trial.',
    'projects.trial_empty_hd': 'No trial projects',
    'projects.trial_empty': 'Nothing is on this shelf yet. The shelf is hidden once the free trial ends.',
    'ws.dv.ex_export_p6': 'Export to P6',
  },
  id: {
    'projects.support_allow': 'Izinkan staf dukungan membuka proyek ini',
    'projects.support_owner_only': 'Hanya pemilik proyek atau admin yang dapat mengubah ini.',
    'ws.rvux.shelf_trial': 'Proyek uji coba',
    'projects.trial_lead': 'Proyek contoh yang dapat Anda buka selama uji coba gratis.',
    'projects.trial_empty_hd': 'Tidak ada proyek uji coba',
    'projects.trial_empty': 'Rak ini masih kosong. Rak disembunyikan setelah uji coba gratis berakhir.',
    'ws.dv.ex_export_p6': 'Ekspor ke P6',
  },
};
addStrings(G46_STRINGS);
