// Extensions (PLG, PRD docs/plans/extensions-community.prd.md): the plain-language scope text of the install dialog (plugins/schema.js scopeText)
// and the extension window strings. [en, id] pairs so the two tables cannot drift. Lazy: loaded with the feature-window strings.
const S = {
  'ws.plg.sc_project_read': ['See the open project: its name, versions and properties.', 'Melihat proyek yang terbuka: nama, versi, dan propertinya.'],
  'ws.plg.sc_schedule_read': ['Read the schedule: activities, links, resources, calendars, codes, user fields, dates and float.', 'Membaca jadwal: aktivitas, tautan, sumber daya, kalender, kode, kolom pengguna, tanggal, dan float.'],
  'ws.plg.sc_reports_read': ['Read and open the reports of the Reports menu.', 'Membaca dan membuka laporan di menu Laporan.'],
  'ws.plg.sc_ui_dialogs': ['Show messages, ask questions and open windows.', 'Menampilkan pesan, mengajukan pertanyaan, dan membuka jendela.'],
  'ws.plg.sc_ui_views': ['Change the Gantt layout and filters.', 'Mengubah tata letak dan filter Gantt.'],
  'ws.plg.sc_agent_ask': ['Ask the scheduling agent questions. It answers; it never edits.', 'Bertanya kepada agen penjadwalan. Agen menjawab; tidak pernah mengubah.'],
  'ws.plg.sc_storage_device': ['Keep its own settings on this computer.', 'Menyimpan pengaturannya sendiri di komputer ini.'],
  'ws.plg.sc_storage_user': ['Keep its own settings for your account.', 'Menyimpan pengaturannya sendiri untuk akun Anda.'],
  'ws.plg.sc_storage_org': ['Keep its own data shared by your organisation.', 'Menyimpan datanya sendiri yang dibagikan dalam organisasi Anda.'],
  'ws.plg.sc_storage_project': ['Keep its own data in the project, saved with every version.', 'Menyimpan datanya sendiri di proyek, tersimpan bersama setiap versi.'],
  'ws.plg.sc_schedule_propose': ['Propose schedule changes. Nothing changes until you accept.', 'Mengusulkan perubahan jadwal. Tidak ada yang berubah sampai Anda menerima.'],
  'ws.plg.sc_engine_run': ['Run the CPM, levelling, drag, risk and health checks on a copy of the schedule.', 'Menjalankan CPM, perataan, drag, risiko, dan pemeriksaan kesehatan pada salinan jadwal.'],
  'ws.plg.sc_schedule_write': ['Change the schedule. Every change is one undo step.', 'Mengubah jadwal. Setiap perubahan adalah satu langkah urungkan.'],
  'ws.plg.sc_calendars_write': ['Change calendars and holidays.', 'Mengubah kalender dan hari libur.'],
  'ws.plg.sc_resources_write': ['Change resources and their demands.', 'Mengubah sumber daya dan kebutuhannya.'],
  'ws.plg.sc_reports_write': ['Add report layouts to the project.', 'Menambahkan tata letak laporan ke proyek.'],
  'ws.plg.sc_files_export': ['Save files on your computer when you click.', 'Menyimpan berkas di komputer Anda saat Anda mengeklik.'],
  'ws.plg.sc_files_import': ['Read a file you pick.', 'Membaca berkas yang Anda pilih.'],
  'ws.plg.sc_community_compose': ['Open the Community composer with a prefilled post. You preview and send it.', 'Membuka penyusun Komunitas dengan kiriman terisi. Anda meninjau dan mengirimnya.'],
  // the extension window (workspace/windows/XFrameWindow.jsx)
  'ws.plg.frame_title': ['Extension {name}', 'Ekstensi {name}'],
  'ws.plg.frame_left': ['This extension window tried to open another page, so it was closed.', 'Jendela ekstensi ini mencoba membuka halaman lain, jadi jendelanya ditutup.'],
  'ws.plg.frame_missing': ['This extension window is not installed any more.', 'Jendela ekstensi ini sudah tidak terpasang.'],
};
export default { en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) };
