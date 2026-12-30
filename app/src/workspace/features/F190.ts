// F190 New schedule: question wizard and file drop-in that build a calculated, checked schedule and open it as a new project
// (docs/requirements/new-schedule.prd.md). Logic: analysis/newschedule/, workspace/logic/newScheduleUi.js.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F190', name: 'New schedule', category: 'plan', needs: false,
  keywords: ['new schedule', 'new project', 'wizard', 'questions', 'drop a file', 'build schedule', 'start from file', 'template', 'jadwal baru', 'proyek baru', 'wizard jadwal'],
  stories: ['NS-S1', 'NS-S2', 'NS-S3', 'NS-S4', 'NS-S5', 'NS-S6'], size: { w: 1040, h: 720 },
  load: () => import('../windows/F190Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
