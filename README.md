# Cruxline

**Cruxline** is a collaborative bouldering coaching workspace and athlete training portal built for managing a competitive climbing squad (~10 athletes). Coaches manage athlete profiles, prescribe weekly mesocycles, monitor acute-to-chronic RPE workloads, and track fingerboard and strength benchmarks, while athletes sign in to view their assigned training plans, log sessions, and review progress from any device.

---

## Key Features

- **Coach & Athlete Role Portal**: Google Sign-In authentication backed by Firebase Auth and Cloud Firestore. Coaches initialize a squad workspace; athletes claim their pre-created profile using a unique invite code (`CRX...`).
- **Squad Command Center**: Roster-wide readiness table tracking 7-day sRPE load, Acute:Chronic Workload Ratio (ACWR), recent peak boulder grade, latest 20mm max hang `%BW`, and fatigue status (`Nominal`, `High Load`, `Deload Due`, `No Recent Log`).
- **Individual Athlete Profiles**: Create, edit, and organize climber profiles with age, primary climbing discipline (`Bouldering`, `Sport Climbing`, `Trad Climbing`, `Lead / Mixed`), competition category, body weight (`kg`), preferred grade scale (`V-Scale` or `Font`), editable coach notes, and bulk squad onboarding.
- **Training Session Logbook**: Log session date, session type (`Limit Bouldering`, `Strength`, `Endurance`, `Technique`, `Board Climbing`, `Comp Simulation`, `Recovery`), specific exercises or routes climbed, duration, perceived exertion (`RPE 1–10`), calculated internal load (`Duration × RPE`), finger/skin readiness (`1–5`), coach's comments, and athlete's feedback.
- **Progress Tracking Dashboard**: Filterable by athlete or whole squad and by date range (`7D`, `30D`, `90D`, `All Season`, or custom range), with interactive charts for:
  - Total volume climbed & sRPE load over time
  - Performance across difficulty grades (`V0–V17` / `4–9A`) with send rates
  - Strength & fingerboard progression over time
- **Fingerboard & Strength Benchmarks**: Standardized logging and squad standings for 20mm Edge Max Hangs (`7s`), `7:3` Repeaters, Weighted Pull-Ups, Pinch Block Lifts, and Explosive Power Reach with automatic `%BW` calculation.
- **Weekly Mesocycle Builder**: Multi-week training block planner (`Base`, `Strength`, `Power`, `Comp Peak`, `Deload`) with a 7-day prescription grid (focus, target duration, target RPE range, drills, and rest days) and one-click workout logging.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons
- **Backend / Persistence**: Firebase Authentication (Google Sign-In) & Cloud Firestore
- **Security & Validation**: Firestore Security Rules (`firestore.rules`) validated with `@firebase/eslint-plugin-security-rules`

---

## Getting Started

### Prerequisites

- Node.js 20+
- A Firebase project with **Firestore** and **Google Authentication** enabled

### Installation

```bash
npm install
```

### Configuration

1. Ensure `firebase-applet-config.json` is present in the project root with your Firebase web app configuration and `firestoreDatabaseId`.
2. Deploy the Firestore security rules (`firestore.rules`) to your Firebase project before running in production.

### Development

Start the Vite development server on port `3000`:

```bash
npm run dev
```

### Type-Checking & Production Build

```bash
npm run lint
npm run build
```

---

## Firestore Security Rules

Security rules are defined in `firestore.rules` and linted via `eslint.config.mjs`:

```bash
npx eslint firestore.rules
```

The rules enforce verified-email authentication, strict coach vs. athlete role permissions, field-level schema validation, immutable ownership fields, server-validated timestamps, and query-level data isolation. Review and customize the rules to match your team's deployment policy before sharing broadly.
