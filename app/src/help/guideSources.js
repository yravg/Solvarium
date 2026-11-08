// Guide Markdown bundled into the app (works in the single-file build). Add a locale: a folder plus one import per guide.
import enXer from './guides/en/import-xer.md?raw';
import enSpider from './guides/en/import-spider.md?raw';
import enExcel from './guides/en/import-excel.md?raw';
import enAirl from './guides/en/airl-search.md?raw';
import enDcma from './guides/en/dcma.md?raw';
import enAgent from './guides/en/agent-templates.md?raw';
import enPlf from './guides/en/p6-layout.md?raw';
import enLayouts from './guides/en/layouts.md?raw';
import idXer from './guides/id/import-xer.md?raw';
import idSpider from './guides/id/import-spider.md?raw';
import idExcel from './guides/id/import-excel.md?raw';
import idAirl from './guides/id/airl-search.md?raw';
import idDcma from './guides/id/dcma.md?raw';
import idAgent from './guides/id/agent-templates.md?raw';
import idPlf from './guides/id/p6-layout.md?raw';
import idLayouts from './guides/id/layouts.md?raw';
import enAliceRates from './guides/en/alice-rates.md?raw';
import enAliceAccel from './guides/en/alice-acceleration.md?raw';
import enAliceImport from './guides/en/alice-import-quality.md?raw';
import enAliceOt from './guides/en/alice-overtime.md?raw';
import enAliceExport from './guides/en/alice-export.md?raw';
import enAliceCash from './guides/en/alice-cash-resources.md?raw';
import enAliceUses from './guides/en/alice-use-cases.md?raw';
import enIt from './guides/en/it-requirements.md?raw';
import enTilos from './guides/en/tilos-handoff.md?raw';
import idAliceRates from './guides/id/alice-rates.md?raw';
import idAliceAccel from './guides/id/alice-acceleration.md?raw';
import idAliceImport from './guides/id/alice-import-quality.md?raw';
import idAliceOt from './guides/id/alice-overtime.md?raw';
import idAliceExport from './guides/id/alice-export.md?raw';
import idAliceCash from './guides/id/alice-cash-resources.md?raw';
import idAliceUses from './guides/id/alice-use-cases.md?raw';
import idIt from './guides/id/it-requirements.md?raw';
import idTilos from './guides/id/tilos-handoff.md?raw';

export default {
  en: { 'import-xer': enXer, 'import-spider': enSpider, 'import-excel': enExcel, 'airl-search': enAirl, dcma: enDcma, 'agent-templates': enAgent, layouts: enLayouts, 'p6-layout': enPlf, 'alice-rates': enAliceRates, 'alice-acceleration': enAliceAccel, 'alice-import-quality': enAliceImport, 'alice-overtime': enAliceOt, 'alice-export': enAliceExport, 'alice-cash-resources': enAliceCash, 'alice-use-cases': enAliceUses, 'it-requirements': enIt, 'tilos-handoff': enTilos },
  id: { 'import-xer': idXer, 'import-spider': idSpider, 'import-excel': idExcel, 'airl-search': idAirl, dcma: idDcma, 'agent-templates': idAgent, layouts: idLayouts, 'p6-layout': idPlf, 'alice-rates': idAliceRates, 'alice-acceleration': idAliceAccel, 'alice-import-quality': idAliceImport, 'alice-overtime': idAliceOt, 'alice-export': idAliceExport, 'alice-cash-resources': idAliceCash, 'alice-use-cases': idAliceUses, 'it-requirements': idIt, 'tilos-handoff': idTilos },
};
