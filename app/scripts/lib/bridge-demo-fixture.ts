import { readFileSync } from 'node:fs';

type BridgeAssignment = { OperCode: string; CostTotal: string };
type BridgeActivityCost = { OperCode: string; CostCode: string; Total: string };

const bridge = JSON.parse(readFileSync(
  new URL('../../public/uploads/solvarium-demo/corridor_5.json', import.meta.url), 'utf8',
)) as {
  _demo: { dataDate: string };
  assigns: BridgeAssignment[];
  activitiesCosts: BridgeActivityCost[];
  costCentersCont: { CentCode: string; ObjCode: string }[];
};

const contractCode = bridge.costCentersCont.find(row => row.CentCode === 'C')?.ObjCode;
const contractCosts = bridge.activitiesCosts.filter(row => row.CostCode === contractCode);
const expenseTotal = bridge.assigns.reduce((total, row) => total + Number(row.CostTotal), 0);
const contractTotal = contractCosts.reduce((total, row) => total + Number(row.Total), 0);

export const bridgeDemo = { dataDate: bridge._demo.dataDate, expenseTotal, contractTotal };

export function bridgeWithCostCenterTotals(): typeof bridge & {
  activitiesCenters: { OperCode: string; CentCode: string; Total: string }[];
} {
  return {
    ...bridge,
    activitiesCenters: [
      ...bridge.assigns.map(row => ({ OperCode: row.OperCode, CentCode: 'E', Total: row.CostTotal })),
      ...contractCosts.map(row => ({ OperCode: row.OperCode, CentCode: 'C', Total: row.Total })),
    ],
  };
}
