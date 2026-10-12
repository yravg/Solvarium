// F74 users table (W-66): an editable field. Logic: logic/access.js setUserField.
import React from 'react';

/** a text field that commits on blur (one version / audit row per edit, not per key); a refused value goes back to the stored one */
export function Fld({ value, commit, disabled, label, testid, width = 110, placeholder = '-' }) {
  return <input type="text" key={value} defaultValue={value || ''} placeholder={placeholder} disabled={disabled} aria-label={label} style={{ width }} data-testid={testid}
    onBlur={e => { if (e.target.value.trim() !== (value || '') && commit(e.target.value) === false) e.target.value = value || ''; }} />;
}
