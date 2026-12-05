export type EngineMode = 'full' | 'strict_poc';

export type DatasetPresetId =
  | 'base_fixture'
  | 'dev_800'
  | 'tie_950'
  | 'flip_951'
  | 'empty_2025'
  | 'extended_enterprise';

export type FaultInjectionMode =
  | 'none'
  | 'malformed_json'
  | 'llm_timeout'
  | 'db_unavailable';

export interface CustomerRow {
  customer_id: number;
  customer_name: string;
  city: string;
}

export interface OrderRow {
  order_id: number;
  customer_id: number;
  order_date: string; // YYYY-MM-DD
  order_amount: number;
}

export interface ProductRow {
  product_id: number;
  product_name: string;
  category: string;
}

export interface OrderItemRow {
  order_id: number;
  product_id: number;
  quantity: number;
  unit_price: number;
}

export interface DatabaseFixture {
  id: DatasetPresetId;
  label: string;
  subtitle: string;
  customers: CustomerRow[];
  orders: OrderRow[];
  products: ProductRow[];
  order_items: OrderItemRow[];
}

export type AmbiguityCategory =
  | 'NONE'
  | 'METRIC_AMBIGUITY'
  | 'TIME_AMBIGUITY'
  | 'COMPARISON_AMBIGUITY'
  | 'ENTITY_SCOPE_AMBIGUITY';

export interface QueryIntent {
  intent: string;
  entity: string | null;
  metric: string | null;
  filters: string[];
  timeRange: string | null;
  year: number | null;
  limit: number | null;
  needsClarification: boolean;
  ambiguityCategory: AmbiguityCategory;
  clarificationQuestion: string | null;
  pendingStatus: 'NONE' | 'AWAITING_CLARIFICATION' | 'RESOLVED' | 'CANCELLED' | 'REJECTED';
}

export interface ValidationCheck {
  name: string;
  passed: boolean;
  detail: string;
}

export interface TraceEntry {
  id: string;
  timestamp: string;
  turnNumber: number;
  stage: string;
  sqlExecuted: boolean;
  sql: string | null;
  params: (string | number)[];
  rowCount: number | null;
  status: 'DEFERRED' | 'EXECUTED' | 'BLOCKED' | 'CANCELLED' | 'ERROR';
  durationMs: number;
}

export type PipelineStepId =
  | 'controller'
  | 'schema'
  | 'intent'
  | 'ambiguity'
  | 'clarification'
  | 'sql_gen'
  | 'validator'
  | 'jdbc'
  | 'response';

export interface PipelineStepState {
  id: PipelineStepId;
  label: string;
  component: string;
  status: 'idle' | 'active' | 'completed' | 'skipped' | 'blocked' | 'waiting';
  note?: string;
}

export interface ClarificationOption {
  label: string;
  replyText: string;
  description?: string;
}

export interface QueryResultTable {
  columns: string[];
  rows: Record<string, string | number>[];
  summaryHeadline: string;
  interpretationBadge: string;
  emptyReason?: string;
}

export interface ConversationTurn {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  timestamp: string;
  statusBadge?: {
    label: string;
    tone: 'info' | 'warning' | 'success' | 'danger' | 'neutral';
  };
  intentJson?: QueryIntent;
  sql?: string;
  sqlParams?: (string | number)[];
  validationChecks?: ValidationCheck[];
  result?: QueryResultTable;
  clarificationOptions?: ClarificationOption[];
  pipelineSteps?: PipelineStepState[];
  selectQueriesThisTurn: number;
  errorDetail?: {
    code: string;
    message: string;
    safeRecoveryHint: string;
  };
}

export interface PendingSessionState {
  sessionId: string;
  pending: boolean;
  pendingType: 'METRIC' | 'TIME' | 'PRODUCT_COMPARISON' | 'REGION_SCOPE' | null;
  originalQuery: string | null;
  year: number | null;
  entity: string | null;
  filters: string[];
  limit: number | null;
  clarificationTurns: number;
}
