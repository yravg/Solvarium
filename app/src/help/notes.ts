// The release list of the app: one file per release in app/release-notes, then the releases CHANGELOG.md still holds.
import changelog from '../../../CHANGELOG.md?raw';
import { allReleases } from './releases.ts';

export interface ReleaseSection {
  title?: string;
  items: string[];
}

export interface ReleaseEntry {
  version: string;
  date?: string | null;
  intro?: string;
  sections: ReleaseSection[];
}

const files = import.meta.glob<string>('../../release-notes/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
});

export const RELEASES: ReleaseEntry[] = allReleases(Object.values(files), changelog) as ReleaseEntry[];
