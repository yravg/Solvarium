// Filter Menu, template 1: affectUI's Filter Menu (clean style) with the site's demo.
// The component matches the vendored one, so it is re-exported; Demo is the site's preview: deal filters
// with one stage, one deal size and one region picked.
import { FilterMenu, type FilterGroup } from "../../affect/vendor/components/filter-menu-clean";

export * from "../../affect/vendor/components/filter-menu-clean";

const DEMO_CSS = `.filter-menu-demo{grid-template-columns:minmax(0,1fr);place-items:center;width:100%;display:grid}`;

const GROUPS: FilterGroup[] = [
  {
    id: "stage",
    label: "Stage",
    options: [
      { id: "new", label: "New lead" },
      { id: "qualified", label: "Qualified" },
      { id: "proposal", label: "Proposal sent" },
      { id: "negotiation", label: "Negotiation" },
    ],
  },
  {
    id: "value",
    label: "Deal size",
    chipPrefix: "Deal: ",
    options: [
      { id: "s", label: "Under $5k" },
      { id: "m", label: "$5k–20k" },
      { id: "l", label: "$20k–50k" },
      { id: "xl", label: "Over $50k" },
    ],
  },
  {
    id: "region",
    label: "Region",
    options: [
      { id: "dach", label: "DACH" },
      { id: "nordics", label: "Nordics" },
      { id: "uk", label: "UK & Ireland" },
      { id: "na", label: "North America" },
      { id: "apac", label: "APAC" },
    ],
  },
];

function DemoBody() {
  return (
    <div className="filter-menu-demo">
      <style href="filter-menu-t1-demo" precedence="default">
        {DEMO_CSS}
      </style>
      <FilterMenu groups={GROUPS} defaultValue={{ stage: ["qualified"], value: ["m"], region: ["dach"] }} />
    </div>
  );
}

// affectUI's item-page stage rules for this demo; the preview's <html> carries class "stage" there too.
const STAGE_CSS_SITE = `.stage .filter-menu-demo .ui-fmc{zoom:1.1;width:400px;max-width:100%}`;

export function Demo() {
  return (
    <>
      <style href="t1-stage-filter-menu" precedence="default">{STAGE_CSS_SITE}</style>
      <DemoBody />
    </>
  );
}
