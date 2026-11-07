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

export default {
  en: { 'import-xer': enXer, 'import-spider': enSpider, 'import-excel': enExcel, 'airl-search': enAirl, dcma: enDcma, 'agent-templates': enAgent, layouts: enLayouts, 'p6-layout': enPlf },
  id: { 'import-xer': idXer, 'import-spider': idSpider, 'import-excel': idExcel, 'airl-search': idAirl, dcma: idDcma, 'agent-templates': idAgent, layouts: idLayouts, 'p6-layout': idPlf },
};
