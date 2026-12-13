# MarketLab frontend

MarketLab uses React and TypeScript, with Vite for development and production builds. The existing stylesheet and SVG artwork are kept in the source.

## Run locally

Use Node 22.12 or newer. From the repository root, install the locked frontend dependencies and build the page FastAPI serves.

```sh
npm --prefix frontend ci
npm --prefix frontend run build
bash scripts/run_backend.sh
```

Open `http://127.0.0.1:8000` with the backend running. For frontend development, run `npm --prefix frontend run dev` in a second terminal and open the address Vite prints. Vite proxies `/api` to `http://127.0.0.1:8000`. Set `MARKETLAB_API_ORIGIN` when using a different local backend address.

Edit the files under `src/`. A Vite build writes to `dist/`, then `publish.mjs` inlines the script and stylesheet into `frontend/index.html` and replaces it atomically. Keep the generated page with its source changes so the existing FastAPI root route can serve a fresh checkout. The app loads its assets locally.

## Architecture

- `main.tsx` owns the shell and hash navigation. `Overview.tsx`, `Holdings.tsx`, and `Accounts.tsx` render the three existing views. `components.tsx` holds shared UI.
- `usePortfolio.ts` owns account and holding reads, form submissions, and account selection. `useMarketData.ts` owns quote, valuation, and snapshot requests and their in-session state.
- `api.ts` defines the types and the existing relative API paths under `/api/v1`. Share quantities and returned dollar values stay as strings. No external state store or router is required.

**Refresh snapshot** updates the Overview total, account allocation, holding
values, and latest prices. Allocation uses the account rows from the same
snapshot. When quotes are missing, affected accounts show a labeled priced
subtotal and the missing tickers. Allocation percentages require a complete
snapshot with a positive total. Account amounts are displayed to cents from
the snapshot's numeric account values.
When Finnhub rate limits a quote request, refresh stops and previously loaded
values remain visible.

The opening-holding form searches for US tickers after a short pause in typing.
Choose a result by click or with the arrow keys and Enter. The form also accepts
a manually entered ticker. Search uses `/api/v1/matching-symbols` and shows
separate messages for no matches and a failed lookup.

Use **Rename** on an investment account to edit its display name. A successful
rename refreshes the account options and holding labels while retaining the
selected account and its positions. The API reports conflicting names.

Use **Record a buy** on Holdings to log a purchase made at your broker. Enter
the exact share quantity and USD fill price per share. Current holdings include
recorded buys, and each fill appears in **Buy activity**. This first slice
lists purchases in the order they were recorded.

An existing database needs the ledger upgrade before accepting buys. Stop the
backend and make a backup before running the upgrade. Pass the database path
explicitly:

```sh
cd backend
.venv/bin/python -B -m database.migrate /absolute/path/to/marketlab.db
```

A fresh database created from `backend/database/schema.sql` already has the
tables. The upgrade preserves opening holdings and their IDs.

## Checks

```sh
npm --prefix frontend run typecheck
npm --prefix frontend run build
npm --prefix frontend test
```

The browser check uses the installed backend environment and Chrome, a disposable SQLite database, and a simulated quote provider. It starts its own loopback backend. Set `MARKETLAB_CHROME` if Chrome is installed outside the default macOS location.
