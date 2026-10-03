import { defineFeature } from '../registry.js';

// U10 Cleaner header: grouped navigation (six groups, breadcrumb, More menu at narrow widths), a one-line KPI strip, comfortable or compact
// density, search and the project switcher kept in the header row. The header itself is part of the layout (views/Header.jsx,
// workspace/shell/HeaderNav.jsx); opening this entry shows the Layout options (navigation, density, KPI strip, the mapping table).
export default defineFeature({
  id: 'U10', name: 'Header layout', category: 'workspace',
  keywords: ['header', 'navigation', 'groups', 'tabs', 'breadcrumb', 'density', 'compact', 'kpi', 'one line', 'layout options', 'more menu'],
  stories: ['SP-UX-10-01', 'SP-UX-10-02', 'SP-UX-10-03', 'SP-UX-10-04', 'SP-UX-10-05', 'SP-UX-10-06'],
  icon: 'dens',
  open: (api) => api.app.setState({ menu: 'layout' }),
});
