<!-- Generated from app/src/agent/industry by build-skedy-plugin.mjs; do not edit -->

# Renewables (utility solar, onshore and offshore wind) (renewables)

A renewables planner works back from the commercial operation date through turbine supply, foundation and turbine installation in weather windows, cable works and energisation. Offshore, the jack-up vessel and the weather limits on lifts drive the installation campaign; onshore, the tracker or turbine supply and the grid connection drive it.

## Calendar and cadence

- Calendar: 7 days a week, 24 h a day. jack-up and cable vessels run 24 hours inside weather windows; the 7-day grid keeps the installation campaign continuous and the wave and wind limits on lifts (the turbine manufacturer and the marine warranty surveyor set them) are held as weather allowance inside each installation duration, not as a separate calendar
- Update cadence: monthly
- Detected by: `/\b(renewable|solar|photovoltaic|\bpv\b|wind farm|wind turbine|offshore wind|onshore wind|turbine|monopile|jack-up|jackup|energisation|energization)\b/i`

## Contracts

- epc-lstk: EPC lump sum turnkey
- fidic-yellow-2017: FIDIC Yellow Book 2017 (plant and design-build, contractor designs)
- marine-charter: Marine time charter (for example BIMCO SUPPLYTIME for support vessels)

## Standards

- AACE RP 29R-03 - Forensic Schedule Analysis: Choose and name the delay-analysis method (as-planned vs as-built, windows, time impact) and keep the update files that method needs.
- AACE RP 49R-06 - Identifying the Critical Path: Agree what "critical" means (longest path, total float) before reporting it.
- DCMA 14-Point Assessment - Schedule quality assessment: Run the 14 checks (missing logic, leads, lags, relationship types, hard constraints, high float, negative float, high duration, invalid dates, resources, missed tasks, critical path test, CPLI, BEI) on every update.
- IEC 61400-1 - Wind energy generation systems: design requirements: Allow for turbine type certification and site design assessment before foundation and turbine orders.
- IEC 61400-3-1 - Wind energy generation systems: design requirements for offshore wind turbines: Allow for offshore design basis and certification ahead of foundation fabrication and installation.

## Scopes

- offshore-wind: Offshore wind farm. WBS: Development and procurement, Foundations, Offshore installation, Electrical infrastructure, Commissioning, Project milestones. Milestones: Notice to proceed, Energisation, Commercial operation date
- onshore-wind: Onshore wind farm. WBS: Development and procurement, Civil works, Turbine installation, Electrical infrastructure, Commissioning, Project milestones. Milestones: Notice to proceed, Energisation, Commercial operation date
- utility-solar: Utility-scale solar. WBS: Development and procurement, Civil works, Mounting and modules, Electrical infrastructure, Commissioning, Project milestones. Milestones: Notice to proceed, Energisation, Commercial operation date

## What a planner expects

### Concepts (activity names the review looks for)

- ntp: `/notice to proceed/i`
- design: `/wind farm design|certification/i`
- wtgProcurement: `/wind turbine generator procurement/i`
- monopileFab: `/monopile and transition piece fabrication/i`
- cableProcurement: `/cable procurement/i`
- ossFab: `/offshore substation fabrication/i`
- onshoreCivils: `/onshore substation civils/i`
- onshoreElectrical: `/onshore substation electrical/i`
- seabed: `/seabed preparation|scour/i`
- jackUpMob: `/jack-up vessel mobilisation/i`
- monopile: `/monopile installation/i`
- transitionPiece: `/transition piece installation/i`
- wtgInstall: `/wind turbine installation/i`
- turbineCommissioning: `/turbine commissioning/i`
- ossInstall: `/offshore substation installation/i`
- arrayCable: `/inter-array cable installation/i`
- exportCable: `/export cable installation/i`
- cableTest: `/cable termination/i`
- onshoreEnergisation: `/onshore substation energisation/i`
- energisation: `/wind farm energisation/i`
- reliability: `/reliability run|performance test/i`
- jackUpDemob: `/jack-up vessel demobilisation/i`
- cod: `/commercial operation/i`

### Sequences (before, then after)

- seabed then monopile
- monopileFab then monopile
- monopile then transitionPiece
- monopile then wtgInstall
- jackUpMob then wtgInstall
- wtgInstall then turbineCommissioning
- wtgInstall then jackUpDemob
- arrayCable then cableTest
- exportCable then cableTest
- ossInstall then cableTest
- turbineCommissioning then energisation
- cableTest then energisation
- onshoreEnergisation then energisation
- energisation then reliability
- reliability then cod

### Milestones (zero duration)

ntp, cod

### Resources

- Jack-up installation vessel (vessel), exclusive: one place at a time
- Heavy lift vessel (vessel), exclusive: one place at a time

### Planner shorthand

- `/\bWTG\b/i` means wtgInstall: WTG is the wind turbine generator
- `/\bCOD\b/i` means cod: commercial operation date, after the reliability run
- `/\bweather window\b|weather limit/i` means wtgInstall: lifts stop above the limiting wind speed, so installation is planned in windows
- `/\benergi[sz]ation\b/i` means energisation: the wind farm is energised after turbine and cable commissioning

## DCMA profile

- criticalDensityMax: 0.65
- note: the installation campaign plus commissioning is one linear chain offshore and a principal planner expects most of it driving; turbine supply is ordered early and can carry high float, so the default high-float threshold is kept

## KPIs

- SPI
- turbines installed per week
- weather downtime percentage
