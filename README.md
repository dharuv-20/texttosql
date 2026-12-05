# Text-to-SQL with a Clarification Engine

Enterprise analytics interface for **Text-to-SQL with a Clarification Engine using Java, Spring Boot, PostgreSQL, and Jackson**.

## Core Capabilities
- **Query Workspace**: Detects metric, time, comparison, and scope ambiguity before SQL execution (`0 SELECTs` during clarification while preserving constraints such as `year=2025` across turns).
- **Dual Execution Modes**: Switch between **Semantic NLU Mode** and **Strict Grammar Mode**.
- **Technical Inspector**: Live **Jackson `QueryIntent` JSON**, parameterized PostgreSQL statements, 5-point `SqlValidator` security audit, and **JDBC Statement Trace**.
- **Schema & Data Explorer**: 4-table relational schema (`customers`, `orders`, `products`, `order_items`) with switchable dataset profiles for tie-breaking, margin flips, and empty-period checks.
- **Test Suite & Benchmarks**: Automated 17-case regression & security suite alongside evaluation measures comparing against direct Text-to-SQL.
- **System Architecture**: Interactive clarification pipeline and reference Spring Boot / Jackson / JDBC modules.

## Running Locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.
