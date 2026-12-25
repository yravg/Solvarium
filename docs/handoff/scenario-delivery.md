# Scenario presentations and verified replay (T-25-02)

## Planner path

1. In Scenarios (F80), choose **Presentation** beside a saved scenario. Use the toolbar to present the selection, or all saved scenarios if there is no selection. This also covers scenarios saved from chat, weather, proposals, change review and the strategy generator. In the [What-if lab](whatif-file.md) present the current trial, a kept case, or all kept cases from Compare. Resolve conflicts and review the assumptions for each trial first.
2. Inspect the slide selector and speaker notes. Download **HTML** to present offline, **PDF** to print, **Brief** for the text, or **Save full pack** for the private replay copy. Existing specialised exports are still available. The HTML works offline with arrows, touch, a slide picker, F for fullscreen, R to replay, N for notes and E to annotate a separate copy. The edited notes are not part of the original verified files.
3. Retain the unmodified ZIP. In **What-if lab > Rebuild pack** choose that ZIP or its exact `case.json`. No open project or account is needed. The viewer recalculates the inputs and regenerates the files. It offers downloads only when their bytes match. A lab case can also be resumed without writing to the original file. Reopening a plan file alone is not a replay of its levelling order.
4. Share the presentation or PDF after checking the content. In a comparison, each numbered folder has a separate deck, PDF and brief for that option against the reference. The top level compares the entire selection. Speaker notes are embedded in the HTML. Keep the ZIP and JSON private: the case can include schedules, costs, risk configuration, source exchange data and the complete original workbook, including hidden tabs and macros. Do not open untrusted attachments. SHA-256 checks for changes, not authorship or approval.

## Integration contract

`views/whatif/Delivery.jsx` is the shared entry point, not another export implementation. New scenario pages must supply the displayed plan and the reference, common date origin, name and reproducible inputs through `deliverySources.js` or a specialised adapter. Preserve the shown S/F vectors and the actual engine. Reject unknown inputs or a different date grid rather than silently changing methods. The file lab, F80, F152/153/154, F60/F98, F192, F219, Simple comparison, scenario board, Explore, risk scenarios and time-cost scenarios use the same package format.

`io/scenarioDelivery/` takes immutable snapshots, restores calendars, solves CPM, early dates, AIRL order or supported Spider RSC, and checks saved placements. A solution is replayed from its selected model and order, not by rerunning a stochastic search. Saved Monte Carlo runs require the original revision for first export and must match all 21 finish and optional cost curve values on rerun; the pack then holds the run inputs. Crash comparisons replay recorded steps and compare costs before generating files. Slides separate watched dates from overall completion; the completion chart counts activities, not earned value.

`Solvarium.review/1` and `day-grid/1` identify the contract. `case.json` contains the canonical input, captured glyph masks for non-Western PDF text, expected file hashes and a payload checksum. `manifest.json` lists file sizes and SHA-256 digests including the case itself. Sorted keys, fixed timestamps and portable encoders eliminate wall-clock, locale and native-engine variation on replay. Preserve the corresponding renderer and solver for historical cases or introduce an explicit version boundary; never bless new hashes on mismatch. Keep the build revision with archived deliverables. The ZIP itself is compared too: repacking it is not byte-identical. A trusted original case file can regenerate a lost ZIP.

`dates.xlsx` is the activity register with comparison and checks sheets. Each case has a verified SLV and a day-grid XER, not a guarantee of identical third-party rescheduling. Only a supported source Gantt produces an additional verified original-layout copy. A failed layout check stops the pack, not a fallback workbook. Select at most 24 cases per package (12 kept in the lab), at most 96 MiB for the case or ZIP, and 50 MiB for a source workbook. Large models and simulations have separate resource bounds. A successful replay establishes reproducibility, not the correctness of a field assumption or approval of a change.

## Verification

Node 24 in `app`: run `npm run test:scenario-delivery`, then `npm run build` and `npm run test:scenario-delivery-ui`. The latter uses only built assets and a synthetic daily Gantt. It checks the standalone downloads against the ZIP, cross-runtime replay with captured lettering, tamper refusal, resume, five screen sizes, annotated notes, printed page count and zero external requests. Set `WHATIF_PROOF` to an existing scratch directory for screenshots. For F80 use `UI_URL` pointing to a local dev server and `npm run test:ws-pls-ui`. Keep project inputs and generated packs outside Git.

## Hosted slide links

Presentation > Share presentation starts in company mode, with no domain inferred from a personal login. Remember domain saves the chosen company on this browser for this user and organization only. Enter a company domain (not a full address), or deliberately choose Anyone with the link. The audience does not bypass network restrictions: a tailnet URL still requires tailnet access. For external use, run the accounts stack on public HTTPS with outbound mail and the intended registration policy. Never publish the replay ZIP or a workbook as a substitute. The owner can copy or revoke their links under My active links. Expiry is seven days. Revocation stops new reads, not copies already saved by recipients.

The hosted viewer at `/review.html#<id>` reads only slide drawing items and titles; notes, inputs and attachments are excluded by the publisher. Check the visible content before publishing. The API validates access on every read. An exact work domain requires a session verified by email code, sign-in link or explicitly verified Google email, not a password alone. Migration 050 is shared by both servers. Limits: 100 slides, 2 MiB per presentation, 50 active links per owner, 128 MiB total. The offline viewer does not publish.

QA: use Node 24, `node app/scripts/test-review-links-node.mjs` and `cargo test -p solvarium-server --lib` under engine-rs. For the browser test, run the Node script with `--serve 33994` (isolated in-memory fixture only), point Vite's SOLV_API_URL at that fixture, then run `REVIEW_FIXTURE=http://127.0.0.1:<vite-port> node app/scripts/test-review-links-ui.mjs`.

The sharing control checks `/api/auth/config` before creation. If neither mail nor Google sign-in is enabled, work links are unavailable; the selection never falls back to public. On Google-only hosts, sign in first and reopen the original link.

### Presentation styles

In Presentation, select Original, Classic (formal), Modern (briefings), Minimal (low ink) or Midnight (dark rooms). “Remember on this browser” is opt-in for new decks. Replay always starts in the recorded style. Changing a replay creates a separate copy. Only the selected appearance travels with the published slides. Recipients can switch styles locally and choose “As shared” to reset.

`app/public/assets/reviewThemes.js` maps drawing roles for the app and public reader. The optional pack template is checksummed but is not a schedule input. Keep the Original path byte-compatible. Run `test:scenario-delivery`, the built-app `scripts/test-scenario-delivery-ui.mjs` and the isolated `scripts/test-review-links-ui.mjs` when changing it.

For the versioned token contract, agent prompt, JSON fixture and deterministic report/slide generator, see [Planner review v1](../design/planner-review/README.md). The A3 register and tokens are private downloads, not part of the link payload. Older archives without `layout` use the legacy renderer.
