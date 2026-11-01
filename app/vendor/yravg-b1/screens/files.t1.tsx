// Files, template 1: affectUI's Files screen (classic style), ported one to one.
// The App Shell with a folder grid (tabs, sort, grid/list view, search, create folder) and file templates
// (tabs, type filter, sort, search, add template).
import { ScreenStage } from "../_affect/screen-stage";
import { useState } from "react";
import { GlassFolder } from "../_affect/glass-folder";
import { Button } from "../_affect/button";
import {
  AppShell,
  EmptyState,
  FILE_TYPE_LABELS,
  FilterButton,
  Icon,
  PlusSignIcon,
  SearchField,
  SectionHead,
  SortButton,
  Tabs,
  TemplateCard,
  ViewToggle,
  type AppShellProps,
} from "../_affect/app-shell";
import { UserMultiple02Icon, type IconSvgObject } from "../_affect/icons";

// prettier-ignore
const LockIcon: IconSvgObject = [[`path`, { d: `M12 14.5V17.5M13 14.5C13 15.0523 12.5523 15.5 12 15.5C11.4477 15.5 11 15.0523 11 14.5C11 13.9477 11.4477 13.5 12 13.5C12.5523 13.5 13 13.9477 13 14.5Z`, stroke: `currentColor`, strokeLinecap: `round`, strokeLinejoin: `round`, strokeWidth: `1.5`, key: `0` }], [`path`, { d: `M16.5 9V6.5C16.5 4.01472 14.4853 2 12 2C9.51471 2 7.49999 4.01472 7.49999 6.5V9`, stroke: `currentColor`, strokeLinecap: `round`, strokeLinejoin: `round`, strokeWidth: `1.5`, key: `1` }], [`path`, { d: `M4.2678 18.8447C4.49268 20.515 5.87612 21.8235 7.55965 21.9009C8.97627 21.966 10.4153 22 12 22C13.5847 22 15.0237 21.966 16.4403 21.9009C18.1239 21.8235 19.5073 20.515 19.7322 18.8447C19.8789 17.7547 20 16.6376 20 15.5C20 14.3624 19.8789 13.2453 19.7322 12.1553C19.5073 10.485 18.1239 9.17649 16.4403 9.09909C15.0237 9.03397 13.5847 9 12 9C10.4153 9 8.97627 9.03397 7.55965 9.09909C5.87612 9.17649 4.49268 10.485 4.2678 12.1553C4.12104 13.2453 3.99999 14.3624 3.99999 15.5C3.99999 16.6376 4.12104 17.7547 4.2678 18.8447Z`, stroke: `currentColor`, strokeLinecap: `round`, strokeLinejoin: `round`, strokeWidth: `1.5`, key: `2` }]];

const FOLDERS = [
  {
    name: `Q3 Campaign`,
    access: `Shared`,
    files: [
      { name: `Campaign-Brief`, type: `DOC`, edited: `2 hours ago` },
      { name: `Launch-Plan`, type: `PDF`, edited: `Yesterday` },
      { name: `Media-Budget`, type: `XLS`, edited: `Yesterday` },
      { name: `Ad-Copy`, type: `DOC`, edited: `3 days ago` },
      { name: `Results-Q2`, type: `XLS`, edited: `Last week` },
    ],
  },
  {
    name: `Brand assets`,
    access: `Shared`,
    files: [
      { name: `Brand-Guidelines`, type: `PDF`, edited: `4 days ago` },
      { name: `Tone-of-Voice`, type: `DOC`, edited: `Last week` },
      { name: `Logo-Usage`, type: `PDF`, edited: `2 weeks ago` },
    ],
  },
  {
    name: `Hiring`,
    access: `Private`,
    files: [
      { name: `Job-Description`, type: `DOC`, edited: `Today` },
      { name: `Candidates`, type: `XLS`, edited: `Yesterday` },
      { name: `Interview-Guide`, type: `PDF`, edited: `5 days ago` },
      { name: `Offer-Template`, type: `DOC`, edited: `Last month` },
    ],
  },
  {
    name: `Research`,
    access: `Private`,
    files: [
      { name: `Market-Study`, type: `PDF`, edited: `3 days ago` },
      { name: `Survey-Results`, type: `XLS`, edited: `Last week` },
    ],
  },
];

const TEMPLATES = [
  { name: `Design-Book`, type: `DOC`, owner: `Alex Morgan` },
  { name: `Brand-Guidelines`, type: `PDF`, owner: `Jonas Weber`, shared: true },
  { name: `Campaign-Budget`, type: `XLS`, owner: `Jonas Weber`, shared: true },
  { name: `Weekly-Report`, type: `XLS`, owner: `Alex Morgan` },
];

const FILTER_GROUPS = [
  {
    id: `type`,
    label: `Type`,
    options: [
      { id: `DOC`, label: `Document` },
      { id: `PDF`, label: `PDF` },
      { id: `XLS`, label: `Spreadsheet` },
    ],
  },
];

const byName = (e2) => (t2, n2) => (e2 === `asc` ? 1 : -1) * t2.name.localeCompare(n2.name);

const matches = (e2, t2) => e2.toLowerCase().includes(t2.trim().toLowerCase());

export function FilesScreen(props: Omit<AppShellProps, "children">) {
  let userName = props.user?.name ?? `Alex Morgan`,
    [folders, setFolders] = useState(FOLDERS),
    [access, setAccess] = useState(`All`),
    [folderSort, setFolderSort] = useState(`asc`),
    [view, setView] = useState(`grid`),
    [folderQuery, setFolderQuery] = useState(``),
    shownFolders = folders
      .filter((e3) => access === `All` || e3.access === access)
      .filter((e3) => matches(e3.name, folderQuery))
      .sort(byName(folderSort)),
    createFolder = () => {
      let e3 = new Set(folders.map((e4) => e4.name)),
        t3 = `Untitled folder`;
      for (let n3 = 2; e3.has(t3); n3++) t3 = `Untitled folder ${n3}`;
      (setFolders((e4) => [...e4, { name: t3, access: `Private`, files: [] }]), setAccess(`All`), setFolderQuery(``));
    },
    [templates, setTemplates] = useState(TEMPLATES),
    [owner, setOwner] = useState(`All`),
    [filters, setFilters] = useState({}),
    [templateSort, setTemplateSort] = useState(`asc`),
    [templateQuery, setTemplateQuery] = useState(``),
    types = filters.type ?? [],
    shownTemplates = templates
      .filter((e3) => owner === `All` || (owner === `Mine` ? e3.owner === userName : e3.owner !== userName))
      .filter((e3) => !types.length || types.includes(e3.type))
      .filter((e3) => matches(e3.name, templateQuery))
      .sort(byName(templateSort)),
    addTemplate = () => {
      let e3 = new Set(templates.map((e4) => e4.name)),
        n3 = `Untitled`;
      for (let t3 = 2; e3.has(n3); t3++) n3 = `Untitled-${t3}`;
      (setTemplates((e4) => [...e4, { name: n3, type: `DOC`, owner: userName }]),
        setOwner(`All`),
        setFilters({}),
        setTemplateQuery(``));
    };
  return (
    <AppShell active="Folders" {...props}>
      <style href="ui-screen-files" precedence="default">
        {CSS}
      </style>
      <div className="ui-as-page">
        <h1 className="ui-as-page-title">Files</h1>
        <p className="ui-as-page-sub">
          {`See files you recently used in chats and manage files saved in folders. `}
          <a href="#learn-more">Learn more</a>
        </p>
        <SectionHead
          title="Folders"
          left={<Tabs items={[`All`, `Shared`, `Private`]} value={access} onChange={setAccess} />}
          right={
            <>
              <SortButton value={folderSort} onChange={setFolderSort} />
              <ViewToggle value={view} onChange={setView} />
              <SearchField placeholder="Search folders..." width={172} value={folderQuery} onChange={setFolderQuery} />
              <Button size="sm" icon={<Icon icon={PlusSignIcon} size={15} />} onClick={createFolder}>
                Create folder
              </Button>
            </>
          }
        />
        {shownFolders.length ? (
          <div key={`${access}|${folderSort}|${view}|${folderQuery}`} className="ui-as-folders" data-view={view}>
            {shownFolders.map((t3, n3) => (
              <button
                key={t3.name}
                type="button"
                className="ui-as-folder-card ui-as-rise"
                style={{ "--i": n3 }}
                onClick={() => props.onNavigate?.(t3.name)}
              >
                <span className="ui-as-folder-card__icon">
                  <GlassFolder label="" />
                </span>
                <span className="ui-as-folder-card__text">
                  <b>{t3.name}</b>
                  <span className="ui-as-meta">
                    <Icon icon={t3.access === `Shared` ? UserMultiple02Icon : LockIcon} size={12} />
                    {t3.access}
                    {` · `}
                    {t3.files.length}
                    {` `}
                    {t3.files.length === 1 ? `file` : `files`}
                  </span>
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="ui-as-rise ui-as-files-empty">
            <EmptyState
              title="No folders found"
              text={folderQuery ? `Nothing matches “${folderQuery}”.` : `There are no ${access.toLowerCase()} folders yet.`}
            />
          </div>
        )}
        <SectionHead
          title="File templates"
          left={<Tabs items={[`All`, `Mine`, `Shared with me`]} value={owner} onChange={setOwner} />}
          right={
            <>
              <FilterButton label="Type" groups={FILTER_GROUPS} value={filters} onChange={setFilters} />
              <SortButton value={templateSort} onChange={setTemplateSort} />
              <SearchField placeholder="Search templates..." width={172} value={templateQuery} onChange={setTemplateQuery} />
              <Button size="sm" variant="secondary" icon={<Icon icon={PlusSignIcon} size={15} />} onClick={addTemplate}>
                Add template
              </Button>
            </>
          }
        />
        {shownTemplates.length ? (
          <div key={`${owner}|${types.join()}|${templateSort}|${templateQuery}`} className="ui-as-templates ui-as-file-grid">
            {shownTemplates.map((e3, t3) => (
              <div key={e3.name} className="ui-as-rise" style={{ "--i": t3 }}>
                <TemplateCard
                  file={e3}
                  meta={
                    <>
                      {FILE_TYPE_LABELS[e3.type]}
                      {` · `}
                      {e3.owner}
                      {` · `}
                      <Icon icon={e3.shared ? UserMultiple02Icon : LockIcon} size={12} />
                      {` `}
                      {e3.shared ? `Shared` : `Private`}
                    </>
                  }
                />
              </div>
            ))}
          </div>
        ) : (
          <div className="ui-as-rise ui-as-files-empty">
            <EmptyState title="No templates found" text="Try another tab, type or search." />
          </div>
        )}
      </div>
    </AppShell>
  );
}

const CSS = `.ui-as-folders{display: grid;grid-template-columns: repeat(4, minmax(0, 1fr));gap: 11px;margin-top: 16px}.ui-as-folder-card{display: flex;align-items: center;gap: 12px;height: 59px;padding: 0 14px 0 12px;border-radius: 12px;background: var(--card);box-shadow: 0 0 0 1px var(--line), var(--shadow);text-decoration: none;transition: box-shadow 160ms ease}.ui-as-folder-card:hover{box-shadow: 0 0 0 1px var(--line-strong), 0 2px 8px rgba(0, 0, 0, 0.05)}.ui-as-folder-card__text{display: grid;gap: 2px;min-width: 0}.ui-as-folder-card__text b{overflow: hidden;font-size: 13.5px;line-height: 18px;font-weight: 500;color: var(--ink);white-space: nowrap;text-overflow: ellipsis}.ui-as-templates{display: flex;flex-wrap: wrap;gap: 12px;margin-top: 16px}.ui-as-files-empty{margin-top: 16px}.ui-as-folders[data-view="list"]{grid-template-columns: minmax(0, 1fr);gap: 6px}.ui-as-folders[data-view="list"] .ui-as-folder-card{height: 52px}@container ui-as-main (max-width: 760px){.ui-as-folders{grid-template-columns: repeat(2, minmax(0, 1fr))}}@container ui-as-main (max-width: 760px){.ui-as-folder-card{text-align: left}.ui-as-folder-card__text{flex: 1}}@container ui-as-main (max-width: 480px){.ui-as-folders{grid-template-columns: minmax(0, 1fr);gap: 8px}}`;

export function Demo() {
  return (
    <ScreenStage>
      <FilesScreen />
    </ScreenStage>
  );
}

export { CSS as FILES_CSS };
