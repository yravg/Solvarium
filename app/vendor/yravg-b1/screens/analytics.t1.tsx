// Analytics, template 1: affectUI's Analytics screen (demo-DL4Qcvjr.js), ported one to one.
// A Revenue dashboard inside the App Shell: stat cards, channel and session charts, a breakdown with sparklines,
// top products and a period picker that rescales every number.
import { ScreenStage } from "../_affect/screen-stage";
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AppShell, Icon, SelectMenu, useToast, type AppShellProps, type NavGroup, type NavItem } from "../_affect/app-shell";
import { Button } from "../_affect/button";
import { KpiChart, type KpiSeries } from "../_affect/kpi-chart";
import {
  Analytics01Icon,
  Calendar03Icon,
  Download04Icon,
  Home01Icon,
  RepeatIcon,
  ShoppingBag01Icon,
  UserMultipleIcon,
  type IconSvgObject,
} from "../_affect/icons";

// prettier-ignore
const InvoiceIcon: IconSvgObject = [[`path`, { d: `M4 18.6458V8.05426C4 5.20025 4 3.77325 4.87868 2.88663C5.75736 2 7.17157 2 10 2H14C16.8284 2 18.2426 2 19.1213 2.88663C20 3.77325 20 5.20025 20 8.05426V18.6458C20 20.1575 20 20.9133 19.538 21.2108C18.7831 21.6971 17.6161 20.6774 17.0291 20.3073C16.5441 20.0014 16.3017 19.8485 16.0325 19.8397C15.7417 19.8301 15.4949 19.9768 14.9709 20.3073L13.06 21.5124C12.5445 21.8374 12.2868 22 12 22C11.7132 22 11.4555 21.8374 10.94 21.5124L9.02913 20.3073C8.54415 20.0014 8.30166 19.8485 8.03253 19.8397C7.74172 19.8301 7.49493 19.9768 6.97087 20.3073C6.38395 20.6774 5.21687 21.6971 4.46195 21.2108C4 20.9133 4 20.1575 4 18.6458Z`, stroke: `currentColor`, strokeLinecap: `round`, strokeLinejoin: `round`, strokeWidth: `1.5`, key: `0` }], [`path`, { d: `M11 11H8`, stroke: `currentColor`, strokeLinecap: `round`, strokeLinejoin: `round`, strokeWidth: `1.5`, key: `1` }], [`path`, { d: `M14 7L8 7`, stroke: `currentColor`, strokeLinecap: `round`, strokeLinejoin: `round`, strokeWidth: `1.5`, key: `2` }]];
// prettier-ignore
const StoreIcon: IconSvgObject = [[`path`, { d: `M3.50002 10V15C3.50002 17.8284 3.50002 19.2426 4.37869 20.1213C5.25737 21 6.67159 21 9.50002 21H14.5C17.3284 21 18.7427 21 19.6213 20.1213C20.5 19.2426 20.5 17.8284 20.5 15V10`, stroke: `currentColor`, strokeLinecap: `round`, strokeLinejoin: `round`, strokeWidth: `1.5`, key: `0` }], [`path`, { d: `M17 7.50184C17 8.88255 15.8807 9.99997 14.5 9.99997C13.1193 9.99997 12 8.88068 12 7.49997C12 8.88068 10.8807 9.99997 9.50002 9.99997C8.1193 9.99997 7.00002 8.88068 7.00002 7.49997C7.00002 8.88068 5.82655 9.99997 4.37901 9.99997C3.59984 9.99997 2.90008 9.67567 2.42 9.16087C1.59462 8.2758 2.12561 6.97403 2.81448 5.98842L3.20202 5.45851C4.08386 4.2527 4.52478 3.6498 5.16493 3.32494C5.80508 3.00008 6.55201 3.00018 8.04587 3.00038L15.9551 3.00143C17.4485 3.00163 18.1952 3.00173 18.8351 3.32658C19.475 3.65143 19.9158 4.25414 20.7974 5.45957L21.1855 5.99029C21.8744 6.97589 22.4054 8.27766 21.58 9.16273C21.0999 9.67754 20.4002 10.0018 19.621 10.0018C18.1734 10.0018 17 8.88255 17 7.50184Z`, stroke: `currentColor`, strokeLinecap: `round`, strokeLinejoin: `round`, strokeWidth: `1.5`, key: `1` }], [`path`, { d: `M14.9971 17C14.3133 17.6072 13.2247 18 11.9985 18C10.7723 18 9.68376 17.6072 9 17`, stroke: `currentColor`, strokeLinecap: `round`, strokeLinejoin: `round`, strokeWidth: `1.5`, key: `2` }]];
// prettier-ignore
const WalletIcon: IconSvgObject = [[`path`, { d: `M14 3H5C3.89543 3 3 3.89543 3 5C3 6.10457 3.89543 7 5 7H18C18 6.07003 18 5.60504 17.8978 5.22354C17.6204 4.18827 16.8117 3.37962 15.7765 3.10222C15.395 3 14.93 3 14 3Z`, stroke: `currentColor`, strokeLinecap: `round`, strokeLinejoin: `round`, strokeWidth: `1.5`, key: `0` }], [`path`, { d: `M3 5V15C3 17.8284 3 19.2426 3.87868 20.1213C4.75736 21 6.17157 21 9 21H15C17.8284 21 19.2426 21 20.1213 20.1213C21 19.2426 21 17.8284 21 15V13C21 10.1716 21 8.75736 20.1213 7.87868C19.2426 7 17.8284 7 15 7H7`, stroke: `currentColor`, strokeLinecap: `round`, strokeLinejoin: `round`, strokeWidth: `1.5`, key: `1` }], [`path`, { d: `M21 12H19C18.535 12 18.3025 12 18.1118 12.0511C17.5941 12.1898 17.1898 12.5941 17.0511 13.1118C17 13.3025 17 13.535 17 14C17 14.465 17 14.6975 17.0511 14.8882C17.1898 15.4059 17.5941 15.8102 18.1118 15.9489C18.3025 16 18.535 16 19 16H21`, stroke: `currentColor`, strokeLinecap: `round`, strokeLinejoin: `round`, strokeWidth: `1.5`, key: `2` }]];

type Period = "7d" | "30d" | "90d";
type SparkTone = "up" | "down" | "flat";

const NAV: NavItem[] = [
  { label: `Home`, icon: Home01Icon },
  { label: `Revenue`, icon: Analytics01Icon },
  { label: `Invoices`, icon: InvoiceIcon, count: 12 },
  { label: `Payouts`, icon: WalletIcon },
  { label: `Customers`, icon: UserMultipleIcon },
];
const GROUPS: NavGroup[] = [
  {
    label: `Channels`,
    items: [
      { label: `Online store`, icon: StoreIcon },
      { label: `Marketplace`, icon: ShoppingBag01Icon },
      { label: `Wholesale`, icon: WalletIcon },
      { label: `Subscriptions`, icon: RepeatIcon },
    ],
  },
];
const WEEK_LABELS = [`Mar 3`, `Mar 4`, `Mar 5`, `Mar 6`, `Mar 7`, `Mar 8`, `Mar 9`];
const WEEK_TOOLTIPS = [`Mon, Mar 3`, `Tue, Mar 4`, `Wed, Mar 5`, `Thu, Mar 6`, `Fri, Mar 7`, `Sat, Mar 8`, `Sun, Mar 9`];
const CHANNELS: KpiSeries[] = [
  { label: `Organic`, color: `#2f6bff`, values: [4200, 4700, 3900, 4600, 5400, 5100, 5900] },
  { label: `Paid ads`, color: `#ec4899`, values: [3600, 3300, 4400, 4800, 4000, 4500, 4200] },
  { label: `Referral`, color: `#8b5cf6`, values: [1800, 2300, 2000, 1500, 2400, 2200, 2700] },
  { label: `Email`, color: `#14b8a6`, values: [1200, 1100, 1700, 2100, 1600, 1300, 1500] },
];
const formatShort = (value: number) => (value >= 1000 ? `$${+(value / 1000).toFixed(1)}k` : `$${Math.round(value)}`);
const weekVsWeek = (thisWeek: number[], lastWeek: number[]): KpiSeries[] => [
  { label: `This week`, color: `#2f6bff`, values: thisWeek },
  { label: `Last week`, color: `#a5c0ff`, values: lastWeek },
];
const SESSIONS = weekVsWeek([1820, 2140, 1960, 2480, 2710, 2390, 2950], [1650, 1720, 1880, 1790, 2010, 1940, 2100]);
const ORDER_VALUE = weekVsWeek([118, 124, 121, 132, 129, 137, 141], [112, 115, 119, 117, 121, 120, 124]);
const STATS = [
  { label: `Gross revenue`, value: `$96,412`, delta: `+12.5%`, bars: [5, 7, 6, 8, 7, 9, 10] },
  { label: `Active customers`, value: `2,847`, delta: `+8.2%`, bars: [6, 6, 7, 7, 8, 8, 9] },
  { label: `Conversion`, value: `3.24%`, delta: `+0.4%`, bars: [7, 5, 6, 8, 6, 7, 8] },
  { label: `Refund rate`, value: `1.8%`, delta: `-0.3%`, bars: [9, 8, 8, 6, 7, 5, 4] },
];
const BREAKDOWN: { label: string; value: string; spark: number[]; tone?: SparkTone }[] = [
  { label: `Gross sales`, value: `$104,210`, spark: [3, 5, 4, 6, 5, 7, 8] },
  { label: `Discounts`, value: `−$4,180`, spark: [4, 3, 5, 4, 3, 4, 3], tone: `down` },
  { label: `Refunds`, value: `−$1,734`, spark: [5, 4, 4, 3, 3, 2, 2], tone: `down` },
  { label: `Shipping`, value: `$2,940`, spark: [2, 3, 3, 4, 3, 4, 5] },
  { label: `Taxes`, value: `$8,316`, spark: [4, 4, 4, 4, 4, 4, 4], tone: `flat` },
  { label: `Net revenue`, value: `$96,412`, spark: [3, 4, 4, 5, 6, 6, 8] },
];
const PRODUCTS = [
  { label: `Annual plan`, value: `$38,400`, share: 100 },
  { label: `Team seats`, value: `$24,150`, share: 63 },
  { label: `Monthly plan`, value: `$18,920`, share: 49 },
  { label: `Add-ons`, value: `$9,640`, share: 25 },
];

function statValue(label: string, factor: number) {
  return label === `Gross revenue`
    ? formatMoney(96412 * factor)
    : label === `Active customers`
      ? Math.round(2847 * Math.sqrt(factor)).toLocaleString(`en-US`)
      : label === `Conversion`
        ? `${(3.24 + (factor - 1) * 0.012).toFixed(2)}%`
        : label === `Refund rate`
          ? `${(1.8 + (factor - 1) * 0.008).toFixed(1)}%`
          : ``;
}

function Spark({ values, tone = `up` }: { values: number[]; tone?: SparkTone }) {
  const max = Math.max(...values);
  const min = Math.min(...values);
  const points = values
    .map((v, i) => `${(i / (values.length - 1)) * 40},${tone === `flat` ? 7 : 13 - ((v - min) / (max - min || 1)) * 12}`)
    .join(` `);
  return (
    <svg className="ui-as-rev__spark" data-tone={tone} viewBox="0 0 40 14" aria-hidden="true">
      <polyline points={points} />
    </svg>
  );
}

const PERIODS: { value: Period; label: string }[] = [
  { value: `7d`, label: `Last 7 days` },
  { value: `30d`, label: `Last 30 days` },
  { value: `90d`, label: `Last 90 days` },
];
const PERIOD_DATA: Record<Period, { labels: string[]; factor: number }> = {
  "7d": { labels: WEEK_LABELS, factor: 1 },
  "30d": { labels: [`Feb 9`, `Feb 14`, `Feb 19`, `Feb 24`, `Mar 1`, `Mar 5`, `Mar 9`], factor: 4.3 },
  "90d": { labels: [`Dec 10`, `Dec 25`, `Jan 9`, `Jan 24`, `Feb 8`, `Feb 23`, `Mar 9`], factor: 12.9 },
};
// Longer periods scale the week and add a little wobble so the lines don't look copied.
const scaleSeries = (series: KpiSeries[], period: Period): KpiSeries[] =>
  series.map((s, si) => ({
    ...s,
    values: s.values.map((v, i) => Math.round(v * PERIOD_DATA[period].factor * (period === `7d` ? 1 : 1 + 0.09 * Math.sin(i * 1.7 + si)))),
  }));
const formatMoney = (value: number) => `$` + Math.round(value).toLocaleString(`en-US`);

export function AnalyticsScreen(props: AppShellProps) {
  const [period, setPeriod] = useState<Period>(`7d`);
  const [toast, showToast] = useToast();
  const factor = PERIOD_DATA[period].factor;
  const labels = PERIOD_DATA[period].labels;
  const tooltipLabels = period === `7d` ? WEEK_TOOLTIPS : labels;
  const channels = scaleSeries(CHANNELS, period);
  const scaled = (value: number) => formatMoney(value * factor);
  return (
    <AppShell active={`Revenue`} nav={NAV} groups={GROUPS} {...props}>
      <style href="ui-screen-analytics" precedence="default">{CSS}</style>
      <div className="ui-as-rev">
        <header className="ui-as-rev__head">
          <h1>
            <Icon icon={Analytics01Icon} size={17} />
            Revenue
          </h1>
          <div className="ui-as-rev__actions">
            <SelectMenu value={period} options={PERIODS} onChange={setPeriod} icon={Calendar03Icon} className="ui-as-rev__period" />
            <Button variant="secondary" size="sm" icon={<Icon icon={Download04Icon} size={14} />}>
              Export
            </Button>
            <Button size="sm" onClick={() => showToast(`Saved to Reports`)}>
              Save as report
            </Button>
          </div>
        </header>
        <div key={period} className="ui-as-rev__content">
          <div className="ui-as-rev__stats">
            {STATS.map((stat, i) => (
              <div key={stat.label} className="ui-as-rev__card ui-as-rev__stat ui-as-rise" style={{ "--i": i } as CSSProperties}>
                <span className="ui-as-rev__cap">{stat.label}</span>
                <div className="ui-as-rev__stat-row">
                  <strong>
                    {statValue(stat.label, factor) ?? stat.value}
                    <em>{stat.delta}</em>
                  </strong>
                  <span className="ui-as-rev__minibars" aria-hidden="true">
                    {stat.bars.map((bar, j) => (
                      <i key={j} style={{ height: `${bar * 10}%` }} />
                    ))}
                  </span>
                </div>
              </div>
            ))}
          </div>
          <div className="ui-as-rev__row ui-as-rev__row--main">
            <KpiChart
              className="ui-as-rev__chart ui-as-rev__chart--tall"
              title="Revenue by channel"
              value={formatShort(96400 * factor)}
              delta={Math.round(7900 * factor)}
              format={formatShort}
              labels={labels}
              tooltipLabels={tooltipLabels}
              series={channels}
              footer="Top 4 channels"
            />
            <div className="ui-as-rev__card ui-as-rev__breakdown">
              <span className="ui-as-rev__cap">Revenue breakdown</span>
              <ul>
                {BREAKDOWN.map((row) => (
                  <li key={row.label}>
                    <span>{row.label}</span>
                    <b>{(row.value.startsWith(`−`) ? `−` : ``) + scaled(+row.value.replace(/[^\d]/g, ``))}</b>
                    <Spark values={row.spark} tone={row.tone} />
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div className="ui-as-rev__row ui-as-rev__row--3">
            <div className="ui-as-rev__card ui-as-rev__products">
              <span className="ui-as-rev__cap">Top products</span>
              {PRODUCTS.map((product) => (
                <div key={product.label} className="ui-as-rev__product">
                  <span>
                    {product.label}
                    <b>{scaled(+product.value.replace(/[^\d]/g, ``))}</b>
                  </span>
                  <i style={{ width: `${product.share}%` }} />
                </div>
              ))}
            </div>
            <KpiChart
              className="ui-as-rev__chart"
              title="Sessions over time"
              value={`${+(16.4 * factor).toFixed(1)}k`}
              delta={Math.round(2340 * factor)}
              labels={labels}
              tooltipLabels={tooltipLabels}
              series={scaleSeries(SESSIONS, period)}
              footer={period === `7d` ? `This week vs. last week` : `This period vs. the one before`}
            />
            <KpiChart
              className="ui-as-rev__chart"
              title="Average order value"
              value="$141"
              delta={17}
              format={(v: number) => `$${Math.round(v)}`}
              labels={labels}
              tooltipLabels={tooltipLabels}
              series={ORDER_VALUE}
              footer={period === `7d` ? `This week vs. last week` : `This period vs. the one before`}
            />
          </div>
        </div>
      </div>
      {toast}
    </AppShell>
  );
}

const CSS = `.ui-as-rev{display: flex;flex-direction: column;min-height: 100%}.ui-as-rev__head{display: flex;flex: none;align-items: center;justify-content: space-between;height: 60px;padding: 0 16px 0 24px}.ui-as-rev__head h1{display: flex;align-items: center;gap: 8px;margin: 0;font-size: 16px;font-weight: 500;color: var(--ink)}.ui-as-rev__actions{display: flex;align-items: center;gap: 6px}.ui-as-rev__period{border-radius: 9px}.ui-as-rev__content{display: flex;flex: 1;flex-direction: column;gap: 12px;padding: 0 16px 16px}.ui-as-rev__card{padding: 14px 16px;border-radius: 14px;background: var(--card);box-shadow: 0 0 0 1px var(--line), var(--shadow)}.ui-as-rev__cap{align-self: flex-start;font-size: 13px;color: var(--muted);text-decoration: underline dotted var(--faint);text-underline-offset: 3px}.ui-as-rev__stats{display: grid;grid-template-columns: repeat(4, minmax(0, 1fr));gap: 12px}.ui-as-rev__stat{display: flex;flex-direction: column;gap: 14px}.ui-as-rev__stat-row{display: flex;align-items: flex-end;justify-content: space-between}.ui-as-rev__stat strong{display: flex;align-items: baseline;gap: 8px;font-size: 22px;font-weight: 500;letter-spacing: -0.02em;color: var(--ink);font-variant-numeric: tabular-nums}.ui-as-rev__stat em{font-size: 12px;font-style: normal;font-weight: 500;letter-spacing: 0;color: #16a34a}.ui-as-rev__minibars{display: flex;align-items: flex-end;gap: 3px;height: 26px}.ui-as-rev__minibars i{width: 5px;border-radius: 2px;background: var(--line)}.ui-as-rev__minibars i:last-child{background: var(--faint)}.ui-as-rev__row{display: grid;grid-template-columns: minmax(0, 1fr) 340px;gap: 12px;align-items: stretch}.ui-as-rev__row--main{flex: 1}.ui-as-rev__row--3{grid-template-columns: repeat(3, minmax(0, 1fr))}.ui-as-rev .ui-as-rev__chart.ui-kpi{--ui-kpi-shadow: 0 0 0 1px var(--line), var(--shadow);width: 100%;max-width: none;border: 0;border-radius: 14px}.ui-as-rev .ui-as-rev__chart--tall.ui-kpi{display: flex;flex-direction: column}.ui-as-rev .ui-as-rev__chart--tall .ui-kpi__chart{flex: 1;grid-template-rows: minmax(116px, 1fr) 20px}.ui-as-rev__breakdown{display: flex;flex-direction: column}.ui-as-rev__breakdown ul{display: flex;flex-direction: column;margin: 12px -6px 0;padding: 0;list-style: none}.ui-as-rev__breakdown li{display: grid;grid-template-columns: 1fr auto 40px;align-items: center;gap: 12px;height: 38px;padding: 0 8px;border-radius: 8px;font-size: 13.5px}.ui-as-rev__breakdown li:nth-child(even){background: var(--chip)}.ui-as-rev__breakdown li span{color: var(--muted)}.ui-as-rev__breakdown li b{font-weight: 500;color: var(--ink);font-variant-numeric: tabular-nums}.ui-as-rev__spark{width: 40px;height: 14px;overflow: visible}.ui-as-rev__spark polyline{fill: none;stroke-width: 1.5;stroke-linecap: round;stroke-linejoin: round;vector-effect: non-scaling-stroke}.ui-as-rev__spark[data-tone="up"] polyline{stroke: #16a34a}.ui-as-rev__spark[data-tone="down"] polyline{stroke: #dc2626}.ui-as-rev__spark[data-tone="flat"] polyline{stroke: var(--faint)}.ui-as-rev__products{display: flex;flex-direction: column;gap: 14px}.ui-as-rev__product{display: flex;flex-direction: column;gap: 7px}.ui-as-rev__product span{display: flex;justify-content: space-between;font-size: 13.5px;color: var(--muted)}.ui-as-rev__product b{font-weight: 500;color: var(--ink);font-variant-numeric: tabular-nums}.ui-as-rev__product i{display: block;height: 6px;border-radius: 3px;background: #2f6bff}.ui-as-rev__head{transition: padding-left 420ms var(--ease)}.ui-as-app[data-collapsed] .ui-as-rev__head{padding-left: 52px}@container ui-as-main (max-width: 900px){.ui-as-rev__row{grid-template-columns: minmax(0, 1fr)}.ui-as-rev__row--3{grid-template-columns: repeat(2, minmax(0, 1fr))}.ui-as-rev__row--3 > .ui-as-rev__products{grid-column: 1 / -1}}@container ui-as-main (max-width: 820px){.ui-as-rev__stats{grid-template-columns: repeat(2, minmax(0, 1fr))}}@container ui-as-main (max-width: 560px){.ui-as-rev__row--3{grid-template-columns: minmax(0, 1fr)}.ui-as-rev__stats{gap: 8px}.ui-as-rev__stat{gap: 10px;padding: 12px}.ui-as-rev__stat strong{flex-wrap: wrap;gap: 0 6px;font-size: 19px}.ui-as-rev__minibars{display: none}}@container ui-as (max-width: 900px){.ui-as-rev__head{padding-left: 52px}}@container ui-as (max-width: 600px){.ui-as-rev__head{flex-wrap: wrap;row-gap: 10px;height: auto;padding: 14px 8px 12px 52px}.ui-as-rev__actions{flex-wrap: wrap;gap: 6px 4px;width: calc(100% + 44px);margin-left: -44px}.ui-as-rev__actions > :last-child{margin-left: auto}.ui-as-rev__actions button{white-space: nowrap}.ui-as-rev__content{gap: 8px;padding: 0 8px 8px}}`;

export function Demo() {
  // The site routes to another screen on navigate; here the highlight moves instead.
  const [active, setActive] = useState(`Revenue`);
  return (
    <ScreenStage>
      <AnalyticsScreen active={active} onNavigate={setActive} />
    </ScreenStage>
  );
}
