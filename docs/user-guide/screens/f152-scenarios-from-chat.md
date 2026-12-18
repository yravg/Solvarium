# F152 — Scenarios from Chat

## What it is for

Generate structured what-if scenarios directly from natural-language prompts (e.g., `"Compare: <what-if A> vs <what-if B>"` or `"what if <change>"`), tagging vessels, platforms, or activities with `#`, and compare them side by side in **`F153`**.

## When a planner uses it

- Rapidly building two or three alternative offshore/project scenarios during a live management meeting without manually cloning files.
- Referencing exact vessels, platforms, or activities with `#` autocomplete so scenario edits target the right bars.
- Sending generated scenarios straight to **`Compare side by side`** (`F153`) or **`F154 Scenario book`**.

## Step-by-step

1. Open a project, then open **`Scenarios from chat (F152)`** via **`Ctrl+K` → `F152`**.
2. Type a what-if prompt (for example, `"Compare: delay PLV 5 days vs add 2nd welding spread"`) and type `#` to pick exact vessels, platforms, or activities.
3. Wait for Solvarium to compute the scenarios and review the response (use **`Copy`** to copy any reply or **`New chat`** to start fresh).
4. Inspect the **`Scenarios in this book`** list and click **`Compare side by side`** to open **`F153`** for full variance comparison.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Manual Reflection / What-If Copy + Visualizer Compare** |
| MS Project | **Manual Save-As Scenario Files** |
| Spider Project | **Multi-Version What-If Scenarios** |

## Common problems

- **"No scenarios yet."** Submit at least one what-if prompt in the chat box (or apply a weather window in **`F155`**) to populate **`Scenarios in this book`**.
- **Prompt did not match a specific activity or vessel.** Type `#` while writing your prompt and choose the exact vessel, platform, or activity code from the picker.
