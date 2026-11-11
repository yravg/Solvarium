# Tutorials: the 100 real-user workflows as scripts

Source of the workflows: `docs/requirements/workflows-100.prd.md` (ranking) and `docs/requirements/workflows-100/<CLUSTER>.md` (steps per workflow).
One manifest drives three things:

1. `app/scripts/record-tutorials.mjs`: real-app tutorial videos (Playwright, captions), each run doubles as an end-to-end check of the workflow.
2. The in-app Tutorials gallery (`app/src/tutorials/`): a stageshow animation per workflow and a "Try it" button.
3. `app/scripts/test-tutorial-manifest.mjs`: the manifest stays complete (100 entries, ids match the PRD ranking, every sample file exists).

## Files

- `app/src/tutorials/workflows/<CLUSTER>.json`, CLUSTER in PLAN, UPDATE, CONTROL, CLAIMS, WORK: an array of entries.
- Sample inputs: `app/public/samples/tutorials/<cluster>/...`, synthetic only (no client codes, names or files), made by `app/scripts/tutorials/make-samples-<cluster>.mjs` (deterministic, rerunnable).

## Entry

```json
{
  "rank": 1,
  "id": "UPDATE-02",
  "tier": "Top 5",
  "title": "Weekly progress from the site Excel sheet",
  "persona": "site planner / planning engineer",
  "summary": "One sentence: what the user gets at the end.",
  "project": "construction",
  "files": ["samples/tutorials/update/update-02-progress.csv"],
  "prompt": "Update progress from this sheet",
  "outcome": "proposal",
  "steps": [
    { "do": "home", "caption": "Start on Home" },
    { "do": "project", "name": "construction", "caption": "Open the construction demo" },
    { "do": "drop", "files": ["samples/tutorials/update/update-02-progress.csv"], "caption": "Drop the site progress sheet" },
    { "do": "type", "text": "Update progress from this sheet", "caption": "Ask in plain words" },
    { "do": "send" },
    { "do": "wait", "match": "progress|% complete", "timeout": 30000, "caption": "Solvarium reads the sheet and proposes the progress" },
    { "do": "click", "target": "accept", "caption": "Accept writes it as one undo step" }
  ],
  "expect": ["progress"],
  "stage": { "file": "site-progress.csv", "question": "Update progress from this sheet", "answer": "42 activities progressed", "payoff": "Accepted, one undo step" },
  "status": "works"
}
```

- `project`: `construction` (built-in construction demo), `road` (1km road demo), `none` (blank Home), or `file` (the first dropped file is the schedule).
- `outcome`: `answer` (a reply with numbers and sources), `proposal` (Accept / Reject), `draft` (an editable draft), `window` (a feature window opens).
- Step `do`: `home`, `project` (name), `drop` (files, paths relative to `app/public`), `type` (text), `send`, `wait` (`match` = case-insensitive regex on the newest reply, `timeout` ms), `click` (`target` = `accept`, `reject`, or a `data-testid`), `open` (`hash`, e.g. `#tab=gantt`), `note` (caption only, a pause).
- `expect`: case-insensitive regexes that the final reply must all match. Keep them about the substance (a number, a word the answer must carry), not exact phrasing.
- `stage`: the 3-4 real strings the animation shows (file chip, question, answer headline, payoff); everything else in the animation is filler.
- `status`: `works`, `partial` (the chat gives the truthful working path; say why in `note`), or `missing`.
- `note` (optional): why partial.
- Prompts: prefer the phrasings the WF-T suites already prove (`test:claims-chat`, `test:review-update`, `test:progress-sources`, `test:cost-control`, `test:control-kpis`, `test:forensic-chat`, `test:plan-chat`, `test:files-chat`, `test:wf-people`, `test:context-files`, `test:drafts`, `test:cost-actuals`, `test:activity-list`, `test:delay-events`).
