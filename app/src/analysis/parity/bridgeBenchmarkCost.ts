import type { SpiderData, SpiderRow } from '../../io/spiderCarry.ts';

export const BRIDGE_COST_BASIS = 'bridge-direct-budget-v1';

export interface BridgeCostReference {
  budget: number;
  full: number;
  difference: {
    allocation: number;
    stock: number;
    fuel: number;
    assignmentEntries: number;
    indirect: number;
    contract: number;
    financing: number;
  };
}

const value = (v: unknown) => Number(v) || 0;
const sum = (rows: SpiderRow[], price: (row: SpiderRow) => number) => rows.reduce((total, row) => total + price(row), 0);
const amount = (row: SpiderRow, hours: number, volume: number) =>
  value(row.Fix) + hours * value(row.Hour) + volume * value(row.PerVolume);

function group(source: SpiderData, table: string, key: (row: SpiderRow) => unknown) {
  const groups = new Map<unknown, SpiderRow[]>();
  for (const row of (source[table] as SpiderRow[] | undefined) || []) {
    const id = key(row);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(row);
  }
  return (id: unknown) => groups.get(id) || [];
}

export function hasBridgeCostBasis(source: SpiderData) {
  return (source.schedmate as { benchmarkCostBasis?: string } | undefined)?.benchmarkCostBasis === BRIDGE_COST_BASIS;
}

// Independent reference for the generated Bridge schema. Use the file's remaining work and actual archive,
// and derive both expectations from rates rather than CostTotal or the stored component totals.
export function bridgeCostReferences(source: SpiderData): Map<string, BridgeCostReference> {
  const refs = new Map<string, BridgeCostReference>();
  const components = source.costs as SpiderRow[] | undefined;
  const component = (id: string) => components?.find(row => row.Code === id);
  const direct = new Set(['lbc', 'mcc', 'mtc', 'sbc']);
  const contractRate = /^\('Cost:lbc' \+ 'Cost:mcc' \+ 'Cost:mtc' \+ 'Cost:sbc' \+ 'Cost:inc'\) \* (\d+)%$/
    .exec(String(component('cnc')?.Formula));
  if (!contractRate || component('inc')?.Formula !== "('Cost:lbc' + 'Cost:mcc') * 8%" ||
      components?.length !== 7 || [...direct, 'inc', 'cnc'].some(id => value(component(id)?.Cost) !== 1) ||
      value(component('fin')?.Cost) !== -1) return refs;

  const activityKey = (row: SpiderRow) => row.OperCode;
  const resourceKey = (row: SpiderRow) => row.ResCode;
  const assignmentKey = (row: SpiderRow) => JSON.stringify([row.OperCode, row.ResCode]);
  const assignments = group(source, 'assigns', activityKey);
  const activitiesCost = group(source, 'activitiesCosts', activityKey);
  const activitiesMaterial = group(source, 'activitiesMaterials', activityKey);
  const materialPrices = group(source, 'materialsCosts', row => row.MatCode);
  const resourceCost = group(source, 'resourcesCosts', resourceKey);
  const resourceMaterial = group(source, 'resourcesMaterials', resourceKey);
  const assignmentCost = group(source, 'assignsCosts', assignmentKey);
  const assignmentMaterial = group(source, 'assignsMaterials', assignmentKey);
  const performance = group(source, 'performance', activityKey);
  const price = (row: SpiderRow) => sum(materialPrices(row.MatCode), rate => rate.CostCode === 'mtc' ? value(rate.Fix) : 0);
  const isLabourOrMachine = (row: SpiderRow) => row.CostCode === 'lbc' || row.CostCode === 'mcc';
  for (const row of (source.activities as SpiderRow[] | undefined) || []) {
    const hours = row.FactFin ? 0 : value(row.DurPlan), volume = value(row.VolPlan);
    const recordedActual = sum(performance(row.Code), p => p.ResCode ? 0 : value(p.CostFact));
    const activityRates = activitiesCost(row.Code);
    const materials = activitiesMaterial(row.Code);
    const fixedAndHourly = sum(activityRates, cost => direct.has(String(cost.CostCode)) ? amount(cost, hours, volume) : 0);
    const activityMaterial = sum(materials, m => value(m.Fix) < 0 ? 0 : amount(m, hours, volume) * price(m));
    const stock = sum(materials, m => value(m.Fix) < 0 ? amount(m, hours, volume) * price(m) : 0);
    const financing = -sum(activityRates, cost => cost.CostCode === 'fin' ? amount(cost, hours, volume) : 0);
    let budgetResource = 0, allocation = 0, fuel = 0, assignmentEntries = 0;
    let labourAndMachine = sum(activityRates, cost => isLabourOrMachine(cost) ? amount(cost, hours, volume) : 0);
    for (const a of assignments(row.Code)) {
      const bookedHours = value(a.Number) * hours;
      if (!value(a.Number)) continue;
      const configuredLoad = Number.parseFloat(String(a.Load));
      const load = Number.isFinite(configuredLoad) ? configuredLoad : a.Load === '' || Number.parseFloat(String(a.LoadPlan)) === 0 ? 0 : 100;
      const usedHours = bookedHours * load / 100;
      const hourly = resourceCost(a.ResCode);
      const hourlyDirect = sum(hourly, cost => direct.has(String(cost.CostCode)) ? value(cost.Hour) : 0);
      budgetResource += bookedHours * hourlyDirect;
      allocation += (usedHours - bookedHours) * hourlyDirect;
      fuel += usedHours * sum(resourceMaterial(a.ResCode), m => value(m.Hour) * price(m));
      const av = String(a.VolPlan ?? '') === '' ? volume : value(a.VolPlan);
      const asgRates = assignmentCost(assignmentKey(a));
      assignmentEntries += sum(asgRates, cost => direct.has(String(cost.CostCode)) ? amount(cost, usedHours, av) : 0);
      assignmentEntries += sum(assignmentMaterial(assignmentKey(a)), m => amount(m, usedHours, av) * price(m));
      labourAndMachine += usedHours * sum(hourly, cost => isLabourOrMachine(cost) ? value(cost.Hour) : 0);
      labourAndMachine += sum(asgRates, cost => isLabourOrMachine(cost) ? amount(cost, usedHours, av) : 0);
    }
    const budgetRemaining = fixedAndHourly + activityMaterial + budgetResource;
    const indirect = labourAndMachine * 0.08;
    const contract = (budgetRemaining + allocation + stock + fuel + assignmentEntries + indirect) * Number(contractRate[1]) / 100;
    const budget = budgetRemaining + recordedActual;
    refs.set(String(row.Code), {
      budget,
      full: budget + allocation + stock + fuel + assignmentEntries + indirect + contract + financing,
      difference: { allocation, stock, fuel, assignmentEntries, indirect, contract, financing },
    });
  }
  return refs;
}
