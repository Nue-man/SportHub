# SportHub SWEG5107 — Visio Diagrams

Generated from the v3.0 architecture (REST-only, 6 student-owned components, Keycloak 26 reused, Chapa Sandbox, acyclic Docker Compose).

## File
- **`SportHub_SWEG5107_Architecture_and_Workflows.vsdx`** — 5-page native Microsoft Visio Open XML workbook (`17.0 × 11.0 in` landscape, 500 editable shapes):
  1. `01-UML-Component-Diagram` — Formal UML 2.x ball-and-socket notation (`«component»`, lollipop provided interfaces, semicircle socket required interfaces, assembly connectors, isolated PostgreSQL DB cylinders, external `Chapa Sandbox` and `SMTP / Mailpit`)
  2. `02-Workflow-Business-Process` — End-to-end swimlanes (Member, Receptionist, Admin, SportHub System)
  3. `03-Workflow-Component-Interaction` — Approval → invoice → Chapa verify → durable `30s` retry loop → `purchase-details` → `mark-paid` → notification
  4. `04-Workflow-Data-Flow` — 6 isolated DBs → `/internal/*` REST → C6 `report_snapshots` → PDF / Excel exports (+ optional Google Cloud & Power BI)
  5. `05-Workflow-Deployment-CICD` — GitHub PR → GitHub Actions CI → 7 Docker images → 11-container `sporthub-net` runtime

## How to Open & Verify
Open **`SportHub_SWEG5107_Architecture_and_Workflows.vsdx`** in **Microsoft Visio** (desktop, Visio for the web, or diagrams.net / draw.io), click through all 5 page tabs to verify font rendering and spacing, adjust any connector bend if desired, and re-save before final submission.
