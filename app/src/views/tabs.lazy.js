// T-08-11: the main-area tabs a first visit does not show (Settings, Team, Simulate, How it works, Drag Lab, Data, Validation, Dashboard),
// each its own chunk loaded when the tab opens (React.lazy; App wraps them in Suspense). perf.config.mjs picks this file or
// tabs.eager.js (the same names, bundled into the entry chunk).
import { lazy } from 'react';

export const SettingsTab = lazy(() => import('./settings/SettingsTab.jsx')); // the Settings page; it absorbed the Models tab (chat-shell CH07-CH14)
export const AgentTab = lazy(() => import('./AgentTab.jsx')); // the Agent pane, rendered only while it is open
export const AgentDrawer = lazy(() => import('./AgentDrawer.jsx')); // the Skedy button and chat drawer
export const TeamTab = lazy(() => import('./TeamTab.jsx'));
export const SimulateTab = lazy(() => import('./SimulateTab.jsx'));
export const HowTab = lazy(() => import('./HowTab.jsx'));
export const DragLabTab = lazy(() => import('./DragLabTab.jsx'));
export const DataTab = lazy(() => import('./DataTab.jsx'));
export const ValidationTab = lazy(() => import('./ValidationTab.jsx'));
export const DashboardTab = lazy(() => import('./DashboardTab.jsx'));
export const ProjectsHome = lazy(() => import('../projects/ProjectsHome.jsx')); // the landing screen; lazy keeps the vendored Files pieces out of the entry
