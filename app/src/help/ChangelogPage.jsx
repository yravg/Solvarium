import React from 'react';
import { tr } from '../i18n/index.js';
import { APP_VERSION } from '../version.js';
import ReleaseNotes from './ReleaseNotes.jsx';
import { RELEASES } from './notes.js';

// /changelog: the release list as a page, open without a sign-in, like the login page.
export default function ChangelogPage() {
  return (
    <div className="rn-page" data-testid="changelog-page">
      <main>
        <h1>{tr('help.changelog')}</h1>
        <p style={{ margin: '0 0 20px', fontSize: 13 }}><a href="/">{tr('help.open_app')}</a></p>
        <ReleaseNotes releases={RELEASES} version={APP_VERSION} />
      </main>
    </div>
  );
}
