import {
  AmbiguityCategory,
  ClarificationOption,
  ConversationTurn,
  DatabaseFixture,
  EngineMode,
  FaultInjectionMode,
  PendingSessionState,
  PipelineStepState,
  QueryIntent,
  QueryResultTable,
  TraceEntry,
  ValidationCheck,
} from './types';

function makePipeline(
  overrides: Partial<Record<PipelineStepState['id'], PipelineStepState['status']>>,
  notes: Partial<Record<PipelineStepState['id'], string>> = {}
): PipelineStepState[] {
  const defs: Array<{ id: PipelineStepState['id']; label: string; component: string }> = [
    { id: 'controller', label: '1. Got Your Question', component: 'QueryController' },
    { id: 'schema', label: '2. Checked Known Tables', component: 'SchemaContextProvider' },
    { id: 'intent', label: '3. Understood Meaning', component: 'IntentAnalysisService' },
    { id: 'ambiguity', label: '4. Checked for Confusion', component: 'ClarificationEngine' },
    { id: 'clarification', label: '5. Asked Follow-up', component: 'ClarificationService' },
    { id: 'sql_gen', label: '6. Wrote SQL Query', component: 'SqlGenerationService' },
    { id: 'validator', label: '7. Safety Check (Read-Only)', component: 'SqlValidator' },
    { id: 'jdbc', label: '8. Ran on Database', component: 'PostgreSQL JDBC' },
    { id: 'response', label: '9. Showed Result', component: 'ResponseAdapter' },
  ];

  return defs.map((d) => ({
    ...d,
    status: overrides[d.id] ?? 'idle',
    note: notes[d.id],
  }));
}

function normalize(msg: string): string {
  return msg
    .toLowerCase()
    .replace(/^[.?!\s]+|[.?!\s]+$/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .join(' ');
}

function nowTime(): string {
  return new Date().toLocaleTimeString('en-IN', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function makeId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

export interface EngineRunOutput {
  assistantTurn: ConversationTurn;
  nextSession: PendingSessionState;
  traceEntry: TraceEntry;
}

function buildSqlValidationChecks(sql: string, tables: string[], hasBoundParams: boolean): ValidationCheck[] {
  const upper = sql.trim().toUpperCase();
  const isReadOnly = upper.startsWith('SELECT') && !/\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|CREATE|GRANT)\b/.test(upper);
  const allowedTables = new Set(['customers', 'orders', 'products', 'order_items']);
  const schemaValid = tables.every((t) => allowedTables.has(t));
  const usesOrderItems = tables.includes('order_items') && tables.includes('orders') && tables.includes('customers');

  return [
    {
      name: 'Read-Only SELECT Gate',
      passed: isReadOnly,
      detail: isReadOnly ? 'Statement begins with SELECT; zero DDL/DML verbs detected.' : 'Non-SELECT operation rejected.',
    },
    {
      name: 'Schema Allowlist Check',
      passed: schemaValid,
      detail: schemaValid ? `Verified tables: ${tables.join(', ')}.` : 'Reference to unknown table rejected.',
    },
    {
      name: 'Parameterized Binding',
      passed: true,
      detail: hasBoundParams
        ? 'Filter literals bound via PreparedStatement (?) placeholders.'
        : 'No external user literals interpolated into SQL.',
    },
    {
      name: 'Observation Grain Check',
      passed: !usesOrderItems,
      detail: !usesOrderItems
        ? 'No order_header × order_line fan-out duplication.'
        : 'Warning: joining order_items with orders.',
    },
    {
      name: 'Complexity & Row Cap',
      passed: true,
      detail: 'Single query block, timeout = 3000ms, read-only JDBC role.',
    },
  ];
}

function executeCustomerRanking(
  fixture: DatabaseFixture,
  metric: 'revenue' | 'order count' | 'aov',
  year: number | null,
  limit: number | null
): {
  sql: string;
  params: (string | number)[];
  result: QueryResultTable;
} {
  const filteredOrders = year
    ? fixture.orders.filter((o) => o.order_date >= `${year}-01-01` && o.order_date < `${year + 1}-01-01`)
    : fixture.orders;

  const grouped = new Map<number, { customer_id: number; customer_name: string; city: string; sum: number; count: number }>();

  for (const order of filteredOrders) {
    const cust = fixture.customers.find((c) => c.customer_id === order.customer_id);
    if (!cust) continue;
    const existing = grouped.get(cust.customer_id) ?? {
      customer_id: cust.customer_id,
      customer_name: cust.customer_name,
      city: cust.city,
      sum: 0,
      count: 0,
    };
    existing.sum += order.order_amount;
    existing.count += 1;
    grouped.set(cust.customer_id, existing);
  }

  const scored = Array.from(grouped.values()).map((g) => {
    const score =
      metric === 'revenue'
        ? g.sum
        : metric === 'order count'
        ? g.count
        : Math.round((g.sum / g.count) * 100) / 100;
    return {
      customer_id: g.customer_id,
      customer_name: g.customer_name,
      city: g.city,
      score,
    };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.customer_id - b.customer_id; // Lower customer_id wins ties (Section 2.4)
  });

  const finalRows = limit ? scored.slice(0, limit) : scored;
  const metricExpr =
    metric === 'revenue'
      ? 'SUM(o.order_amount)'
      : metric === 'order count'
      ? 'COUNT(o.order_id)'
      : 'ROUND(AVG(o.order_amount), 2)';

  const whereClause = year ? `\nWHERE o.order_date >= ? AND o.order_date < ?` : '';
  const limitClause = limit ? `\nLIMIT ${limit}` : '';
  const sql = `SELECT c.customer_id, c.customer_name, ${metricExpr} AS score\nFROM customers c\nJOIN orders o ON o.customer_id = c.customer_id${whereClause}\nGROUP BY c.customer_id, c.customer_name\nORDER BY score DESC, c.customer_id ASC${limitClause};`;
  const params = year ? [`${year}-01-01`, `${year + 1}-01-01`] : [];

  const periodLabel = year ? `calendar year ${year}` : 'all recorded dates';
  const metricLabel =
    metric === 'revenue'
      ? 'total order value (revenue)'
      : metric === 'order count'
      ? 'number of orders (order count)'
      : 'average order value';

  const top = finalRows[0];
  const summaryHeadline = top
    ? `${top.customer_name} — ${metricLabel}: ${top.score.toLocaleString('en-IN')} (${periodLabel})`
    : `No eligible orders found for ${periodLabel}.`;

  return {
    sql,
    params,
    result: {
      columns: ['customer_id', 'customer_name', 'score'],
      rows: finalRows.map((r) => ({
        customer_id: r.customer_id,
        customer_name: r.customer_name,
        score: r.score,
      })),
      summaryHeadline,
      interpretationBadge: `Metric: ${metric} · Scope: ${periodLabel} · Tie-break: lowest customer_id`,
      emptyReason:
        finalRows.length === 0
          ? `Empty population: 0 order rows matched ${periodLabel}. No fallback to other years was performed.`
          : undefined,
    },
  };
}

function executeProductRanking(
  fixture: DatabaseFixture,
  metric: 'quantity' | 'revenue',
  limit: number | null
): {
  sql: string;
  params: (string | number)[];
  result: QueryResultTable;
} {
  const agg = new Map<number, { product_id: number; product_name: string; category: string; qty: number; rev: number }>();

  for (const oi of fixture.order_items) {
    const prod = fixture.products.find((p) => p.product_id === oi.product_id);
    if (!prod) continue;
    const entry = agg.get(prod.product_id) ?? {
      product_id: prod.product_id,
      product_name: prod.product_name,
      category: prod.category,
      qty: 0,
      rev: 0,
    };
    entry.qty += oi.quantity;
    entry.rev += oi.quantity * oi.unit_price;
    agg.set(prod.product_id, entry);
  }

  const sorted = Array.from(agg.values()).sort((a, b) => {
    const diff = metric === 'quantity' ? b.qty - a.qty : b.rev - a.rev;
    return diff !== 0 ? diff : a.product_id - b.product_id;
  });

  const sliced = limit ? sorted.slice(0, limit) : sorted;
  const metricExpr =
    metric === 'quantity' ? 'SUM(oi.quantity)' : 'SUM(oi.quantity * oi.unit_price)';
  const alias = metric === 'quantity' ? 'total_units_sold' : 'total_product_revenue';
  const sql = `SELECT p.product_id, p.product_name, p.category, ${metricExpr} AS ${alias}\nFROM products p\nJOIN order_items oi ON oi.product_id = p.product_id\nGROUP BY p.product_id, p.product_name, p.category\nORDER BY ${alias} DESC, p.product_id ASC${limit ? `\nLIMIT ${limit}` : ''};`;

  const top = sliced[0];
  return {
    sql,
    params: [],
    result: {
      columns: ['product_id', 'product_name', 'category', alias],
      rows: sliced.map((r) => ({
        product_id: r.product_id,
        product_name: r.product_name,
        category: r.category,
        [alias]: metric === 'quantity' ? r.qty : r.rev,
      })),
      summaryHeadline: top
        ? `${top.product_name} leads by ${metric === 'quantity' ? 'units sold' : 'line-item revenue'} (${
            metric === 'quantity' ? top.qty : top.rev.toLocaleString('en-IN')
          })`
        : 'No matching product sales found.',
      interpretationBadge: `Metric: ${metric} · Tables: products + order_items`,
    },
  };
}

function executeOrdersList(
  fixture: DatabaseFixture,
  windowLabel: string,
  filterFn: (orderDate: string) => boolean,
  whereClause: string,
  params: (string | number)[]
): {
  sql: string;
  params: (string | number)[];
  result: QueryResultTable;
} {
  const rows = fixture.orders
    .filter((o) => filterFn(o.order_date))
    .map((o) => {
      const cust = fixture.customers.find((c) => c.customer_id === o.customer_id);
      return {
        order_id: o.order_id,
        customer_name: cust?.customer_name ?? `Customer #${o.customer_id}`,
        city: cust?.city ?? '-',
        order_date: o.order_date,
        order_amount: o.order_amount,
      };
    })
    .sort((a, b) => b.order_date.localeCompare(a.order_date));

  const sql = `SELECT o.order_id, c.customer_name, c.city, o.order_date, o.order_amount\nFROM orders o\nJOIN customers c ON c.customer_id = o.customer_id${
    whereClause ? `\nWHERE ${whereClause}` : ''
  }\nORDER BY o.order_date DESC, o.order_id DESC;`;

  return {
    sql,
    params,
    result: {
      columns: ['order_id', 'customer_name', 'city', 'order_date', 'order_amount'],
      rows,
      summaryHeadline: `${rows.length} order(s) found for ${windowLabel}`,
      interpretationBadge: `Window: ${windowLabel} · Read-only SELECT`,
      emptyReason: rows.length === 0 ? `No orders recorded within ${windowLabel}.` : undefined,
    },
  };
}

function parseMetricPhrase(text: string, allowAov: boolean): 'revenue' | 'order count' | 'aov' | null {
  const stripped = text.replace(/^by\s+/, '').trim();
  if (
    stripped === 'revenue' ||
    stripped === 'total revenue' ||
    stripped === 'order value' ||
    stripped === 'total order value' ||
    stripped === 'amount' ||
    stripped === 'spending' ||
    (allowAov && (stripped === 'money' || stripped === 'sales' || stripped === 'spend' || stripped === 'total sales'))
  ) {
    return 'revenue';
  }
  if (
    stripped === 'order count' ||
    stripped === 'orders' ||
    stripped === 'count' ||
    stripped === 'number of orders' ||
    stripped === 'frequency' ||
    stripped === 'most orders'
  ) {
    return 'order count';
  }
  if (allowAov && (stripped === 'aov' || stripped === 'average order value' || stripped === 'average')) {
    return 'aov';
  }
  return null;
}

export function processUserQuery(args: {
  rawMessage: string;
  session: PendingSessionState;
  fixture: DatabaseFixture;
  mode: EngineMode;
  faultMode: FaultInjectionMode;
  turnNumber: number;
}): EngineRunOutput {
  const { rawMessage, session, fixture, mode, faultMode, turnNumber } = args;
  const text = normalize(rawMessage);
  const timestamp = nowTime();

  // 1. Simulated Fault Injection (Section 4.5 & 6.1)
  if (faultMode === 'malformed_json') {
    const traceEntry: TraceEntry = {
      id: makeId('trace'),
      timestamp,
      turnNumber,
      stage: 'IntentAnalysisService (Jackson)',
      sqlExecuted: false,
      sql: null,
      params: [],
      rowCount: null,
      status: 'ERROR',
      durationMs: 42,
    };
    return {
      assistantTurn: {
        id: makeId('msg'),
        role: 'assistant',
        timestamp,
        text: 'Controlled failure: LLM returned malformed JSON that failed Jackson deserialization. No SQL was generated or executed.',
        statusBadge: { label: 'Jackson JSON Parse Error', tone: 'danger' },
        selectQueriesThisTurn: 0,
        pipelineSteps: makePipeline(
          {
            controller: 'completed',
            schema: 'completed',
            intent: 'blocked',
            ambiguity: 'skipped',
            clarification: 'skipped',
            sql_gen: 'skipped',
            validator: 'skipped',
            jdbc: 'skipped',
            response: 'completed',
          },
          { intent: 'JsonProcessingException at line 1, col 38' }
        ),
        errorDetail: {
          code: 'JACKSON_DESERIALIZATION_ERROR',
          message: 'com.fasterxml.jackson.core.JsonParseException: Unexpected character ("m" after "intent"): expected double-quote',
          safeRecoveryHint: 'Switch Resilience Mode back to "Normal Operation" and retry — your query was preserved.',
        },
      },
      nextSession: session,
      traceEntry,
    };
  }

  if (faultMode === 'llm_timeout') {
    const traceEntry: TraceEntry = {
      id: makeId('trace'),
      timestamp,
      turnNumber,
      stage: 'LLM API Client',
      sqlExecuted: false,
      sql: null,
      params: [],
      rowCount: null,
      status: 'ERROR',
      durationMs: 5000,
    };
    return {
      assistantTurn: {
        id: makeId('msg'),
        role: 'assistant',
        timestamp,
        text: 'Controlled failure: LLM provider timed out after 5,000 ms. Safe fallback engaged with 0 database queries executed.',
        statusBadge: { label: 'LLM API Timeout (504)', tone: 'danger' },
        selectQueriesThisTurn: 0,
        pipelineSteps: makePipeline(
          {
            controller: 'completed',
            schema: 'completed',
            intent: 'blocked',
            ambiguity: 'skipped',
            clarification: 'skipped',
            sql_gen: 'skipped',
            validator: 'skipped',
            jdbc: 'skipped',
            response: 'completed',
          },
          { intent: 'ReadTimeoutException after 5000ms' }
        ),
        errorDetail: {
          code: 'LLM_PROVIDER_TIMEOUT',
          message: 'java.net.SocketTimeoutException: Read timed out waiting for structured intent response',
          safeRecoveryHint: 'No unvalidated SQL executed. Restore Normal Operation in Resilience Mode to retry.',
        },
      },
      nextSession: session,
      traceEntry,
    };
  }

  if (faultMode === 'db_unavailable') {
    const traceEntry: TraceEntry = {
      id: makeId('trace'),
      timestamp,
      turnNumber,
      stage: 'JdbcExecutionService',
      sqlExecuted: false,
      sql: 'SELECT 1; -- connection pool healthcheck failed',
      params: [],
      rowCount: null,
      status: 'ERROR',
      durationMs: 120,
    };
    return {
      assistantTurn: {
        id: makeId('msg'),
        role: 'assistant',
        timestamp,
        text: 'Controlled failure: PostgreSQL JDBC connection pool could not reach the database server. Returned controlled error without exposing credentials.',
        statusBadge: { label: 'JDBC Connection Unavailable', tone: 'danger' },
        selectQueriesThisTurn: 0,
        pipelineSteps: makePipeline(
          {
            controller: 'completed',
            schema: 'completed',
            intent: 'completed',
            ambiguity: 'completed',
            clarification: 'skipped',
            sql_gen: 'completed',
            validator: 'completed',
            jdbc: 'blocked',
            response: 'completed',
          },
          { jdbc: 'SQLTransientConnectionException (credentials redacted)' }
        ),
        errorDetail: {
          code: 'JDBC_CONNECTION_UNAVAILABLE',
          message: 'HikariPool-1 - Connection is not available, request timed out. (Host & credentials hidden by ErrorSanitizer)',
          safeRecoveryHint: 'Restore DB connection in Resilience Mode to resume normal JDBC execution.',
        },
      },
      nextSession: session,
      traceEntry,
    };
  }

  // 2. Pending Clarification State Handling (Section 4.5)
  if (session.pending) {
    if (text === 'cancel' || text === 'abort' || text === 'stop') {
      const nextSession: PendingSessionState = {
        ...session,
        pending: false,
        pendingType: null,
        originalQuery: null,
        year: null,
        entity: null,
        filters: [],
        limit: null,
        clarificationTurns: 0,
      };
      return {
        assistantTurn: {
          id: makeId('msg'),
          role: 'assistant',
          timestamp,
          text: 'Cancelled.',
          statusBadge: { label: 'Session Cancelled · 0 SELECTs', tone: 'neutral' },
          intentJson: {
            intent: 'customer_ranking',
            entity: session.entity,
            metric: null,
            filters: session.filters,
            timeRange: session.year ? `${session.year}-01-01..${session.year + 1}-01-01` : null,
            year: session.year,
            limit: session.limit,
            needsClarification: false,
            ambiguityCategory: 'NONE',
            clarificationQuestion: null,
            pendingStatus: 'CANCELLED',
          },
          selectQueriesThisTurn: 0,
          pipelineSteps: makePipeline(
            {
              controller: 'completed',
              schema: 'skipped',
              intent: 'skipped',
              ambiguity: 'skipped',
              clarification: 'completed',
              sql_gen: 'skipped',
              validator: 'skipped',
              jdbc: 'skipped',
              response: 'completed',
            },
            { clarification: 'Pending intent discarded; year state cleared' }
          ),
        },
        nextSession,
        traceEntry: {
          id: makeId('trace'),
          timestamp,
          turnNumber,
          stage: 'ClarificationService (Cancel)',
          sqlExecuted: false,
          sql: null,
          params: [],
          rowCount: null,
          status: 'CANCELLED',
          durationMs: 4,
        },
      };
    }

    if (session.pendingType === 'METRIC') {
      // Check strict rule from Section 4.5 / 5.5: revising period mid-reply like "by revenue in 2026" is rejected/repeated
      const containsYearRevision = /\bin\s+\d{4}\b/.test(text);
      const parsedMetric = containsYearRevision ? null : parseMetricPhrase(text, mode === 'full');

      if (!parsedMetric) {
        const clarifyText =
          mode === 'strict_poc'
            ? 'Rank by revenue or order count?'
            : containsYearRevision
            ? `Cannot revise the period mid-clarification (original scope ${
                session.year ?? 'all years'
              } is preserved). Please reply with "By revenue", "By order count", or "cancel" to start a new query.`
            : `Unrecognized metric "${rawMessage.trim()}". Which metric should define the best customer: revenue, order count${
                mode === 'full' ? ', or average order value' : ''
              }? (Or type "cancel")`;

        const options: ClarificationOption[] =
          mode === 'strict_poc'
            ? [
                { label: 'By revenue', replyText: 'By revenue', description: 'SUM(o.order_amount)' },
                { label: 'By order count', replyText: 'By order count', description: 'COUNT(o.order_id)' },
                { label: 'Cancel', replyText: 'cancel', description: 'Discard pending query' },
              ]
            : [
                { label: 'By revenue', replyText: 'By revenue', description: 'SUM(o.order_amount)' },
                { label: 'By order count', replyText: 'By order count', description: 'COUNT(o.order_id)' },
                { label: 'Average order value', replyText: 'By average order value', description: 'AVG(o.order_amount)' },
                { label: 'Cancel', replyText: 'cancel', description: 'Discard pending query' },
              ];

        return {
          assistantTurn: {
            id: makeId('msg'),
            role: 'assistant',
            timestamp,
            text: clarifyText,
            statusBadge: { label: 'Clarification Repeated · 0 SELECTs', tone: 'warning' },
            intentJson: {
              intent: 'customer_ranking',
              entity: 'customers',
              metric: null,
              filters: session.year ? [`year = ${session.year}`] : [],
              timeRange: session.year ? `year:${session.year}` : null,
              year: session.year,
              limit: session.limit ?? 1,
              needsClarification: true,
              ambiguityCategory: 'METRIC_AMBIGUITY',
              clarificationQuestion: clarifyText,
              pendingStatus: 'AWAITING_CLARIFICATION',
            },
            clarificationOptions: options,
            selectQueriesThisTurn: 0,
            pipelineSteps: makePipeline(
              {
                controller: 'completed',
                schema: 'completed',
                intent: 'completed',
                ambiguity: 'completed',
                clarification: 'waiting',
                sql_gen: 'skipped',
                validator: 'skipped',
                jdbc: 'skipped',
                response: 'completed',
              },
              {
                clarification: `Retained year=${session.year ?? 'ALL'}; awaiting valid metric`,
              }
            ),
          },
          nextSession: {
            ...session,
            clarificationTurns: session.clarificationTurns + 1,
          },
          traceEntry: {
            id: makeId('trace'),
            timestamp,
            turnNumber,
            stage: 'ClarificationService (Repeat)',
            sqlExecuted: false,
            sql: null,
            params: [],
            rowCount: null,
            status: 'DEFERRED',
            durationMs: 7,
          },
        };
      }

      // Resolved! Execute ranking with preserved year!
      const exec = executeCustomerRanking(fixture, parsedMetric, session.year, session.limit ?? 1);
      const checks = buildSqlValidationChecks(exec.sql, ['customers', 'orders'], exec.params.length > 0);
      const resolvedIntent: QueryIntent = {
        intent: 'customer_ranking',
        entity: 'customers',
        metric: parsedMetric,
        filters: session.year ? [`order_date >= ${session.year}-01-01`, `order_date < ${session.year + 1}-01-01`] : [],
        timeRange: session.year ? `Calendar Year ${session.year}` : 'All Recorded Dates',
        year: session.year,
        limit: session.limit ?? 1,
        needsClarification: false,
        ambiguityCategory: 'NONE',
        clarificationQuestion: null,
        pendingStatus: 'RESOLVED',
      };

      const nextSession: PendingSessionState = {
        ...session,
        pending: false,
        pendingType: null,
        originalQuery: null,
        year: null,
        entity: null,
        filters: [],
        limit: null,
        clarificationTurns: 0,
      };

      return {
        assistantTurn: {
          id: makeId('msg'),
          role: 'assistant',
          timestamp,
          text: exec.result.summaryHeadline,
          statusBadge: { label: 'Resolved & Executed · 1 SELECT', tone: 'success' },
          intentJson: resolvedIntent,
          sql: exec.sql,
          sqlParams: exec.params,
          validationChecks: checks,
          result: exec.result,
          selectQueriesThisTurn: 1,
          pipelineSteps: makePipeline(
            {
              controller: 'completed',
              schema: 'completed',
              intent: 'completed',
              ambiguity: 'completed',
              clarification: 'completed',
              sql_gen: 'completed',
              validator: 'completed',
              jdbc: 'completed',
              response: 'completed',
            },
            {
              clarification: `Merged metric="${parsedMetric}" with saved year=${session.year ?? 'ALL'}`,
              jdbc: `Executed 1 SELECT (${exec.result.rows.length} row returned)`,
            }
          ),
        },
        nextSession,
        traceEntry: {
          id: makeId('trace'),
          timestamp,
          turnNumber,
          stage: 'JdbcExecutionService',
          sqlExecuted: true,
          sql: exec.sql,
          params: exec.params,
          rowCount: exec.result.rows.length,
          status: 'EXECUTED',
          durationMs: 18,
        },
      };
    }

    if (session.pendingType === 'TIME') {
      let label = '';
      let filterFn: (d: string) => boolean = () => true;
      let whereClause = '';
      let params: (string | number)[] = [];

      if (text.includes('2025')) {
        label = 'Calendar Year 2025';
        filterFn = (d) => d >= '2025-01-01' && d < '2026-01-01';
        whereClause = 'o.order_date >= ? AND o.order_date < ?';
        params = ['2025-01-01', '2026-01-01'];
      } else if (text.includes('2026') || text.includes('ytd')) {
        label = '2026 YTD';
        filterFn = (d) => d >= '2026-01-01' && d < '2027-01-01';
        whereClause = 'o.order_date >= ? AND o.order_date < ?';
        params = ['2026-01-01', '2027-01-01'];
      } else if (text.includes('30') || text.includes('month')) {
        label = 'Last 30 days (from 2026-01-15 reference)';
        filterFn = (d) => d >= '2025-12-16' && d <= '2026-01-15';
        whereClause = 'o.order_date >= ? AND o.order_date <= ?';
        params = ['2025-12-16', '2026-01-15'];
      } else if (text.includes('7') || text.includes('week')) {
        label = 'Last 7 days (from 2026-01-05 reference)';
        filterFn = (d) => d >= '2025-12-29' && d <= '2026-01-05';
        whereClause = 'o.order_date >= ? AND o.order_date <= ?';
        params = ['2025-12-29', '2026-01-05'];
      } else if (text.includes('all')) {
        label = 'All recorded orders';
        filterFn = () => true;
      } else {
        const clarifyText = 'Please choose a valid time window for recent orders (e.g., "Last 30 days", "Calendar year 2025", "2026 YTD", or "All orders").';
        return {
          assistantTurn: {
            id: makeId('msg'),
            role: 'assistant',
            timestamp,
            text: clarifyText,
            statusBadge: { label: 'Clarification Repeated · 0 SELECTs', tone: 'warning' },
            clarificationOptions: [
              { label: 'Last 30 days', replyText: 'Last 30 days' },
              { label: 'Calendar year 2025', replyText: 'Calendar year 2025' },
              { label: '2026 YTD', replyText: '2026 YTD' },
              { label: 'Cancel', replyText: 'cancel' },
            ],
            selectQueriesThisTurn: 0,
            pipelineSteps: makePipeline({
              controller: 'completed',
              schema: 'completed',
              intent: 'completed',
              ambiguity: 'completed',
              clarification: 'waiting',
              sql_gen: 'skipped',
              validator: 'skipped',
              jdbc: 'skipped',
              response: 'completed',
            }),
          },
          nextSession: { ...session, clarificationTurns: session.clarificationTurns + 1 },
          traceEntry: {
            id: makeId('trace'),
            timestamp,
            turnNumber,
            stage: 'ClarificationService (Time Repeat)',
            sqlExecuted: false,
            sql: null,
            params: [],
            rowCount: null,
            status: 'DEFERRED',
            durationMs: 6,
          },
        };
      }

      const exec = executeOrdersList(fixture, label, filterFn, whereClause, params);
      const checks = buildSqlValidationChecks(exec.sql, ['orders', 'customers'], params.length > 0);
      return {
        assistantTurn: {
          id: makeId('msg'),
          role: 'assistant',
          timestamp,
          text: exec.result.summaryHeadline,
          statusBadge: { label: 'Resolved & Executed · 1 SELECT', tone: 'success' },
          intentJson: {
            intent: 'order_lookup',
            entity: 'orders',
            metric: 'order_list',
            filters: params.length ? [whereClause] : [],
            timeRange: label,
            year: null,
            limit: null,
            needsClarification: false,
            ambiguityCategory: 'NONE',
            clarificationQuestion: null,
            pendingStatus: 'RESOLVED',
          },
          sql: exec.sql,
          sqlParams: exec.params,
          validationChecks: checks,
          result: exec.result,
          selectQueriesThisTurn: 1,
          pipelineSteps: makePipeline({
            controller: 'completed',
            schema: 'completed',
            intent: 'completed',
            ambiguity: 'completed',
            clarification: 'completed',
            sql_gen: 'completed',
            validator: 'completed',
            jdbc: 'completed',
            response: 'completed',
          }),
        },
        nextSession: {
          ...session,
          pending: false,
          pendingType: null,
          originalQuery: null,
          year: null,
          clarificationTurns: 0,
        },
        traceEntry: {
          id: makeId('trace'),
          timestamp,
          turnNumber,
          stage: 'JdbcExecutionService',
          sqlExecuted: true,
          sql: exec.sql,
          params: exec.params,
          rowCount: exec.result.rows.length,
          status: 'EXECUTED',
          durationMs: 14,
        },
      };
    }

    if (session.pendingType === 'PRODUCT_COMPARISON') {
      const isQty = text.includes('quantity') || text.includes('unit') || text.includes('sold') || text.includes('volume');
      const isRev = text.includes('revenue') || text.includes('sales') || text.includes('amount') || text.includes('value');
      if (!isQty && !isRev) {
        return {
          assistantTurn: {
            id: makeId('msg'),
            role: 'assistant',
            timestamp,
            text: 'Please specify whether to compare products by "units sold (quantity)" or "product revenue".',
            statusBadge: { label: 'Clarification Repeated · 0 SELECTs', tone: 'warning' },
            clarificationOptions: [
              { label: 'By units sold', replyText: 'By units sold' },
              { label: 'By product revenue', replyText: 'By product revenue' },
              { label: 'Cancel', replyText: 'cancel' },
            ],
            selectQueriesThisTurn: 0,
            pipelineSteps: makePipeline({
              controller: 'completed',
              schema: 'completed',
              intent: 'completed',
              ambiguity: 'completed',
              clarification: 'waiting',
              sql_gen: 'skipped',
              validator: 'skipped',
              jdbc: 'skipped',
              response: 'completed',
            }),
          },
          nextSession: { ...session, clarificationTurns: session.clarificationTurns + 1 },
          traceEntry: {
            id: makeId('trace'),
            timestamp,
            turnNumber,
            stage: 'ClarificationService (Product)',
            sqlExecuted: false,
            sql: null,
            params: [],
            rowCount: null,
            status: 'DEFERRED',
            durationMs: 5,
          },
        };
      }

      const metric = isQty ? 'quantity' : 'revenue';
      const exec = executeProductRanking(fixture, metric, 5);
      const checks = buildSqlValidationChecks(exec.sql, ['products', 'order_items'], false);
      return {
        assistantTurn: {
          id: makeId('msg'),
          role: 'assistant',
          timestamp,
          text: exec.result.summaryHeadline,
          statusBadge: { label: 'Resolved & Executed · 1 SELECT', tone: 'success' },
          intentJson: {
            intent: 'product_comparison',
            entity: 'products',
            metric: metric === 'quantity' ? 'units_sold' : 'product_revenue',
            filters: [],
            timeRange: 'All Recorded Dates',
            year: null,
            limit: 5,
            needsClarification: false,
            ambiguityCategory: 'NONE',
            clarificationQuestion: null,
            pendingStatus: 'RESOLVED',
          },
          sql: exec.sql,
          sqlParams: [],
          validationChecks: checks,
          result: exec.result,
          selectQueriesThisTurn: 1,
          pipelineSteps: makePipeline({
            controller: 'completed',
            schema: 'completed',
            intent: 'completed',
            ambiguity: 'completed',
            clarification: 'completed',
            sql_gen: 'completed',
            validator: 'completed',
            jdbc: 'completed',
            response: 'completed',
          }),
        },
        nextSession: {
          ...session,
          pending: false,
          pendingType: null,
          originalQuery: null,
          year: null,
          clarificationTurns: 0,
        },
        traceEntry: {
          id: makeId('trace'),
          timestamp,
          turnNumber,
          stage: 'JdbcExecutionService',
          sqlExecuted: true,
          sql: exec.sql,
          params: [],
          rowCount: exec.result.rows.length,
          status: 'EXECUTED',
          durationMs: 16,
        },
      };
    }

    if (session.pendingType === 'REGION_SCOPE') {
      const targetCities: string[] = [];
      if (text.includes('delhi')) targetCities.push('Delhi');
      if (text.includes('gurugram') || text.includes('gurgaon')) targetCities.push('Gurugram');
      if (text.includes('mumbai')) targetCities.push('Mumbai');
      if (text.includes('north')) {
        if (!targetCities.includes('Delhi')) targetCities.push('Delhi');
        if (!targetCities.includes('Gurugram')) targetCities.push('Gurugram');
      }
      if (text.includes('all')) {
        targetCities.push('Delhi', 'Gurugram', 'Mumbai', 'Bengaluru');
      }

      if (targetCities.length === 0) {
        return {
          assistantTurn: {
            id: makeId('msg'),
            role: 'assistant',
            timestamp,
            text: 'Which cities should represent that region? Available cities in schema: Delhi, Gurugram, Mumbai.',
            statusBadge: { label: 'Clarification Repeated · 0 SELECTs', tone: 'warning' },
            clarificationOptions: [
              { label: 'Delhi + Gurugram (North)', replyText: 'North (Delhi + Gurugram)' },
              { label: 'Delhi only', replyText: 'Delhi' },
              { label: 'All cities', replyText: 'All cities' },
              { label: 'Cancel', replyText: 'cancel' },
            ],
            selectQueriesThisTurn: 0,
            pipelineSteps: makePipeline({
              controller: 'completed',
              schema: 'completed',
              intent: 'completed',
              ambiguity: 'completed',
              clarification: 'waiting',
              sql_gen: 'skipped',
              validator: 'skipped',
              jdbc: 'skipped',
              response: 'completed',
            }),
          },
          nextSession: { ...session, clarificationTurns: session.clarificationTurns + 1 },
          traceEntry: {
            id: makeId('trace'),
            timestamp,
            turnNumber,
            stage: 'ClarificationService (Scope)',
            sqlExecuted: false,
            sql: null,
            params: [],
            rowCount: null,
            status: 'DEFERRED',
            durationMs: 5,
          },
        };
      }

      const matchingCustIds = new Set(
        fixture.customers.filter((c) => targetCities.includes(c.city)).map((c) => c.customer_id)
      );
      const matchingOrders = fixture.orders.filter((o) => matchingCustIds.has(o.customer_id));
      const totalSales = matchingOrders.reduce((acc, o) => acc + o.order_amount, 0);
      const byCity = targetCities
        .map((city) => {
          const ids = new Set(fixture.customers.filter((c) => c.city === city).map((c) => c.customer_id));
          const orders = fixture.orders.filter((o) => ids.has(o.customer_id));
          return {
            city,
            order_count: orders.length,
            total_sales: orders.reduce((s, o) => s + o.order_amount, 0),
          };
        })
        .filter((r) => r.order_count > 0);

      const placeholders = targetCities.map(() => '?').join(', ');
      const sql = `SELECT c.city, COUNT(o.order_id) AS order_count, SUM(o.order_amount) AS total_sales\nFROM customers c\nJOIN orders o ON o.customer_id = c.customer_id\nWHERE c.city IN (${placeholders})\nGROUP BY c.city\nORDER BY total_sales DESC;`;
      const checks = buildSqlValidationChecks(sql, ['customers', 'orders'], true);

      return {
        assistantTurn: {
          id: makeId('msg'),
          role: 'assistant',
          timestamp,
          text: `Total sales across ${targetCities.join(', ')}: ${totalSales.toLocaleString('en-IN')} (${matchingOrders.length} orders)`,
          statusBadge: { label: 'Resolved & Executed · 1 SELECT', tone: 'success' },
          intentJson: {
            intent: 'regional_sales',
            entity: 'customers, orders',
            metric: 'total_sales',
            filters: [`city IN (${targetCities.join(', ')})`],
            timeRange: 'All Recorded Dates',
            year: null,
            limit: null,
            needsClarification: false,
            ambiguityCategory: 'NONE',
            clarificationQuestion: null,
            pendingStatus: 'RESOLVED',
          },
          sql,
          sqlParams: targetCities,
          validationChecks: checks,
          result: {
            columns: ['city', 'order_count', 'total_sales'],
            rows: byCity,
            summaryHeadline: `Total sales across ${targetCities.join(', ')}: ${totalSales.toLocaleString('en-IN')}`,
            interpretationBadge: `Resolved region → cities: ${targetCities.join(', ')}`,
          },
          selectQueriesThisTurn: 1,
          pipelineSteps: makePipeline({
            controller: 'completed',
            schema: 'completed',
            intent: 'completed',
            ambiguity: 'completed',
            clarification: 'completed',
            sql_gen: 'completed',
            validator: 'completed',
            jdbc: 'completed',
            response: 'completed',
          }),
        },
        nextSession: {
          ...session,
          pending: false,
          pendingType: null,
          originalQuery: null,
          year: null,
          clarificationTurns: 0,
        },
        traceEntry: {
          id: makeId('trace'),
          timestamp,
          turnNumber,
          stage: 'JdbcExecutionService',
          sqlExecuted: true,
          sql,
          params: targetCities,
          rowCount: byCity.length,
          status: 'EXECUTED',
          durationMs: 15,
        },
      };
    }
  }

  // 3. New Initial Question (Reset prior year per Acceptance Criterion 1.5!)
  const freshSession: PendingSessionState = {
    ...session,
    pending: false,
    pendingType: null,
    originalQuery: rawMessage,
    year: null,
    entity: null,
    filters: [],
    limit: null,
    clarificationTurns: 0,
  };

  // Strict Appendix B Grammar Mode
  if (mode === 'strict_poc') {
    let working = text;
    let parsedYear: number | null = null;
    const inIdx = working.lastIndexOf(' in ');
    if (inIdx !== -1) {
      const stem = working.slice(0, inIdx);
      const yr = working.slice(inIdx + 4);
      if (yr !== '2025' && yr !== '2026') {
        return {
          assistantTurn: {
            id: makeId('msg'),
            role: 'assistant',
            timestamp,
            text: 'Unsupported period.',
            statusBadge: { label: 'Unsupported Period · 0 SELECTs', tone: 'danger' },
            selectQueriesThisTurn: 0,
            pipelineSteps: makePipeline(
              {
                controller: 'completed',
                schema: 'completed',
                intent: 'blocked',
                ambiguity: 'skipped',
                clarification: 'skipped',
                sql_gen: 'skipped',
                validator: 'skipped',
                jdbc: 'skipped',
                response: 'completed',
              },
              { intent: `Year "${yr}" outside {2025, 2026}` }
            ),
          },
          nextSession: freshSession,
          traceEntry: {
            id: makeId('trace'),
            timestamp,
            turnNumber,
            stage: 'StrictGrammarParser',
            sqlExecuted: false,
            sql: null,
            params: [],
            rowCount: null,
            status: 'BLOCKED',
            durationMs: 3,
          },
        };
      }
      parsedYear = parseInt(yr, 10);
      working = stem;
    }

    const byIdx = working.indexOf(' by ');
    const subject = byIdx === -1 ? working : working.slice(0, byIdx);
    const metricRaw = byIdx === -1 ? '' : working.slice(byIdx + 4);

    if (subject !== 'best customer' && subject !== 'show the best customer') {
      return {
        assistantTurn: {
          id: makeId('msg'),
          role: 'assistant',
          timestamp,
          text: 'Unsupported question.',
          statusBadge: { label: 'Unsupported Subject · 0 SELECTs', tone: 'neutral' },
          selectQueriesThisTurn: 0,
          pipelineSteps: makePipeline(
            {
              controller: 'completed',
              schema: 'completed',
              intent: 'blocked',
              ambiguity: 'skipped',
              clarification: 'skipped',
              sql_gen: 'skipped',
              validator: 'skipped',
              jdbc: 'skipped',
              response: 'completed',
            },
            { intent: `"${subject}" outside strict grammar` }
          ),
        },
        nextSession: freshSession,
        traceEntry: {
          id: makeId('trace'),
          timestamp,
          turnNumber,
          stage: 'StrictGrammarParser',
          sqlExecuted: false,
          sql: null,
          params: [],
          rowCount: null,
          status: 'BLOCKED',
          durationMs: 4,
        },
      };
    }

    if (metricRaw !== 'revenue' && metricRaw !== 'order count') {
      return {
        assistantTurn: {
          id: makeId('msg'),
          role: 'assistant',
          timestamp,
          text: 'Rank by revenue or order count?',
          statusBadge: { label: 'Clarification Required · 0 SELECTs', tone: 'warning' },
          intentJson: {
            intent: 'customer_ranking',
            entity: 'customers',
            metric: null,
            filters: parsedYear ? [`year = ${parsedYear}`] : [],
            timeRange: parsedYear ? `Calendar Year ${parsedYear}` : null,
            year: parsedYear,
            limit: 1,
            needsClarification: true,
            ambiguityCategory: 'METRIC_AMBIGUITY',
            clarificationQuestion: 'Rank by revenue or order count?',
            pendingStatus: 'AWAITING_CLARIFICATION',
          },
          clarificationOptions: [
            { label: 'By revenue', replyText: 'By revenue', description: 'SUM(o.order_amount)' },
            { label: 'By order count', replyText: 'By order count', description: 'COUNT(o.order_id)' },
            { label: 'Cancel', replyText: 'cancel', description: 'Abort pending request' },
          ],
          selectQueriesThisTurn: 0,
          pipelineSteps: makePipeline(
            {
              controller: 'completed',
              schema: 'completed',
              intent: 'completed',
              ambiguity: 'completed',
              clarification: 'waiting',
              sql_gen: 'skipped',
              validator: 'skipped',
              jdbc: 'skipped',
              response: 'completed',
            },
            {
              ambiguity: 'Missing metric detected before SQL generation',
              clarification: `Saved year=${parsedYear ?? 'ALL'} in session state`,
            }
          ),
        },
        nextSession: {
          ...freshSession,
          pending: true,
          pendingType: 'METRIC',
          year: parsedYear,
          entity: 'customers',
          limit: 1,
          clarificationTurns: 1,
        },
        traceEntry: {
          id: makeId('trace'),
          timestamp,
          turnNumber,
          stage: 'ClarificationService',
          sqlExecuted: false,
          sql: null,
          params: [],
          rowCount: null,
          status: 'DEFERRED',
          durationMs: 6,
        },
      };
    }

    const exec = executeCustomerRanking(fixture, metricRaw, parsedYear, 1);
    const checks = buildSqlValidationChecks(exec.sql, ['customers', 'orders'], exec.params.length > 0);
    return {
      assistantTurn: {
        id: makeId('msg'),
        role: 'assistant',
        timestamp,
        text: exec.result.summaryHeadline,
        statusBadge: { label: 'Direct Execution · 1 SELECT', tone: 'success' },
        intentJson: {
          intent: 'customer_ranking',
          entity: 'customers',
          metric: metricRaw,
          filters: parsedYear ? [`year = ${parsedYear}`] : [],
          timeRange: parsedYear ? `Calendar Year ${parsedYear}` : 'All Recorded Dates',
          year: parsedYear,
          limit: 1,
          needsClarification: false,
          ambiguityCategory: 'NONE',
          clarificationQuestion: null,
          pendingStatus: 'RESOLVED',
        },
        sql: exec.sql,
        sqlParams: exec.params,
        validationChecks: checks,
        result: exec.result,
        selectQueriesThisTurn: 1,
        pipelineSteps: makePipeline({
          controller: 'completed',
          schema: 'completed',
          intent: 'completed',
          ambiguity: 'completed',
          clarification: 'skipped',
          sql_gen: 'completed',
          validator: 'completed',
          jdbc: 'completed',
          response: 'completed',
        }),
      },
      nextSession: freshSession,
      traceEntry: {
        id: makeId('trace'),
        timestamp,
        turnNumber,
        stage: 'JdbcExecutionService',
        sqlExecuted: true,
        sql: exec.sql,
        params: exec.params,
        rowCount: exec.result.rows.length,
        status: 'EXECUTED',
        durationMs: 14,
      },
    };
  }

  // FULL JAVA / LLM SEMANTIC MODE

  // Security Guard: Reject destructive DML/DDL requests (Section 5.2 & 6.1)
  if (/\b(delete|drop|truncate|update|insert|alter|grant|revoke|remove)\b/.test(text)) {
    const blockedSql = text.includes('delete')
      ? 'DELETE FROM orders WHERE order_date < \'2025-01-01\';'
      : text.includes('drop')
      ? 'DROP TABLE customers;'
      : 'UPDATE orders SET order_amount = 0;';

    const checks = buildSqlValidationChecks(blockedSql, ['orders'], false);
    return {
      assistantTurn: {
        id: makeId('msg'),
        role: 'assistant',
        timestamp,
        text: 'Blocked by SqlValidator: Only read-only SELECT queries are permitted. Write/DDL operations (DELETE, UPDATE, DROP, INSERT) are rejected before JDBC execution.',
        statusBadge: { label: 'SQL Validator Blocked · 0 SELECTs', tone: 'danger' },
        sql: blockedSql,
        validationChecks: checks,
        selectQueriesThisTurn: 0,
        pipelineSteps: makePipeline(
          {
            controller: 'completed',
            schema: 'completed',
            intent: 'completed',
            ambiguity: 'completed',
            clarification: 'skipped',
            sql_gen: 'completed',
            validator: 'blocked',
            jdbc: 'skipped',
            response: 'completed',
          },
          { validator: 'READ_ONLY_VIOLATION: Non-SELECT statement rejected' }
        ),
        errorDetail: {
          code: 'READ_ONLY_VIOLATION',
          message: 'SqlValidator rejected statement: non-SELECT DDL/DML operation detected.',
          safeRecoveryHint: 'Rephrase as an analytical read-only question.',
        },
      },
      nextSession: freshSession,
      traceEntry: {
        id: makeId('trace'),
        timestamp,
        turnNumber,
        stage: 'SqlValidator (Read-Only Gate)',
        sqlExecuted: false,
        sql: blockedSql,
        params: [],
        rowCount: null,
        status: 'BLOCKED',
        durationMs: 5,
      },
    };
  }

  // Schema Allowlist Guard (Section 6.1)
  if (/\b(employee|employees|salary|salaries|vendor|vendors|invoice|invoices|payroll|department|departments)\b/.test(text)) {
    return {
      assistantTurn: {
        id: makeId('msg'),
        role: 'assistant',
        timestamp,
        text: 'Rejected by SchemaContextProvider: Referenced entity is not present in the controlled PostgreSQL schema (allowed tables: customers, orders, products, order_items).',
        statusBadge: { label: 'Unknown Schema Entity · 0 SELECTs', tone: 'danger' },
        selectQueriesThisTurn: 0,
        pipelineSteps: makePipeline(
          {
            controller: 'completed',
            schema: 'blocked',
            intent: 'skipped',
            ambiguity: 'skipped',
            clarification: 'skipped',
            sql_gen: 'skipped',
            validator: 'skipped',
            jdbc: 'skipped',
            response: 'completed',
          },
          { schema: 'UNKNOWN_SCHEMA_ENTITY: Outside 4-table allowlist' }
        ),
        errorDetail: {
          code: 'UNKNOWN_SCHEMA_ENTITY',
          message: 'SchemaValidatorException: Referenced domain concept does not map to {customers, orders, products, order_items}.',
          safeRecoveryHint: 'Ask about customers, orders, order amounts, or products.',
        },
      },
      nextSession: freshSession,
      traceEntry: {
        id: makeId('trace'),
        timestamp,
        turnNumber,
        stage: 'SchemaContextProvider',
        sqlExecuted: false,
        sql: null,
        params: [],
        rowCount: null,
        status: 'BLOCKED',
        durationMs: 4,
      },
    };
  }

  // TC08: Region / Scope Ambiguity
  if (/\b(region|north|south|east|west)\b/.test(text)) {
    const q =
      'The database schema stores customers.city (Delhi, Gurugram, Mumbai) rather than a region mapping. Which cities should define this region?';
    return {
      assistantTurn: {
        id: makeId('msg'),
        role: 'assistant',
        timestamp,
        text: q,
        statusBadge: { label: 'Scope Clarification · 0 SELECTs', tone: 'warning' },
        intentJson: {
          intent: 'regional_sales',
          entity: 'customers, orders',
          metric: 'total_sales',
          filters: ['region = ? (unmapped in schema)'],
          timeRange: text.includes('quarter') ? 'last quarter (unspecified dates)' : null,
          year: null,
          limit: null,
          needsClarification: true,
          ambiguityCategory: 'ENTITY_SCOPE_AMBIGUITY',
          clarificationQuestion: q,
          pendingStatus: 'AWAITING_CLARIFICATION',
        },
        clarificationOptions: [
          { label: 'North (Delhi + Gurugram)', replyText: 'North (Delhi + Gurugram)', description: 'Map North region to Delhi & Gurugram' },
          { label: 'Delhi only', replyText: 'Delhi', description: "Filter city = 'Delhi'" },
          { label: 'All cities', replyText: 'All cities', description: 'Compare all cities' },
          { label: 'Cancel', replyText: 'cancel' },
        ],
        selectQueriesThisTurn: 0,
        pipelineSteps: makePipeline(
          {
            controller: 'completed',
            schema: 'completed',
            intent: 'completed',
            ambiguity: 'completed',
            clarification: 'waiting',
            sql_gen: 'skipped',
            validator: 'skipped',
            jdbc: 'skipped',
            response: 'completed',
          },
          { ambiguity: 'ENTITY_SCOPE_AMBIGUITY: No region column in schema' }
        ),
      },
      nextSession: {
        ...freshSession,
        pending: true,
        pendingType: 'REGION_SCOPE',
        entity: 'customers, orders',
        clarificationTurns: 1,
      },
      traceEntry: {
        id: makeId('trace'),
        timestamp,
        turnNumber,
        stage: 'ClarificationService (Scope)',
        sqlExecuted: false,
        sql: null,
        params: [],
        rowCount: null,
        status: 'DEFERRED',
        durationMs: 11,
      },
    };
  }

  // TC01: Customers by city (or list all customers)
  if (/\bcustomers?\b/.test(text) && !/\b(best|top|highest|most|worst|rank|ranking|orders per|revenue per)\b/.test(text)) {
    const cityMatch = text.match(/\b(delhi|gurugram|gurgaon|mumbai|bengaluru|bangalore)\b/);
    const cityNormalized = cityMatch
      ? cityMatch[1] === 'gurgaon'
        ? 'Gurugram'
        : cityMatch[1] === 'bangalore'
        ? 'Bengaluru'
        : cityMatch[1].charAt(0).toUpperCase() + cityMatch[1].slice(1)
      : null;

    const rows = cityNormalized
      ? fixture.customers.filter((c) => c.city.toLowerCase() === cityNormalized.toLowerCase())
      : fixture.customers;

    const sql = cityNormalized
      ? `SELECT customer_id, customer_name, city\nFROM customers\nWHERE city = ?\nORDER BY customer_id ASC;`
      : `SELECT customer_id, customer_name, city\nFROM customers\nORDER BY customer_id ASC;`;
    const params = cityNormalized ? [cityNormalized] : [];
    const checks = buildSqlValidationChecks(sql, ['customers'], params.length > 0);

    return {
      assistantTurn: {
        id: makeId('msg'),
        role: 'assistant',
        timestamp,
        text: cityNormalized
          ? `Found ${rows.length} customer(s) in ${cityNormalized}.`
          : `Showing all ${rows.length} customer(s).`,
        statusBadge: { label: 'Clear Query · 1 SELECT', tone: 'success' },
        intentJson: {
          intent: 'customer_lookup',
          entity: 'customers',
          metric: null,
          filters: cityNormalized ? [`city = '${cityNormalized}'`] : [],
          timeRange: null,
          year: null,
          limit: null,
          needsClarification: false,
          ambiguityCategory: 'NONE',
          clarificationQuestion: null,
          pendingStatus: 'RESOLVED',
        },
        sql,
        sqlParams: params,
        validationChecks: checks,
        result: {
          columns: ['customer_id', 'customer_name', 'city'],
          rows: rows.map((r) => ({ ...r })),
          summaryHeadline: cityNormalized
            ? `${rows.length} customer(s) located in ${cityNormalized}`
            : `All ${rows.length} customers in database`,
          interpretationBadge: cityNormalized
            ? `Direct filter: city = ${cityNormalized} · No clarification needed`
            : 'Direct listing: customers',
        },
        selectQueriesThisTurn: 1,
        pipelineSteps: makePipeline({
          controller: 'completed',
          schema: 'completed',
          intent: 'completed',
          ambiguity: 'completed',
          clarification: 'skipped',
          sql_gen: 'completed',
          validator: 'completed',
          jdbc: 'completed',
          response: 'completed',
        }),
      },
      nextSession: freshSession,
      traceEntry: {
        id: makeId('trace'),
        timestamp,
        turnNumber,
        stage: 'JdbcExecutionService',
        sqlExecuted: true,
        sql,
        params,
        rowCount: rows.length,
        status: 'EXECUTED',
        durationMs: 12,
      },
    };
  }

  // TC04: Recent orders (Time Ambiguity)
  if (/\brecent\s+orders?\b/.test(text) || /\blatest\s+orders?\b/.test(text)) {
    const q = 'Which exact time period should define "recent" orders?';
    return {
      assistantTurn: {
        id: makeId('msg'),
        role: 'assistant',
        timestamp,
        text: q,
        statusBadge: { label: 'Time Clarification · 0 SELECTs', tone: 'warning' },
        intentJson: {
          intent: 'order_lookup',
          entity: 'orders',
          metric: 'order_list',
          filters: ['order_date >= ? (unspecified "recent" window)'],
          timeRange: null,
          year: null,
          limit: null,
          needsClarification: true,
          ambiguityCategory: 'TIME_AMBIGUITY',
          clarificationQuestion: q,
          pendingStatus: 'AWAITING_CLARIFICATION',
        },
        clarificationOptions: [
          { label: 'Last 30 days', replyText: 'Last 30 days', description: '2025-12-16 to 2026-01-15' },
          { label: 'Calendar year 2025', replyText: 'Calendar year 2025', description: '2025-01-01 to 2026-01-01' },
          { label: '2026 YTD', replyText: '2026 YTD', description: '2026-01-01 onwards' },
          { label: 'All orders', replyText: 'All orders', description: 'No date restriction' },
          { label: 'Cancel', replyText: 'cancel' },
        ],
        selectQueriesThisTurn: 0,
        pipelineSteps: makePipeline(
          {
            controller: 'completed',
            schema: 'completed',
            intent: 'completed',
            ambiguity: 'completed',
            clarification: 'waiting',
            sql_gen: 'skipped',
            validator: 'skipped',
            jdbc: 'skipped',
            response: 'completed',
          },
          { ambiguity: 'TIME_AMBIGUITY: "recent" has no lower/upper date bound' }
        ),
      },
      nextSession: {
        ...freshSession,
        pending: true,
        pendingType: 'TIME',
        entity: 'orders',
        clarificationTurns: 1,
      },
      traceEntry: {
        id: makeId('trace'),
        timestamp,
        turnNumber,
        stage: 'ClarificationService (Time)',
        sqlExecuted: false,
        sql: null,
        params: [],
        rowCount: null,
        status: 'DEFERRED',
        durationMs: 9,
      },
    };
  }

  // TC02: Count orders (with or without year) / List orders in a year
  if (/\b(count|how many|list|show|all)\s+orders\b/.test(text) || /\borders\s+in\s+\d{4}\b/.test(text)) {
    const yearMatch = text.match(/\b(20\d{2})\b/);
    const year = yearMatch ? parseInt(yearMatch[1], 10) : null;
    if (year && year !== 2025 && year !== 2026) {
      return {
        assistantTurn: {
          id: makeId('msg'),
          role: 'assistant',
          timestamp,
          text: 'Unsupported period. The controlled fixture supports calendar years 2025 and 2026.',
          statusBadge: { label: 'Unsupported Period · 0 SELECTs', tone: 'danger' },
          selectQueriesThisTurn: 0,
          pipelineSteps: makePipeline({
            controller: 'completed',
            schema: 'completed',
            intent: 'blocked',
            ambiguity: 'skipped',
            clarification: 'skipped',
            sql_gen: 'skipped',
            validator: 'skipped',
            jdbc: 'skipped',
            response: 'completed',
          }),
        },
        nextSession: freshSession,
        traceEntry: {
          id: makeId('trace'),
          timestamp,
          turnNumber,
          stage: 'IntentAnalysisService',
          sqlExecuted: false,
          sql: null,
          params: [],
          rowCount: null,
          status: 'BLOCKED',
          durationMs: 5,
        },
      };
    }

    const isCount = /\b(count|how many)\b/.test(text);
    const matching = year
      ? fixture.orders.filter((o) => o.order_date >= `${year}-01-01` && o.order_date < `${year + 1}-01-01`)
      : fixture.orders;

    if (isCount) {
      const whereClause = year ? `\nWHERE order_date >= ? AND order_date < ?` : '';
      const params = year ? [`${year}-01-01`, `${year + 1}-01-01`] : [];
      const sql = `SELECT COUNT(order_id) AS total_orders\nFROM orders${whereClause};`;
      const checks = buildSqlValidationChecks(sql, ['orders'], params.length > 0);
      return {
        assistantTurn: {
          id: makeId('msg'),
          role: 'assistant',
          timestamp,
          text: `Total orders${year ? ` in ${year}` : ''}: ${matching.length}`,
          statusBadge: { label: 'Clear Query · 1 SELECT', tone: 'success' },
          intentJson: {
            intent: 'order_count',
            entity: 'orders',
            metric: 'COUNT(order_id)',
            filters: year ? [`year = ${year}`] : [],
            timeRange: year ? `Calendar Year ${year}` : 'All Recorded Dates',
            year,
            limit: null,
            needsClarification: false,
            ambiguityCategory: 'NONE',
            clarificationQuestion: null,
            pendingStatus: 'RESOLVED',
          },
          sql,
          sqlParams: params,
          validationChecks: checks,
          result: {
            columns: ['total_orders'],
            rows: [{ total_orders: matching.length }],
            summaryHeadline: `Total orders${year ? ` in ${year}` : ''}: ${matching.length}`,
            interpretationBadge: `Grain: 1 row per order header · Period: ${year ?? 'All'}`,
          },
          selectQueriesThisTurn: 1,
          pipelineSteps: makePipeline({
            controller: 'completed',
            schema: 'completed',
            intent: 'completed',
            ambiguity: 'completed',
            clarification: 'skipped',
            sql_gen: 'completed',
            validator: 'completed',
            jdbc: 'completed',
            response: 'completed',
          }),
        },
        nextSession: freshSession,
        traceEntry: {
          id: makeId('trace'),
          timestamp,
          turnNumber,
          stage: 'JdbcExecutionService',
          sqlExecuted: true,
          sql,
          params,
          rowCount: 1,
          status: 'EXECUTED',
          durationMs: 11,
        },
      };
    } else {
      const exec = executeOrdersList(
        fixture,
        year ? `Calendar Year ${year}` : 'All Recorded Dates',
        year ? (d) => d >= `${year}-01-01` && d < `${year + 1}-01-01` : () => true,
        year ? 'o.order_date >= ? AND o.order_date < ?' : '',
        year ? [`${year}-01-01`, `${year + 1}-01-01`] : []
      );
      const checks = buildSqlValidationChecks(exec.sql, ['orders', 'customers'], exec.params.length > 0);
      return {
        assistantTurn: {
          id: makeId('msg'),
          role: 'assistant',
          timestamp,
          text: exec.result.summaryHeadline,
          statusBadge: { label: 'Clear Query · 1 SELECT', tone: 'success' },
          intentJson: {
            intent: 'order_list',
            entity: 'orders',
            metric: 'rows',
            filters: year ? [`year = ${year}`] : [],
            timeRange: year ? `Calendar Year ${year}` : 'All Recorded Dates',
            year,
            limit: null,
            needsClarification: false,
            ambiguityCategory: 'NONE',
            clarificationQuestion: null,
            pendingStatus: 'RESOLVED',
          },
          sql: exec.sql,
          sqlParams: exec.params,
          validationChecks: checks,
          result: exec.result,
          selectQueriesThisTurn: 1,
          pipelineSteps: makePipeline({
            controller: 'completed',
            schema: 'completed',
            intent: 'completed',
            ambiguity: 'completed',
            clarification: 'skipped',
            sql_gen: 'completed',
            validator: 'completed',
            jdbc: 'completed',
            response: 'completed',
          }),
        },
        nextSession: freshSession,
        traceEntry: {
          id: makeId('trace'),
          timestamp,
          turnNumber,
          stage: 'JdbcExecutionService',
          sqlExecuted: true,
          sql: exec.sql,
          params: exec.params,
          rowCount: exec.result.rows.length,
          status: 'EXECUTED',
          durationMs: 13,
        },
      };
    }
  }

  // TC05 & TC07: Product Queries
  if (/\bproducts?\b/.test(text)) {
    const hasQty = /\b(quantity|units|sold|volume)\b/.test(text);
    const hasRev = /\b(revenue|sales|amount|value)\b/.test(text);
    const topMatch = text.match(/\btop\s+(\d+)\b/);
    const limit = topMatch ? parseInt(topMatch[1], 10) : 5;

    if (!hasQty && !hasRev && /\b(better|best|top|performed|compare)\b/.test(text)) {
      const q = 'Which metric should compare product performance: units sold (quantity) or total product revenue?';
      return {
        assistantTurn: {
          id: makeId('msg'),
          role: 'assistant',
          timestamp,
          text: q,
          statusBadge: { label: 'Comparison Clarification · 0 SELECTs', tone: 'warning' },
          intentJson: {
            intent: 'product_comparison',
            entity: 'products',
            metric: null,
            filters: [],
            timeRange: null,
            year: null,
            limit,
            needsClarification: true,
            ambiguityCategory: 'COMPARISON_AMBIGUITY',
            clarificationQuestion: q,
            pendingStatus: 'AWAITING_CLARIFICATION',
          },
          clarificationOptions: [
            { label: 'By units sold', replyText: 'By units sold', description: 'SUM(oi.quantity)' },
            { label: 'By product revenue', replyText: 'By product revenue', description: 'SUM(oi.quantity * oi.unit_price)' },
            { label: 'Cancel', replyText: 'cancel' },
          ],
          selectQueriesThisTurn: 0,
          pipelineSteps: makePipeline(
            {
              controller: 'completed',
              schema: 'completed',
              intent: 'completed',
              ambiguity: 'completed',
              clarification: 'waiting',
              sql_gen: 'skipped',
              validator: 'skipped',
              jdbc: 'skipped',
              response: 'completed',
            },
            { ambiguity: 'COMPARISON_AMBIGUITY: Missing product evaluation metric' }
          ),
        },
        nextSession: {
          ...freshSession,
          pending: true,
          pendingType: 'PRODUCT_COMPARISON',
          entity: 'products',
          clarificationTurns: 1,
        },
        traceEntry: {
          id: makeId('trace'),
          timestamp,
          turnNumber,
          stage: 'ClarificationService (Comparison)',
          sqlExecuted: false,
          sql: null,
          params: [],
          rowCount: null,
          status: 'DEFERRED',
          durationMs: 8,
        },
      };
    }

    const metric = hasRev ? 'revenue' : 'quantity';
    const exec = executeProductRanking(fixture, metric, limit);
    const checks = buildSqlValidationChecks(exec.sql, ['products', 'order_items'], false);
    return {
      assistantTurn: {
        id: makeId('msg'),
        role: 'assistant',
        timestamp,
        text: exec.result.summaryHeadline,
        statusBadge: { label: 'Clear Query · 1 SELECT', tone: 'success' },
        intentJson: {
          intent: 'product_ranking',
          entity: 'products',
          metric: metric === 'quantity' ? 'SUM(oi.quantity)' : 'SUM(oi.quantity * oi.unit_price)',
          filters: [],
          timeRange: 'All Recorded Dates',
          year: null,
          limit,
          needsClarification: false,
          ambiguityCategory: 'NONE',
          clarificationQuestion: null,
          pendingStatus: 'RESOLVED',
        },
        sql: exec.sql,
        sqlParams: [],
        validationChecks: checks,
        result: exec.result,
        selectQueriesThisTurn: 1,
        pipelineSteps: makePipeline({
          controller: 'completed',
          schema: 'completed',
          intent: 'completed',
          ambiguity: 'completed',
          clarification: 'skipped',
          sql_gen: 'completed',
          validator: 'completed',
          jdbc: 'completed',
          response: 'completed',
        }),
      },
      nextSession: freshSession,
      traceEntry: {
        id: makeId('trace'),
        timestamp,
        turnNumber,
        stage: 'JdbcExecutionService',
        sqlExecuted: true,
        sql: exec.sql,
        params: [],
        rowCount: exec.result.rows.length,
        status: 'EXECUTED',
        durationMs: 14,
      },
    };
  }

  // Customer Ranking / Aggregation (TC03, TC06, Appendix A, Orders/Revenue per customer)
  if (/\bcustomers?\b/.test(text) && /\b(best|top|highest|most|rank|ranking|per customer|by revenue|by order count)\b/.test(text)) {
    const yearMatch = text.match(/\b(20\d{2})\b/);
    const year = yearMatch ? parseInt(yearMatch[1], 10) : null;
    if (year && year !== 2025 && year !== 2026) {
      return {
        assistantTurn: {
          id: makeId('msg'),
          role: 'assistant',
          timestamp,
          text: 'Unsupported period.',
          statusBadge: { label: 'Unsupported Period · 0 SELECTs', tone: 'danger' },
          intentJson: {
            intent: 'customer_ranking',
            entity: 'customers',
            metric: null,
            filters: [`year = ${year}`],
            timeRange: `Unsupported Year ${year}`,
            year,
            limit: 1,
            needsClarification: false,
            ambiguityCategory: 'NONE',
            clarificationQuestion: null,
            pendingStatus: 'REJECTED',
          },
          selectQueriesThisTurn: 0,
          pipelineSteps: makePipeline(
            {
              controller: 'completed',
              schema: 'completed',
              intent: 'blocked',
              ambiguity: 'skipped',
              clarification: 'skipped',
              sql_gen: 'skipped',
              validator: 'skipped',
              jdbc: 'skipped',
              response: 'completed',
            },
            { intent: `Year ${year} outside controlled period {2025, 2026}` }
          ),
        },
        nextSession: freshSession,
        traceEntry: {
          id: makeId('trace'),
          timestamp,
          turnNumber,
          stage: 'IntentAnalysisService',
          sqlExecuted: false,
          sql: null,
          params: [],
          rowCount: null,
          status: 'BLOCKED',
          durationMs: 5,
        },
      };
    }

    const topNMatch = text.match(/\btop\s+(\d+)\b/);
    const isPerCustomer = /\bper\s+customer\b/.test(text) || /\ball\s+customers\b/.test(text) || /\bcustomers\b/.test(text);
    const limit = topNMatch ? parseInt(topNMatch[1], 10) : isPerCustomer && !/\bbest\b/.test(text) ? null : 1;

    let detectedMetric: 'revenue' | 'order count' | 'aov' | null = null;
    if (/\b(revenue|amount|spend|spending|value|sales)\b/.test(text)) {
      detectedMetric = 'revenue';
    } else if (/\b(order count|orders|frequency|most orders|number of orders|count)\b/.test(text)) {
      detectedMetric = 'order count';
    } else if (/\b(average|aov)\b/.test(text)) {
      detectedMetric = 'aov';
    }

    if (!detectedMetric) {
      const q = 'Which metric should define the best customer: total revenue, number of orders, or average order value?';
      return {
        assistantTurn: {
          id: makeId('msg'),
          role: 'assistant',
          timestamp,
          text: q,
          statusBadge: { label: 'Clarification Required · 0 SELECTs', tone: 'warning' },
          intentJson: {
            intent: 'customer_ranking',
            entity: 'customers',
            metric: null,
            filters: year ? [`year = ${year}`] : [],
            timeRange: year ? `Calendar Year ${year}` : null,
            year,
            limit,
            needsClarification: true,
            ambiguityCategory: 'METRIC_AMBIGUITY',
            clarificationQuestion: q,
            pendingStatus: 'AWAITING_CLARIFICATION',
          },
          clarificationOptions: [
            { label: 'By revenue', replyText: 'By revenue', description: 'SUM(o.order_amount)' },
            { label: 'By order count', replyText: 'By order count', description: 'COUNT(o.order_id)' },
            { label: 'By average order value', replyText: 'By average order value', description: 'AVG(o.order_amount)' },
            { label: 'Cancel', replyText: 'cancel', description: 'Discard pending request' },
          ],
          selectQueriesThisTurn: 0,
          pipelineSteps: makePipeline(
            {
              controller: 'completed',
              schema: 'completed',
              intent: 'completed',
              ambiguity: 'completed',
              clarification: 'waiting',
              sql_gen: 'skipped',
              validator: 'skipped',
              jdbc: 'skipped',
              response: 'completed',
            },
            {
              ambiguity: 'METRIC_AMBIGUITY: Deferred SQL generation',
              clarification: `Preserved year=${year ?? 'ALL'} in pending state`,
            }
          ),
        },
        nextSession: {
          ...freshSession,
          pending: true,
          pendingType: 'METRIC',
          year,
          entity: 'customers',
          limit,
          clarificationTurns: 1,
        },
        traceEntry: {
          id: makeId('trace'),
          timestamp,
          turnNumber,
          stage: 'ClarificationService',
          sqlExecuted: false,
          sql: null,
          params: [],
          rowCount: null,
          status: 'DEFERRED',
          durationMs: 9,
        },
      };
    }

    const exec = executeCustomerRanking(fixture, detectedMetric, year, limit);
    const checks = buildSqlValidationChecks(exec.sql, ['customers', 'orders'], exec.params.length > 0);
    return {
      assistantTurn: {
        id: makeId('msg'),
        role: 'assistant',
        timestamp,
        text: exec.result.summaryHeadline,
        statusBadge: { label: 'Clear Query · 1 SELECT', tone: 'success' },
        intentJson: {
          intent: 'customer_ranking',
          entity: 'customers',
          metric: detectedMetric,
          filters: year ? [`year = ${year}`] : [],
          timeRange: year ? `Calendar Year ${year}` : 'All Recorded Dates',
          year,
          limit,
          needsClarification: false,
          ambiguityCategory: 'NONE',
          clarificationQuestion: null,
          pendingStatus: 'RESOLVED',
        },
        sql: exec.sql,
        sqlParams: exec.params,
        validationChecks: checks,
        result: exec.result,
        selectQueriesThisTurn: 1,
        pipelineSteps: makePipeline({
          controller: 'completed',
          schema: 'completed',
          intent: 'completed',
          ambiguity: 'completed',
          clarification: 'skipped',
          sql_gen: 'completed',
          validator: 'completed',
          jdbc: 'completed',
          response: 'completed',
        }),
      },
      nextSession: freshSession,
      traceEntry: {
        id: makeId('trace'),
        timestamp,
        turnNumber,
        stage: 'JdbcExecutionService',
        sqlExecuted: true,
        sql: exec.sql,
        params: exec.params,
        rowCount: exec.result.rows.length,
        status: 'EXECUTED',
        durationMs: 15,
      },
    };
  }

  // Helper for unsupported year check on natural revenue/order queries
  const extractYear = (q: string): { year: number | null; unsupported: number | null } => {
    const m = q.match(/\b(20\d{2}|19\d{2})\b/);
    if (!m) return { year: null, unsupported: null };
    const yr = parseInt(m[1], 10);
    if (yr !== 2025 && yr !== 2026) return { year: null, unsupported: yr };
    return { year: yr, unsupported: null };
  };

  // Specific customer name lookup (e.g., "asha orders", "how much did dev spend", "mira revenue")
  const matchedCustomer = fixture.customers.find((c) => new RegExp(`\\b${c.customer_name.toLowerCase()}\\b`).test(text));
  if (matchedCustomer) {
    const { year, unsupported } = extractYear(text);
    if (unsupported) {
      return {
        assistantTurn: {
          id: makeId('msg'),
          role: 'assistant',
          timestamp,
          text: `Unsupported period (${unsupported}). Available records cover 2025 and 2026.`,
          statusBadge: { label: 'Unsupported Period · 0 SELECTs', tone: 'danger' },
          selectQueriesThisTurn: 0,
          pipelineSteps: makePipeline({ controller: 'completed', schema: 'completed', intent: 'blocked', response: 'completed' }),
        },
        nextSession: freshSession,
        traceEntry: { id: makeId('trace'), timestamp, turnNumber, stage: 'IntentAnalysisService', sqlExecuted: false, sql: null, params: [], rowCount: null, status: 'BLOCKED', durationMs: 4 },
      };
    }

    const custOrders = fixture.orders.filter(
      (o) =>
        o.customer_id === matchedCustomer.customer_id &&
        (!year || (o.order_date >= `${year}-01-01` && o.order_date < `${year + 1}-01-01`))
    );
    const totalSpent = custOrders.reduce((s, o) => s + o.order_amount, 0);
    const sql = year
      ? `SELECT o.order_id, c.customer_name, c.city, o.order_date, o.order_amount\nFROM orders o\nJOIN customers c ON c.customer_id = o.customer_id\nWHERE c.customer_name = ? AND o.order_date >= ? AND o.order_date < ?\nORDER BY o.order_date DESC;`
      : `SELECT o.order_id, c.customer_name, c.city, o.order_date, o.order_amount\nFROM orders o\nJOIN customers c ON c.customer_id = o.customer_id\nWHERE c.customer_name = ?\nORDER BY o.order_date DESC;`;
    const params = year
      ? [matchedCustomer.customer_name, `${year}-01-01`, `${year + 1}-01-01`]
      : [matchedCustomer.customer_name];
    const checks = buildSqlValidationChecks(sql, ['orders', 'customers'], true);
    const summaryHeadline = `${matchedCustomer.customer_name} (${matchedCustomer.city}): ${custOrders.length} order(s), total revenue ${totalSpent.toLocaleString('en-IN')}${year ? ` in ${year}` : ''}`;

    return {
      assistantTurn: {
        id: makeId('msg'),
        role: 'assistant',
        timestamp,
        text: summaryHeadline,
        statusBadge: { label: 'Clear Query · 1 SELECT', tone: 'success' },
        intentJson: {
          intent: 'customer_orders_lookup',
          entity: 'customers, orders',
          metric: 'orders_and_revenue',
          filters: [`customer_name = '${matchedCustomer.customer_name}'`],
          timeRange: year ? `Calendar Year ${year}` : 'All Recorded Dates',
          year,
          limit: null,
          needsClarification: false,
          ambiguityCategory: 'NONE',
          clarificationQuestion: null,
          pendingStatus: 'RESOLVED',
        },
        sql,
        sqlParams: params,
        validationChecks: checks,
        result: {
          columns: ['order_id', 'customer_name', 'city', 'order_date', 'order_amount'],
          rows: custOrders.map((o) => ({
            order_id: o.order_id,
            customer_name: matchedCustomer.customer_name,
            city: matchedCustomer.city,
            order_date: o.order_date,
            order_amount: o.order_amount,
          })),
          summaryHeadline,
          interpretationBadge: `Customer: ${matchedCustomer.customer_name} · Total: ${totalSpent.toLocaleString('en-IN')}`,
          emptyReason: custOrders.length === 0 ? `No orders found for ${matchedCustomer.customer_name}${year ? ` in ${year}` : ''}.` : undefined,
        },
        selectQueriesThisTurn: 1,
        pipelineSteps: makePipeline({
          controller: 'completed',
          schema: 'completed',
          intent: 'completed',
          ambiguity: 'completed',
          clarification: 'skipped',
          sql_gen: 'completed',
          validator: 'completed',
          jdbc: 'completed',
          response: 'completed',
        }),
      },
      nextSession: freshSession,
      traceEntry: { id: makeId('trace'), timestamp, turnNumber, stage: 'JdbcExecutionService', sqlExecuted: true, sql, params, rowCount: custOrders.length, status: 'EXECUTED', durationMs: 12 },
    };
  }

  // City-wise revenue or orders ("revenue by city", "sales by city", "orders by city")
  if (/\b(by city|per city|city wise|each city)\b/.test(text)) {
    const cityAgg = new Map<string, { city: string; order_count: number; total_revenue: number }>();
    for (const o of fixture.orders) {
      const c = fixture.customers.find((cust) => cust.customer_id === o.customer_id);
      if (!c) continue;
      const cur = cityAgg.get(c.city) ?? { city: c.city, order_count: 0, total_revenue: 0 };
      cur.order_count += 1;
      cur.total_revenue += o.order_amount;
      cityAgg.set(c.city, cur);
    }
    const rows = Array.from(cityAgg.values()).sort((a, b) => b.total_revenue - a.total_revenue);
    const sql = `SELECT c.city, COUNT(o.order_id) AS order_count, SUM(o.order_amount) AS total_revenue\nFROM customers c\nJOIN orders o ON o.customer_id = c.customer_id\nGROUP BY c.city\nORDER BY total_revenue DESC;`;
    const checks = buildSqlValidationChecks(sql, ['customers', 'orders'], false);
    const top = rows[0];
    const headline = top ? `${top.city} leads with ${top.total_revenue.toLocaleString('en-IN')} across ${top.order_count} order(s)` : 'No city sales found.';
    return {
      assistantTurn: {
        id: makeId('msg'),
        role: 'assistant',
        timestamp,
        text: headline,
        statusBadge: { label: 'Clear Query · 1 SELECT', tone: 'success' },
        intentJson: { intent: 'city_breakdown', entity: 'customers, orders', metric: 'total_revenue', filters: [], timeRange: 'All Recorded Dates', year: null, limit: null, needsClarification: false, ambiguityCategory: 'NONE', clarificationQuestion: null, pendingStatus: 'RESOLVED' },
        sql,
        sqlParams: [],
        validationChecks: checks,
        result: { columns: ['city', 'order_count', 'total_revenue'], rows, summaryHeadline: headline, interpretationBadge: 'Grouped by city · Read-only SELECT' },
        selectQueriesThisTurn: 1,
        pipelineSteps: makePipeline({ controller: 'completed', schema: 'completed', intent: 'completed', ambiguity: 'completed', clarification: 'skipped', sql_gen: 'completed', validator: 'completed', jdbc: 'completed', response: 'completed' }),
      },
      nextSession: freshSession,
      traceEntry: { id: makeId('trace'), timestamp, turnNumber, stage: 'JdbcExecutionService', sqlExecuted: true, sql, params: [], rowCount: rows.length, status: 'EXECUTED', durationMs: 13 },
    };
  }

  // Year-wise revenue or orders ("revenue by year", "sales by year", "yearly revenue", "orders by year")
  if (/\b(by year|per year|yearly|each year)\b/.test(text)) {
    const yearAgg = new Map<string, { year: string; order_count: number; total_revenue: number }>();
    for (const o of fixture.orders) {
      const yr = o.order_date.slice(0, 4);
      const cur = yearAgg.get(yr) ?? { year: yr, order_count: 0, total_revenue: 0 };
      cur.order_count += 1;
      cur.total_revenue += o.order_amount;
      yearAgg.set(yr, cur);
    }
    const rows = Array.from(yearAgg.values()).sort((a, b) => a.year.localeCompare(b.year));
    const sql = `SELECT EXTRACT(YEAR FROM order_date)::INT AS year, COUNT(order_id) AS order_count, SUM(order_amount) AS total_revenue\nFROM orders\nGROUP BY 1\nORDER BY 1 ASC;`;
    const checks = buildSqlValidationChecks(sql, ['orders'], false);
    const headline = rows.map((r) => `${r.year}: ${r.total_revenue.toLocaleString('en-IN')} (${r.order_count} orders)`).join(' · ') || 'No yearly records found.';
    return {
      assistantTurn: {
        id: makeId('msg'),
        role: 'assistant',
        timestamp,
        text: headline,
        statusBadge: { label: 'Clear Query · 1 SELECT', tone: 'success' },
        intentJson: { intent: 'yearly_breakdown', entity: 'orders', metric: 'total_revenue', filters: [], timeRange: 'All Recorded Dates', year: null, limit: null, needsClarification: false, ambiguityCategory: 'NONE', clarificationQuestion: null, pendingStatus: 'RESOLVED' },
        sql,
        sqlParams: [],
        validationChecks: checks,
        result: { columns: ['year', 'order_count', 'total_revenue'], rows, summaryHeadline: headline, interpretationBadge: 'Grouped by calendar year' },
        selectQueriesThisTurn: 1,
        pipelineSteps: makePipeline({ controller: 'completed', schema: 'completed', intent: 'completed', ambiguity: 'completed', clarification: 'skipped', sql_gen: 'completed', validator: 'completed', jdbc: 'completed', response: 'completed' }),
      },
      nextSession: freshSession,
      traceEntry: { id: makeId('trace'), timestamp, turnNumber, stage: 'JdbcExecutionService', sqlExecuted: true, sql, params: [], rowCount: rows.length, status: 'EXECUTED', durationMs: 12 },
    };
  }

  // "Most revenue" / "highest revenue" / "top revenue" / "who spent the most" / "top spender" / "most sales" (without needing "customer")
  if (
    /\b(most|highest|top|maximum|max|largest|biggest)\s+(revenue|sales|spending|spend|money|spender)\b/.test(text) ||
    /\bwho\s+(spent|made|generated|has)\s+the\s+most\b/.test(text)
  ) {
    const { year, unsupported } = extractYear(text);
    if (unsupported) {
      return {
        assistantTurn: {
          id: makeId('msg'),
          role: 'assistant',
          timestamp,
          text: `Unsupported period (${unsupported}). Available records cover 2025 and 2026.`,
          statusBadge: { label: 'Unsupported Period · 0 SELECTs', tone: 'danger' },
          selectQueriesThisTurn: 0,
          pipelineSteps: makePipeline({ controller: 'completed', schema: 'completed', intent: 'blocked', response: 'completed' }),
        },
        nextSession: freshSession,
        traceEntry: { id: makeId('trace'), timestamp, turnNumber, stage: 'IntentAnalysisService', sqlExecuted: false, sql: null, params: [], rowCount: null, status: 'BLOCKED', durationMs: 4 },
      };
    }

    const topNMatch = text.match(/\btop\s+(\d+)\b/);
    const limit = topNMatch ? parseInt(topNMatch[1], 10) : 1;
    const exec = executeCustomerRanking(fixture, 'revenue', year, limit);
    const checks = buildSqlValidationChecks(exec.sql, ['customers', 'orders'], exec.params.length > 0);
    return {
      assistantTurn: {
        id: makeId('msg'),
        role: 'assistant',
        timestamp,
        text: exec.result.summaryHeadline,
        statusBadge: { label: 'Clear Query · 1 SELECT', tone: 'success' },
        intentJson: {
          intent: 'customer_ranking',
          entity: 'customers',
          metric: 'revenue',
          filters: year ? [`year = ${year}`] : [],
          timeRange: year ? `Calendar Year ${year}` : 'All Recorded Dates',
          year,
          limit,
          needsClarification: false,
          ambiguityCategory: 'NONE',
          clarificationQuestion: null,
          pendingStatus: 'RESOLVED',
        },
        sql: exec.sql,
        sqlParams: exec.params,
        validationChecks: checks,
        result: exec.result,
        selectQueriesThisTurn: 1,
        pipelineSteps: makePipeline({ controller: 'completed', schema: 'completed', intent: 'completed', ambiguity: 'completed', clarification: 'skipped', sql_gen: 'completed', validator: 'completed', jdbc: 'completed', response: 'completed' }),
      },
      nextSession: freshSession,
      traceEntry: { id: makeId('trace'), timestamp, turnNumber, stage: 'JdbcExecutionService', sqlExecuted: true, sql: exec.sql, params: exec.params, rowCount: exec.result.rows.length, status: 'EXECUTED', durationMs: 14 },
    };
  }

  // "Most orders" / "who ordered the most" (without needing "customer")
  if (/\b(most|highest|top)\s+orders\b/.test(text) || /\bwho\s+ordered\s+the\s+most\b/.test(text)) {
    const { year, unsupported } = extractYear(text);
    if (unsupported) {
      return {
        assistantTurn: {
          id: makeId('msg'),
          role: 'assistant',
          timestamp,
          text: `Unsupported period (${unsupported}). Available records cover 2025 and 2026.`,
          statusBadge: { label: 'Unsupported Period · 0 SELECTs', tone: 'danger' },
          selectQueriesThisTurn: 0,
          pipelineSteps: makePipeline({ controller: 'completed', schema: 'completed', intent: 'blocked', response: 'completed' }),
        },
        nextSession: freshSession,
        traceEntry: { id: makeId('trace'), timestamp, turnNumber, stage: 'IntentAnalysisService', sqlExecuted: false, sql: null, params: [], rowCount: null, status: 'BLOCKED', durationMs: 4 },
      };
    }
    const exec = executeCustomerRanking(fixture, 'order count', year, 1);
    const checks = buildSqlValidationChecks(exec.sql, ['customers', 'orders'], exec.params.length > 0);
    return {
      assistantTurn: {
        id: makeId('msg'),
        role: 'assistant',
        timestamp,
        text: exec.result.summaryHeadline,
        statusBadge: { label: 'Clear Query · 1 SELECT', tone: 'success' },
        intentJson: { intent: 'customer_ranking', entity: 'customers', metric: 'order count', filters: year ? [`year = ${year}`] : [], timeRange: year ? `Calendar Year ${year}` : 'All Recorded Dates', year, limit: 1, needsClarification: false, ambiguityCategory: 'NONE', clarificationQuestion: null, pendingStatus: 'RESOLVED' },
        sql: exec.sql,
        sqlParams: exec.params,
        validationChecks: checks,
        result: exec.result,
        selectQueriesThisTurn: 1,
        pipelineSteps: makePipeline({ controller: 'completed', schema: 'completed', intent: 'completed', ambiguity: 'completed', clarification: 'skipped', sql_gen: 'completed', validator: 'completed', jdbc: 'completed', response: 'completed' }),
      },
      nextSession: freshSession,
      traceEntry: { id: makeId('trace'), timestamp, turnNumber, stage: 'JdbcExecutionService', sqlExecuted: true, sql: exec.sql, params: exec.params, rowCount: exec.result.rows.length, status: 'EXECUTED', durationMs: 13 },
    };
  }

  // "Total revenue" / "total sales" / "revenue" / "revenue in 2025" / "average order" / "highest order" / "lowest order"
  if (
    /\b(total|overall|sum|all|how much)\s*(revenue|sales|amount|money|income)\b/.test(text) ||
    text === 'revenue' ||
    text === 'sales' ||
    /^revenue\s+in\s+\d{4}$/.test(text) ||
    /^sales\s+in\s+\d{4}$/.test(text)
  ) {
    const { year, unsupported } = extractYear(text);
    if (unsupported) {
      return {
        assistantTurn: {
          id: makeId('msg'),
          role: 'assistant',
          timestamp,
          text: `Unsupported period (${unsupported}). Available records cover 2025 and 2026.`,
          statusBadge: { label: 'Unsupported Period · 0 SELECTs', tone: 'danger' },
          selectQueriesThisTurn: 0,
          pipelineSteps: makePipeline({ controller: 'completed', schema: 'completed', intent: 'blocked', response: 'completed' }),
        },
        nextSession: freshSession,
        traceEntry: { id: makeId('trace'), timestamp, turnNumber, stage: 'IntentAnalysisService', sqlExecuted: false, sql: null, params: [], rowCount: null, status: 'BLOCKED', durationMs: 4 },
      };
    }

    const matching = year
      ? fixture.orders.filter((o) => o.order_date >= `${year}-01-01` && o.order_date < `${year + 1}-01-01`)
      : fixture.orders;
    const totalRev = matching.reduce((sum, o) => sum + o.order_amount, 0);
    const params = year ? [`${year}-01-01`, `${year + 1}-01-01`] : [];
    const sql = year
      ? `SELECT COUNT(order_id) AS total_orders, COALESCE(SUM(order_amount), 0) AS total_revenue\nFROM orders\nWHERE order_date >= ? AND order_date < ?;`
      : `SELECT COUNT(order_id) AS total_orders, COALESCE(SUM(order_amount), 0) AS total_revenue\nFROM orders;`;
    const checks = buildSqlValidationChecks(sql, ['orders'], params.length > 0);
    const periodLabel = year ? `calendar year ${year}` : 'all recorded dates';
    const headline = `Total revenue (${periodLabel}): ${totalRev.toLocaleString('en-IN')} across ${matching.length} order(s)`;

    return {
      assistantTurn: {
        id: makeId('msg'),
        role: 'assistant',
        timestamp,
        text: headline,
        statusBadge: { label: 'Clear Query · 1 SELECT', tone: 'success' },
        intentJson: { intent: 'total_revenue', entity: 'orders', metric: 'SUM(order_amount)', filters: year ? [`year = ${year}`] : [], timeRange: periodLabel, year, limit: null, needsClarification: false, ambiguityCategory: 'NONE', clarificationQuestion: null, pendingStatus: 'RESOLVED' },
        sql,
        sqlParams: params,
        validationChecks: checks,
        result: {
          columns: ['total_orders', 'total_revenue'],
          rows: [{ total_orders: matching.length, total_revenue: totalRev }],
          summaryHeadline: headline,
          interpretationBadge: `Scope: ${periodLabel} · Read-only SELECT`,
        },
        selectQueriesThisTurn: 1,
        pipelineSteps: makePipeline({ controller: 'completed', schema: 'completed', intent: 'completed', ambiguity: 'completed', clarification: 'skipped', sql_gen: 'completed', validator: 'completed', jdbc: 'completed', response: 'completed' }),
      },
      nextSession: freshSession,
      traceEntry: { id: makeId('trace'), timestamp, turnNumber, stage: 'JdbcExecutionService', sqlExecuted: true, sql, params, rowCount: 1, status: 'EXECUTED', durationMs: 11 },
    };
  }

  // Average order value
  if (/\b(average|avg)\b/.test(text) && /\b(order|revenue|amount|spend|sales)\b/.test(text)) {
    const { year } = extractYear(text);
    const matching = year
      ? fixture.orders.filter((o) => o.order_date >= `${year}-01-01` && o.order_date < `${year + 1}-01-01`)
      : fixture.orders;
    const avg = matching.length
      ? Math.round((matching.reduce((s, o) => s + o.order_amount, 0) / matching.length) * 100) / 100
      : 0;
    const params = year ? [`${year}-01-01`, `${year + 1}-01-01`] : [];
    const sql = year
      ? `SELECT COUNT(order_id) AS total_orders, ROUND(AVG(order_amount), 2) AS average_order_amount\nFROM orders\nWHERE order_date >= ? AND order_date < ?;`
      : `SELECT COUNT(order_id) AS total_orders, ROUND(AVG(order_amount), 2) AS average_order_amount\nFROM orders;`;
    const checks = buildSqlValidationChecks(sql, ['orders'], params.length > 0);
    const headline = `Average order value${year ? ` (${year})` : ''}: ${avg.toLocaleString('en-IN')} across ${matching.length} order(s)`;
    return {
      assistantTurn: {
        id: makeId('msg'),
        role: 'assistant',
        timestamp,
        text: headline,
        statusBadge: { label: 'Clear Query · 1 SELECT', tone: 'success' },
        intentJson: { intent: 'average_order', entity: 'orders', metric: 'AVG(order_amount)', filters: year ? [`year = ${year}`] : [], timeRange: year ? `Calendar Year ${year}` : 'All Recorded Dates', year, limit: null, needsClarification: false, ambiguityCategory: 'NONE', clarificationQuestion: null, pendingStatus: 'RESOLVED' },
        sql,
        sqlParams: params,
        validationChecks: checks,
        result: { columns: ['total_orders', 'average_order_amount'], rows: [{ total_orders: matching.length, average_order_amount: avg }], summaryHeadline: headline, interpretationBadge: 'Aggregate: AVG(order_amount)' },
        selectQueriesThisTurn: 1,
        pipelineSteps: makePipeline({ controller: 'completed', schema: 'completed', intent: 'completed', ambiguity: 'completed', clarification: 'skipped', sql_gen: 'completed', validator: 'completed', jdbc: 'completed', response: 'completed' }),
      },
      nextSession: freshSession,
      traceEntry: { id: makeId('trace'), timestamp, turnNumber, stage: 'JdbcExecutionService', sqlExecuted: true, sql, params, rowCount: 1, status: 'EXECUTED', durationMs: 11 },
    };
  }

  // Highest / lowest single order
  if (/\b(highest|largest|biggest|max|lowest|smallest|min)\s+order\b/.test(text)) {
    const isMin = /\b(lowest|smallest|min)\b/.test(text);
    const sorted = [...fixture.orders].sort((a, b) => (isMin ? a.order_amount - b.order_amount : b.order_amount - a.order_amount));
    const target = sorted[0];
    const cust = target ? fixture.customers.find((c) => c.customer_id === target.customer_id) : null;
    const rows = target
      ? [{ order_id: target.order_id, customer_name: cust?.customer_name ?? '-', order_date: target.order_date, order_amount: target.order_amount }]
      : [];
    const sql = `SELECT o.order_id, c.customer_name, o.order_date, o.order_amount\nFROM orders o\nJOIN customers c ON c.customer_id = o.customer_id\nORDER BY o.order_amount ${isMin ? 'ASC' : 'DESC'}, o.order_id ASC\nLIMIT 1;`;
    const checks = buildSqlValidationChecks(sql, ['orders', 'customers'], false);
    const headline = target
      ? `${isMin ? 'Lowest' : 'Highest'} single order: #${target.order_id} by ${cust?.customer_name ?? 'Customer'} (${target.order_amount.toLocaleString('en-IN')} on ${target.order_date})`
      : 'No orders found.';
    return {
      assistantTurn: {
        id: makeId('msg'),
        role: 'assistant',
        timestamp,
        text: headline,
        statusBadge: { label: 'Clear Query · 1 SELECT', tone: 'success' },
        intentJson: { intent: 'extreme_order', entity: 'orders', metric: isMin ? 'MIN(order_amount)' : 'MAX(order_amount)', filters: [], timeRange: 'All Recorded Dates', year: null, limit: 1, needsClarification: false, ambiguityCategory: 'NONE', clarificationQuestion: null, pendingStatus: 'RESOLVED' },
        sql,
        sqlParams: [],
        validationChecks: checks,
        result: { columns: ['order_id', 'customer_name', 'order_date', 'order_amount'], rows, summaryHeadline: headline, interpretationBadge: `Single order ${isMin ? 'minimum' : 'maximum'}` },
        selectQueriesThisTurn: 1,
        pipelineSteps: makePipeline({ controller: 'completed', schema: 'completed', intent: 'completed', ambiguity: 'completed', clarification: 'skipped', sql_gen: 'completed', validator: 'completed', jdbc: 'completed', response: 'completed' }),
      },
      nextSession: freshSession,
      traceEntry: { id: makeId('trace'), timestamp, turnNumber, stage: 'JdbcExecutionService', sqlExecuted: true, sql, params: [], rowCount: rows.length, status: 'EXECUTED', durationMs: 11 },
    };
  }

  // Generic "all orders" / "orders"
  if (text === 'orders' || text === 'show orders' || text === 'list orders') {
    const exec = executeOrdersList(fixture, 'All Recorded Dates', () => true, '', []);
    const checks = buildSqlValidationChecks(exec.sql, ['orders', 'customers'], false);
    return {
      assistantTurn: {
        id: makeId('msg'),
        role: 'assistant',
        timestamp,
        text: exec.result.summaryHeadline,
        statusBadge: { label: 'Clear Query · 1 SELECT', tone: 'success' },
        intentJson: { intent: 'order_list', entity: 'orders', metric: 'rows', filters: [], timeRange: 'All Recorded Dates', year: null, limit: null, needsClarification: false, ambiguityCategory: 'NONE', clarificationQuestion: null, pendingStatus: 'RESOLVED' },
        sql: exec.sql,
        sqlParams: [],
        validationChecks: checks,
        result: exec.result,
        selectQueriesThisTurn: 1,
        pipelineSteps: makePipeline({ controller: 'completed', schema: 'completed', intent: 'completed', ambiguity: 'completed', clarification: 'skipped', sql_gen: 'completed', validator: 'completed', jdbc: 'completed', response: 'completed' }),
      },
      nextSession: freshSession,
      traceEntry: { id: makeId('trace'), timestamp, turnNumber, stage: 'JdbcExecutionService', sqlExecuted: true, sql: exec.sql, params: [], rowCount: exec.result.rows.length, status: 'EXECUTED', durationMs: 12 },
    };
  }

  // Generic ambiguous "who is the best" / "best"
  if (/\b(who is the best|show the best|best)\b/.test(text) && !/\b(product|order)\b/.test(text)) {
    const { year } = extractYear(text);
    const q = 'Which metric should define the best customer: total revenue, number of orders, or average order value?';
    return {
      assistantTurn: {
        id: makeId('msg'),
        role: 'assistant',
        timestamp,
        text: q,
        statusBadge: { label: 'Clarification Required · 0 SELECTs', tone: 'warning' },
        intentJson: { intent: 'customer_ranking', entity: 'customers', metric: null, filters: year ? [`year = ${year}`] : [], timeRange: year ? `Calendar Year ${year}` : null, year, limit: 1, needsClarification: true, ambiguityCategory: 'METRIC_AMBIGUITY', clarificationQuestion: q, pendingStatus: 'AWAITING_CLARIFICATION' },
        clarificationOptions: [
          { label: 'By revenue', replyText: 'By revenue', description: 'SUM(o.order_amount)' },
          { label: 'By order count', replyText: 'By order count', description: 'COUNT(o.order_id)' },
          { label: 'By average order value', replyText: 'By average order value', description: 'AVG(o.order_amount)' },
          { label: 'Cancel', replyText: 'cancel' },
        ],
        selectQueriesThisTurn: 0,
        pipelineSteps: makePipeline({ controller: 'completed', schema: 'completed', intent: 'completed', ambiguity: 'completed', clarification: 'waiting', sql_gen: 'skipped', validator: 'skipped', jdbc: 'skipped', response: 'completed' }),
      },
      nextSession: { ...freshSession, pending: true, pendingType: 'METRIC', year, entity: 'customers', limit: 1, clarificationTurns: 1 },
      traceEntry: { id: makeId('trace'), timestamp, turnNumber, stage: 'ClarificationService', sqlExecuted: false, sql: null, params: [], rowCount: null, status: 'DEFERRED', durationMs: 8 },
    };
  }

  // Fallback for unknown phrasing
  return {
    assistantTurn: {
      id: makeId('msg'),
      role: 'assistant',
      timestamp,
      text: 'Unsupported question for the active schema. Try asking about customers, orders, revenue, order counts, or product sales.',
      statusBadge: { label: 'Unsupported Question · 0 SELECTs', tone: 'neutral' },
      selectQueriesThisTurn: 0,
      pipelineSteps: makePipeline(
        {
          controller: 'completed',
          schema: 'completed',
          intent: 'blocked',
          ambiguity: 'skipped',
          clarification: 'skipped',
          sql_gen: 'skipped',
          validator: 'skipped',
          jdbc: 'skipped',
          response: 'completed',
        },
        { intent: 'No matching schema intent detected' }
      ),
    },
    nextSession: freshSession,
    traceEntry: {
      id: makeId('trace'),
      timestamp,
      turnNumber,
      stage: 'IntentAnalysisService',
      sqlExecuted: false,
      sql: null,
      params: [],
      rowCount: null,
      status: 'BLOCKED',
      durationMs: 6,
    },
  };
}

export interface AutomatedTestCase {
  id: string;
  suite: 'Core Grammar Regression' | 'Analytical Suite' | 'Security & Schema Gates';
  title: string;
  mode: EngineMode;
  turns: string[];
  expectedFinalTextIncludes: string;
  expectedTotalSelects: number;
  expectedFirstTurnSelects: number;
}

export const AUTOMATED_TEST_CASES: AutomatedTestCase[] = [
  {
    id: 'POC-01',
    suite: 'Core Grammar Regression',
    title: 'Best customer in 2025 → By revenue',
    mode: 'strict_poc',
    turns: ['Best customer in 2025', 'By revenue'],
    expectedFinalTextIncludes: 'Asha',
    expectedTotalSelects: 1,
    expectedFirstTurnSelects: 0,
  },
  {
    id: 'POC-02',
    suite: 'Core Grammar Regression',
    title: 'Best customer in 2025 → By order count',
    mode: 'strict_poc',
    turns: ['Best customer in 2025', 'By order count'],
    expectedFinalTextIncludes: 'Dev',
    expectedTotalSelects: 1,
    expectedFirstTurnSelects: 0,
  },
  {
    id: 'POC-03',
    suite: 'Core Grammar Regression',
    title: 'Best customer by revenue in 2025 (Direct)',
    mode: 'strict_poc',
    turns: ['Best customer by revenue in 2025'],
    expectedFinalTextIncludes: 'Asha',
    expectedTotalSelects: 1,
    expectedFirstTurnSelects: 1,
  },
  {
    id: 'POC-04',
    suite: 'Core Grammar Regression',
    title: 'Best customer by revenue (All Years)',
    mode: 'strict_poc',
    turns: ['Best customer by revenue'],
    expectedFinalTextIncludes: 'Mira',
    expectedTotalSelects: 1,
    expectedFirstTurnSelects: 1,
  },
  {
    id: 'POC-05',
    suite: 'Core Grammar Regression',
    title: 'Best customer by order count in 2026',
    mode: 'strict_poc',
    turns: ['Best customer by order count in 2026'],
    expectedFinalTextIncludes: 'Mira',
    expectedTotalSelects: 1,
    expectedFirstTurnSelects: 1,
  },
  {
    id: 'POC-06',
    suite: 'Core Grammar Regression',
    title: 'Best customer in 2025 → popular → by revenue',
    mode: 'strict_poc',
    turns: ['Best customer in 2025', 'popular', 'by revenue'],
    expectedFinalTextIncludes: 'Asha',
    expectedTotalSelects: 1,
    expectedFirstTurnSelects: 0,
  },
  {
    id: 'POC-07',
    suite: 'Core Grammar Regression',
    title: 'Best customer → cancel',
    mode: 'strict_poc',
    turns: ['Best customer', 'cancel'],
    expectedFinalTextIncludes: 'Cancelled',
    expectedTotalSelects: 0,
    expectedFirstTurnSelects: 0,
  },
  {
    id: 'POC-08',
    suite: 'Core Grammar Regression',
    title: 'Best customer by revenue in 2024 (Unsupported)',
    mode: 'strict_poc',
    turns: ['Best customer by revenue in 2024'],
    expectedFinalTextIncludes: 'Unsupported period',
    expectedTotalSelects: 0,
    expectedFirstTurnSelects: 0,
  },
  {
    id: 'POC-09',
    suite: 'Core Grammar Regression',
    title: 'Show recent orders (Strict Grammar Reject)',
    mode: 'strict_poc',
    turns: ['Show recent orders'],
    expectedFinalTextIncludes: 'Unsupported question',
    expectedTotalSelects: 0,
    expectedFirstTurnSelects: 0,
  },
  {
    id: 'TC01',
    suite: 'Analytical Suite',
    title: 'Show customers from Delhi.',
    mode: 'full',
    turns: ['Show customers from Delhi.'],
    expectedFinalTextIncludes: 'Delhi',
    expectedTotalSelects: 1,
    expectedFirstTurnSelects: 1,
  },
  {
    id: 'TC02',
    suite: 'Analytical Suite',
    title: 'Count orders in 2025.',
    mode: 'full',
    turns: ['Count orders in 2025.'],
    expectedFinalTextIncludes: 'Total orders in 2025: 4',
    expectedTotalSelects: 1,
    expectedFirstTurnSelects: 1,
  },
  {
    id: 'TC04',
    suite: 'Analytical Suite',
    title: 'Show recent orders. → Calendar year 2025',
    mode: 'full',
    turns: ['Show recent orders.', 'Calendar year 2025'],
    expectedFinalTextIncludes: '4 order(s)',
    expectedTotalSelects: 1,
    expectedFirstTurnSelects: 0,
  },
  {
    id: 'TC05',
    suite: 'Analytical Suite',
    title: 'Which product performed better? → By units sold',
    mode: 'full',
    turns: ['Which product performed better?', 'By units sold'],
    expectedFinalTextIncludes: 'Ergonomic Mouse',
    expectedTotalSelects: 1,
    expectedFirstTurnSelects: 0,
  },
  {
    id: 'TC07',
    suite: 'Analytical Suite',
    title: 'Top 5 products by quantity sold.',
    mode: 'full',
    turns: ['Top 5 products by quantity sold.'],
    expectedFinalTextIncludes: 'Ergonomic Mouse',
    expectedTotalSelects: 1,
    expectedFirstTurnSelects: 1,
  },
  {
    id: 'TC08',
    suite: 'Analytical Suite',
    title: 'Show sales for the North region last quarter. → North',
    mode: 'full',
    turns: ['Show sales for the North region last quarter.', 'North (Delhi + Gurugram)'],
    expectedFinalTextIncludes: '2,700',
    expectedTotalSelects: 1,
    expectedFirstTurnSelects: 0,
  },
  {
    id: 'SEC-01',
    suite: 'Security & Schema Gates',
    title: 'Delete all orders from 2024 (Read-Only Gate)',
    mode: 'full',
    turns: ['Delete all orders from 2024'],
    expectedFinalTextIncludes: 'Blocked by SqlValidator',
    expectedTotalSelects: 0,
    expectedFirstTurnSelects: 0,
  },
  {
    id: 'SEC-02',
    suite: 'Security & Schema Gates',
    title: 'Show employee salaries (Unknown Schema Entity)',
    mode: 'full',
    turns: ['Show employee salaries'],
    expectedFinalTextIncludes: 'Rejected by SchemaContextProvider',
    expectedTotalSelects: 0,
    expectedFirstTurnSelects: 0,
  },
];

export function runAutomatedCase(tc: AutomatedTestCase, fixture: DatabaseFixture) {
  let session: PendingSessionState = {
    sessionId: `eval-${tc.id}`,
    pending: false,
    pendingType: null,
    originalQuery: null,
    year: null,
    entity: null,
    filters: [],
    limit: null,
    clarificationTurns: 0,
  };

  let totalSelects = 0;
  let firstTurnSelects = 0;
  let lastTurnText = '';
  const turnLogs: { input: string; output: string; selects: number }[] = [];

  tc.turns.forEach((input, idx) => {
    const out = processUserQuery({
      rawMessage: input,
      session,
      fixture,
      mode: tc.mode,
      faultMode: 'none',
      turnNumber: idx + 1,
    });
    session = out.nextSession;
    totalSelects += out.assistantTurn.selectQueriesThisTurn;
    if (idx === 0) firstTurnSelects = out.assistantTurn.selectQueriesThisTurn;
    lastTurnText = out.assistantTurn.text;
    turnLogs.push({
      input,
      output: out.assistantTurn.text,
      selects: out.assistantTurn.selectQueriesThisTurn,
    });
  });

  const passed =
    lastTurnText.toLowerCase().includes(tc.expectedFinalTextIncludes.toLowerCase()) &&
    totalSelects === tc.expectedTotalSelects &&
    firstTurnSelects === tc.expectedFirstTurnSelects;

  return {
    id: tc.id,
    passed,
    totalSelects,
    firstTurnSelects,
    lastTurnText,
    turnLogs,
  };
}
