// The release list of the app: one file per release in app/release-notes, then the releases CHANGELOG.md still holds.
import changelog from '../../../CHANGELOG.md?raw';
import { allReleases } from './releases.js';

const files = import.meta.glob('../../release-notes/*.md', { query: '?raw', import: 'default', eager: true });
export const RELEASES = allReleases(Object.values(files), changelog);
