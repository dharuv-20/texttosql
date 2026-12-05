# Text-to-SQL with a Clarification Engine

Interactive Next.js + React.js showcase prototype for **Text-to-SQL with a Clarification Engine using Java** (B.Tech CSE Project-II, Dronacharya College of Engineering, Gurugram).

## Features
- **Interactive Query Workspace**: Demonstrates metric, time, comparison, and scope ambiguity detection before SQL execution (`0 SELECTs` during clarification, preserved constraints such as `year=2025` across turns).
- **Dual Mode Engine**: Switch between **Full Java / LLM Mode** (TC01–TC08, natural phrasing, security/schema gates) and **Strict PoC (Appendix B)** deterministic grammar.
- **Technical Inspector**: Live **Jackson `QueryIntent` JSON**, parameterized PostgreSQL statements, 5-point `SqlValidator` audit, and **JDBC Statement Trace**.
- **Database & Sensitivity Simulator**: Interactive 4-table schema (`customers`, `orders`, `products`, `order_items`) and Section 5.4 sensitivity runs (`450 → 800`, `450 → 950` tie, `450 → 951` flip, `Empty 2025`).
- **Verification & Metrics Suite**: Automated 17-case verification runner (`POC-01`–`POC-09`, `TC01`–`TC08`, Security checks) and Table 5.2 comparison against direct Text-to-SQL.
- **Architecture & Java Blueprint**: Interactive workflow diagram and reference Spring Boot / Jackson / JDBC code modules.

## Running Locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.
