# F125 — PLV Registers (Pipe Tally, Welds & Stock-Out)

## What it is for

Manage PLV pipe-joint tallies, weld logs, pipe-barge inventory (**`On board / to arrive`**, **`Remaining`**, **`Rejected / returned`**), **`Heat search`**, and automatic deck **`stock-out`** warnings showing exact joint/KP and hours without pipe.

## When a planner uses it

- Checking whether pipe barges will arrive before deck stock runs out at the current rolling lay rate (`j/d`).
- Tracing any pipe joint by **`Heat search`**, **`Tally m`**, **`Cum. km`**, **`Shipment`**, **`Bay`**, **`Weld`**, and **`DPR`** reference.
- Auditing **`Rejected / returned`** joints per barge and pipeline.

## Step-by-step

1. Open **`PLV registers (F125)`** via **`Ctrl+K` → `F125`** (or from **`F124 PLV book`**).
2. Review the top inventory KPIs (**`Welds`**, **`Remaining`**, **`On board / to arrive`**, **`Rejected / returned`**) and check any deck **stock-out** warning banner.
3. Switch register tabs to inspect the joint tally (`Joint`, `Pipe`, `Heat`, `Tally m`, `Cum. km`, `Status`, `KP`) and barge shipments.
4. Use **`Heat search`** to trace a specific heat number across laid, on-board, and rejected joints.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **External Pipe Tally & Marine Supply Chain Register** |
| MS Project | **External Material Inventory & Pipe Tally Sheet** |
| Spider Project | **Material Balance & Joint Tally Register** |

## Common problems

- **Stock-out warning banner is highlighted.** At the recent rolling lay rate, deck joints will run out before the next pipe barge arrives—accelerate the barge shipment or review lay-rate assumptions in **`F124`**.
- **No joints displayed.** Load a PLV book first in **`F124 PLV book`** (or click **`Load sample book`**).
