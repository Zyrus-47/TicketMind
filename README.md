# TicketMind for TBO — Two-Step B2B Travel Operations Demo

Minimal, pure-neutral B2B travel ticketing interface built with React, TypeScript, Zustand, Framer Motion, and Tailwind CSS.

## Run Steps

```bash
# 1. Install dependencies (including framer-motion and zustand)
npm install

# 2. Start Vite development server
npm run dev

# 3. TypeScript check & production build
npm run build
```

Open `http://localhost:5173`.

## Architecture & Workflow

1. **Step 1 — Ticket Picker (`src/components/TicketPicker.tsx`)**
   - Displays 4 seeded demo tickets in a 2×2 grid (`TBO-78421`, `TBO-78428`, `TBO-78432`, `TBO-78435`), each corresponding to one operational journey (Context & TBOH linkage, Multi-factor routing, Transferred supplier side thread, Travel-aware SLA & EM escalation).
   - Clicking any card triggers a Framer Motion `layoutId` shared-element transition into the full-screen workspace.

2. **Step 2 — Split Workspace (`src/components/Workspace.tsx` & `src/components/AgentPanes.tsx`)**
   - **Left Half (The Ticket):** Header metadata (`agency · TBOH · check-in · LCD`), conversation thread, supplier side-thread with removable recipient chips that survive ticket transfers, collapsible vertical activity timeline, and a pinned 3-tab composer (`Reply to agency`, `Internal note`, `Supplier thread`) with intent-aware macro insertion and a single primary white `Send reply` button.
   - **Right Half (3 Stacked Streaming Agent Panes):**
     - **Pane 1 — Context Keeper:** Word-by-word streaming summary (`useStream`) with soft cursor + sequential reveal of linked historical tickets (`Link tickets`, `Change intent`, `Flag as product issue`).
     - **Pane 2 — Routing Agent:** Item-by-item reveal of routing audit steps (`Accept routing`, `Override`, `Unassign`).
     - **Pane 3 — SLA Sentinel:** Animated SLA progress bar, Check-in & LCD proximity countdowns, and `Escalate to manager` / `Set pending` actions.
