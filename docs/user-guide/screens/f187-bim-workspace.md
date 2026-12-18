# F187 — BIM Workspace (4D Model & Zones)

## What it is for

Load an IFC 3D building model (or the built-in sample building), explore the **`Building Explorer`** hierarchy, inspect element properties, slice with section planes, and link 3D elements/zones to schedule activities for 4D visualization.

## When a planner uses it

- Reviewing 3D building geometry alongside the Gantt schedule without installing separate BIM software.
- Isolating, hiding, or filtering IFC storeys, systems, and elements to verify construction sequencing and zones.
- Linking IFC elements to schedule activities to drive 4D construction simulation and BoQ-to-zone mapping.

## Step-by-step

1. Open **`BIM workspace (F187)`** via the **`Model`** ribbon or **`Ctrl+K` → `F187`**.
2. Click **`Open IFC file`** to load a `.ifc` model, or click **`Open the sample building`** to explore immediately.
3. Use the **`Building Explorer`** tree and tools (**`Show`**, **`Hide`**, **`Isolate`**, **`Expand all`**, **`Collapse all`**, **`Filter`**) to navigate storeys and elements.
4. Select any 3D element to inspect its IFC attributes in the **`Property tabs`**, and use the camera presets, render modes, or section cut controls to inspect interiors.
5. With a project open, link selected elements or zones to schedule activities for 4D playback.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Synchro 4D / Navisworks + P6 Schedule Link** |
| MS Project | **Navisworks Timeliner + MS Project Link** |
| Spider Project | **Spider 4D / IFC Model Integration** |

## Common problems

- **Can view the IFC model, but cannot link to activities.** Open a Solvarium project first—models can be viewed standalone, but activity linking requires an open schedule.
- **"This model has no systems (IfcSystem)" or no worksets.** Some authoring exports omit `IfcSystem` groups, and IFC files never carry native Revit worksets; browse by spatial storey or element class instead.
