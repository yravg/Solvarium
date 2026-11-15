# Product

<!-- impeccable:product-schema 1 -->

Scope: the public marketing site in `site/`. Product facts come from the repo (`STATE.md`, `docs/`, `app/`, `server/`, `deploy/`). Facts marked *(inferred)* come from the owner's brief of 2026-11-15 ("I want finished product, don't ask anything"), not from an interview.

## Platform

web

## Stack

delegated: plain static HTML, CSS and vanilla JS, no build step and no third-party request at runtime (fonts self-hosted from the OFL files the app already ships). Chosen because the page has to prove the privacy claim it makes: a security reviewer can open DevTools and see nothing leave the domain. Deploy target: any static host.

## Users

- Project-controls managers (economic buyer) and planning leads (champion) at Indonesian EPCI and offshore-installation contractors, and at Indonesian arms of international EPCI firms, with 3 to 30 planners on live projects. They deliver client-mandated P6 / XER schedules and fight delay and entitlement disputes. *(inferred)*
- IT / information-security reviewers who must approve any tool that touches a client schedule: "Where does data go? Does the AI call out? No SOC 2 / ISO paper?" *(inferred)*
- Procurement / commercial: annual price, vendor-risk paperwork, TKDN questions. *(inferred)*

## Product Purpose

Solvarium is scheduling and project-controls software: CPM, resource levelling (AIRL), schedule optimisation, P6 XER and Spider round trip, DCMA 14 schedule health, Monte Carlo risk, forensic delay analysis, an Excel add-in, OCR of scanned documents, reviews and sign-off, and an AI planning assistant whose edits are always proposals a person accepts. Success for the site: a qualified EPCI buyer books a private demo or a paid pilot. Owner target: USD 200k ARR in about 12 months. *(target from the brief)*

## Positioning

A planning engine that runs where the schedule already lives: the planner's own machine (desktop app, offline) or the company's own server (self-hosted), so a client schedule never has to leave the company network to be levelled, optimised or checked. Built by planners who work EPCI schedules in Indonesia.

## Operating Context

Weekly schedule updates, owner progress reviews, DCMA health checks before submission, delay and change-order claims, baseline approval rounds. Files: P6 XER, Spider exports, Excel, scanned PDFs. A schedule reveals bid strategy, claims position and client-confidential scope. Regulation (status 2026-11-15, law-firm briefings, not legal advice): UU PDP 27/2022 in force, implementing PP 33/2026 effective 16 Jan 2027 (personal data only); PP 71/2019 puts a data-placement duty on public operators only; Permen ESDM 7/2019 treats upstream oil and gas data as state property and restricts moving it offshore; no software TKDN formula found.

## Capabilities and Constraints

- Every capability or security claim on the page must match the repo truth sheet in `docs/handoff/public-site.md`. Anything only assumed is left off.
- Bilingual: English and Bahasa Indonesia.
- Proposed by the session, not decided by the owner: price tiers (shown as indicative), contact channel (one constant in `site/public/assets/site.js`), domain. Trademark search open: plain "Solvarium", no ® or ™.
- Never claim: ISO 27001, SOC 2, "PDP compliant", TKDN status, customers, testimonials.

## Brand Commitments

- Name: Solvarium. Solver family names: SolvaCPM, SolvaLevel (AIRL), SolvaOpt, SolvaSpider, SolvaRisk, SolvaForensic, SolvaHealth.
- Mark: rounded square, teal #0ea5a4 to indigo #4f46e5 gradient, three stepping white gantt bars ending in a milestone dot (`docs/brand/solvarium-brand.html`). Tagline: "Scheduling & Planning Intelligence".
- Mascot: Skedy, built from the mark (owner request, 2026-11-15).
- Type the product already ships: Plus Jakarta Sans, Space Grotesk, IBM Plex Sans / Mono (`app/public/fonts/`, OFL).

## Evidence on Hand

- Benchmark: PSPLIB j12051_2 replays to 227 days (reference: P6 312, Spider 249); j30 search reaches the proven optimum 43.
- P6 round trip exact on 52 real project files (owner-machine gate); XER import 276 s to 56 s on them.
- No customers, logos, testimonials, case studies or certifications exist. Never fabricate them.

## Product Principles

1. The schedule stays where the client put it.
2. Prove with the engine, not with adjectives.
3. A person approves every change; the AI only proposes.
4. Speak the planner's language: P6, DCMA, TIA, float, drag.
