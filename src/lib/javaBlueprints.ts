export interface JavaModuleSpec {
  id: string;
  fileName: string;
  packagePath: string;
  responsibility: string;
  code: string;
}

export const JAVA_MODULES: JavaModuleSpec[] = [
  {
    id: 'controller',
    fileName: 'QueryController.java',
    packagePath: 'com.nancy.texttosql.controller',
    responsibility: 'Receives the natural-language question or clarification reply along with conversationId and delegates to the ClarificationWorkflowService.',
    code: `@RestController
@RequestMapping("/api/v1/query")
public class QueryController {

    private final ClarificationWorkflowService workflowService;

    public QueryController(ClarificationWorkflowService workflowService) {
        this.workflowService = workflowService;
    }

    @PostMapping
    public ResponseEntity<QueryResponseDto> handleQuery(
            @Valid @RequestBody QueryRequestDto request) {
        QueryResponseDto response = workflowService.processTurn(
                request.conversationId(),
                request.message()
        );
        return ResponseEntity.ok(response);
    }
}`,
  },
  {
    id: 'intent_record',
    fileName: 'QueryIntent.java',
    packagePath: 'com.nancy.texttosql.model',
    responsibility: 'Typed Java record deserialized via Jackson from structured LLM JSON output. Enforces a strict contract between probabilistic LLM output and deterministic Java logic.',
    code: `public record QueryIntent(
        String intent,
        String entity,
        String metric,
        List<String> filters,
        String timeRange,
        Integer year,
        Integer limit,
        boolean needsClarification,
        AmbiguityCategory ambiguityCategory,
        String clarificationQuestion
) {}`,
  },
  {
    id: 'clarification',
    fileName: 'ClarificationService.java',
    packagePath: 'com.nancy.texttosql.service',
    responsibility: 'Stores pending conversation state keyed by conversationId, preserves constraints such as year=2025 across turns, and merges follow-up answers before SQL generation.',
    code: `@Service
public class ClarificationService {

    private final Map<String, PendingSession> sessions = new ConcurrentHashMap<>();

    public QueryResponseDto process(String sessionId, String message, QueryIntent intent) {
        PendingSession state = sessions.computeIfAbsent(sessionId, id -> new PendingSession());

        if (intent.needsClarification()) {
            state.savePending(intent.year(), intent.entity(), intent.limit());
            return QueryResponseDto.clarification(
                    intent.clarificationQuestion(),
                    intent.ambiguityCategory()
            ); // 0 SQL statements executed on this turn
        }

        String sql = sqlGenerationService.generate(intent);
        sqlValidator.validateReadOnlyAndSchema(sql);
        List<Map<String, Object>> rows = jdbcExecutionService.execute(sql, intent.year());
        sessions.remove(sessionId);
        return QueryResponseDto.success(sql, rows);
    }
}`,
  },
  {
    id: 'validator',
    fileName: 'SqlValidator.java',
    packagePath: 'com.nancy.texttosql.security',
    responsibility: 'Independent security gate that rejects any non-SELECT DML/DDL statement, checks referenced tables/columns against the 4-table PostgreSQL allowlist, and enforces row/timeout caps.',
    code: `@Component
public class SqlValidator {

    private static final Set<String> ALLOWED_TABLES =
            Set.of("customers", "orders", "products", "order_items");

    private static final Pattern FORBIDDEN_VERBS = Pattern.compile(
            "\\\\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|CREATE|GRANT)\\\\b",
            Pattern.CASE_INSENSITIVE
    );

    public void validateReadOnlyAndSchema(String sql) {
        String normalized = sql.trim().toUpperCase(Locale.ROOT);
        if (!normalized.startsWith("SELECT") || FORBIDDEN_VERBS.matcher(normalized).find()) {
            throw new SecurityValidationException("READ_ONLY_VIOLATION: Only SELECT allowed.");
        }
        verifySchemaAllowlist(normalized, ALLOWED_TABLES);
    }
}`,
  },
  {
    id: 'jdbc',
    fileName: 'JdbcExecutionService.java',
    packagePath: 'com.nancy.texttosql.repository',
    responsibility: 'Executes approved parameterized SQL against PostgreSQL using Spring JdbcTemplate with a least-privilege read-only database role.',
    code: `@Repository
public class JdbcExecutionService {

    private final JdbcTemplate jdbcTemplate;

    public JdbcExecutionService(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
        this.jdbcTemplate.setQueryTimeout(3);
    }

    public List<Map<String, Object>> executeCustomerRanking(String metricSql, Integer year) {
        String where = (year != null)
                ? "WHERE o.order_date >= ? AND o.order_date < ? "
                : "";
        String sql = """
                SELECT c.customer_id, c.customer_name, %s AS score
                FROM customers c JOIN orders o ON o.customer_id = c.customer_id
                %sGROUP BY c.customer_id, c.customer_name
                ORDER BY score DESC, c.customer_id ASC LIMIT 1
                """.formatted(metricSql, where);

        if (year != null) {
            return jdbcTemplate.queryForList(sql,
                    LocalDate.of(year, 1, 1),
                    LocalDate.of(year + 1, 1, 1));
        }
        return jdbcTemplate.queryForList(sql);
    }
}`,
  },
];
