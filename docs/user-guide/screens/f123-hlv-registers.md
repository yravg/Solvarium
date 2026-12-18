# F123 — HLV Registers (Lifts & Piling)

## What it is for

Track Heavy Lift Vessel engineering registers—calculating crane **`Hook t`** load (`Dry t`, `Rigging t`, **`DAF`**) and **`Utilisation`** against **`Capacity t`** with engineer sign-off alerts, plus pile driving penetration (`Penetration m`, `Target m`, `Last blows`) and step **`Tick`** tracking.

## When a planner uses it

- Checking crane utilisation percentages for jackets, topsides, and modules and flagging lifts that require engineer sign-off.
- Recording daily pile-driving penetration, target depth, and final blow counts per leg/pile.
- Ticking off completed lift or piling steps on the current cut-off day (**`Tick`**) or adjusting the cut-off (**`Move cut`**).

## Step-by-step

1. Open **`HLV registers (F123)`** via **`Ctrl+K` → `F123`** (or from **`F122 HLV book`**).
2. Load your HLV book (or click **`Load sample book`** to explore).
3. Inspect the Lift Register (`Dry t`, `Rigging t`, `DAF`, `Hook t`, `Utilisation`, `Capacity t`, `CoA`) and check any engineer sign-off alerts.
4. Switch to the Piling Register to review `Pile`, `Leg`, `Penetration m`, `Target m`, and `Last blows`.
5. Click **`Tick`** to mark a step complete on the active cut-off day (or **`Move cut`** to adjust the cut-off date).

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **External Heavy Lift & Pile Driving Engineering Register** |
| MS Project | **External Engineering Register** |
| Spider Project | **Custom Engineering Progress Register** |

## Common problems

- **Alert: "at X% of capacity needs an engineer sign-off."** High-utilisation lifts automatically require documented engineering sign-off before execution.
- **Register is empty.** Open or load an HLV book in **`F122 HLV book`** (or click **`Load sample book`**) first.
