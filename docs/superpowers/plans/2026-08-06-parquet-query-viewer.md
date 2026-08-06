# Full Parquet Query Viewer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** View an entire S3 Parquet object through paginated, single-column sorting and typed column filters in BucketStack's existing Gallery and View / Preview surfaces.

**Architecture:** Download the selected S3 object once into a native temporary-file session, then query that local snapshot with embedded DuckDB. Rust owns credentials, temporary files, SQL construction, validation, and pagination; React receives only typed schema metadata and the requested page of JSON rows. The viewer uses the current modal/gallery layout and never loads the full dataset into the webview.

**Tech Stack:** Tauri 2, Rust 1.92, `duckdb` crate `1.10505.0` (DuckDB engine 1.5.5; features `parquet`, `json`, and `serde_json`), existing AWS Rust SDK, React 19, TypeScript 5.8, Tailwind 4.

## Global Constraints

- Planning only does not authorize implementation, commits, pushes, or deployments.
- Preserve all unrelated staged, unstaged, untracked, and generated-file changes already present in the working tree.
- Keep the existing Gallery and modal viewer layouts; add Parquet as another supported content renderer.
- Download each opened object once per viewer session; queries operate on that immutable local snapshot until the viewer closes.
- Never expose credentials, presigned URLs, temporary paths, raw SQL, or raw secret-bearing errors to the frontend or logs.
- Page sizes are `25`, `50`, `100`, or `250`; default to `100`.
- V1 supports one active sort column and multiple filters combined with `AND`.
- Scalar columns support sorting and typed filtering. Nested, map, list, struct, union, and binary columns are display-only in V1.
- Use stable physical Parquet row order when no sort is selected, and use physical row number as a tie-breaker when sorting.
- Use existing CSS variables and accessible native controls; verify light and dark themes.
- Do not add a frontend grid, virtualization, state-management, or SQL-builder dependency.

---

## File Map

- Create `src/parquet_preview.rs`: DuckDB query model, safe SQL compiler, local Parquet query execution, temporary-session store, and unit tests.
- Modify `src/main.rs`: stream S3 objects into Parquet sessions, expose open/query/close Tauri commands, manage session state, emit download progress, and register commands.
- Modify `Cargo.toml` and `Cargo.lock`: add the pinned embedded DuckDB dependency.
- Modify `permissions/default.toml`: allow only the three new Parquet commands.
- Regenerate and review `gen/schemas/acl-manifests.json`: accept only entries produced by the permission change while preserving its pre-existing user edits.
- Modify `types.ts`: add the frontend query/session/page contracts.
- Modify `services/s3Service.ts`: recognize `.parquet` and `.pq`, and wrap the three Tauri commands.
- Create `components/ParquetPreview.tsx`: render filters, table, sorting, pagination, loading, progress, empty, and error states.
- Modify `components/FileExplorer.tsx`: own one Parquet session and reuse its page state in Gallery and modal rendering.
- Modify `App.tsx`: pass narrow Parquet service callbacks through the existing `FileExplorer` boundary.

---

### Task 1: Build and test the local Parquet query engine

**Files:**
- Create: `src/parquet_preview.rs`
- Modify: `src/main.rs:1-25` to declare `mod parquet_preview;`
- Modify: `Cargo.toml:17-47`
- Modify: `Cargo.lock`

**Interfaces:**
- Produces: `ParquetSessionStore`, `ParquetSessionInfo`, `ParquetQuery`, `ParquetPage`, `insert_session`, `query_session`, and `close_session` for Task 2.
- Query invariant: identifiers come only from the session schema; operators come only from `ParquetFilterOperator`; user values are bound parameters.

- [ ] **Step 1: Add the pinned query dependency**

Add exactly:

```toml
duckdb = { version = "1.10505.0", features = ["parquet", "json", "serde_json"] }
```

Run:

```bash
cargo check
```

Expected: dependency resolution succeeds on Rust 1.92 and updates only `Cargo.lock` plus build artifacts.

- [ ] **Step 2: Define the native contracts and bounds**

Create these serde-compatible shapes in `src/parquet_preview.rs`:

```rust
pub const DEFAULT_PAGE_SIZE: u32 = 100;
pub const ALLOWED_PAGE_SIZES: [u32; 4] = [25, 50, 100, 250];
pub const MAX_FILTERS: usize = 12;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ParquetColumn {
    pub name: String,
    pub data_type: String,
    pub nullable: bool,
    pub queryable: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParquetSort {
    pub column: String,
    pub direction: ParquetSortDirection,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParquetFilter {
    pub column: String,
    pub operator: ParquetFilterOperator,
    pub value: Option<serde_json::Value>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParquetQuery {
    pub page: u64,
    pub page_size: u32,
    pub sort: Option<ParquetSort>,
    #[serde(default)]
    pub filters: Vec<ParquetFilter>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ParquetPage {
    pub columns: Vec<ParquetColumn>,
    pub rows: Vec<serde_json::Value>,
    pub page: u64,
    pub page_size: u32,
    pub total_rows: u64,
    pub total_pages: u64,
}
```

Define serde enums for `asc|desc` and `eq|ne|lt|lte|gt|gte|contains|startsWith|isNull|isNotNull`. Reject page `0`, unsupported page sizes, more than 12 filters, missing values for value-taking operators, and values supplied to null-check operators.

- [ ] **Step 3: Write failing query-engine tests**

Inside `src/parquet_preview.rs`, create a test helper that uses DuckDB itself to write a deterministic temporary Parquet file:

```rust
fn fixture() -> tempfile::NamedTempFile {
    let file = tempfile::NamedTempFile::new().unwrap();
    let conn = duckdb::Connection::open_in_memory().unwrap();
    conn.execute_batch(&format!(
        "COPY (SELECT * FROM (VALUES
          (1, 'alpha', 10.5, DATE '2026-01-01', NULL),
          (2, 'beta', 20.0, DATE '2026-01-02', true),
          (3, 'alphabet', 15.0, DATE '2026-01-03', false),
          (4, 'gamma', 15.0, DATE '2026-01-04', true)
        ) t(id, name, amount, created_on, enabled))
        TO '{}' (FORMAT PARQUET)",
        sql_string(file.path())
    )).unwrap();
    file
}
```

Add focused tests proving:

```rust
#[test]
fn filters_sorts_and_pages_the_complete_file() {
    // name contains "alpha", amount descending, page size 25
    // asserts rows [alphabet, alpha], total_rows 2, total_pages 1
}

#[test]
fn uses_physical_row_number_to_stabilize_equal_sort_values() {
    // amount ascending must return the two 15.0 rows in physical order
}

#[test]
fn rejects_unknown_columns_operators_and_invalid_page_sizes() {
    // includes a malicious column string and asserts no SQL is executed
}

#[test]
fn serializes_null_dates_booleans_and_nested_values_as_json() {
    // asserts JSON values, not debug strings or lossy UTF-8 conversion
}
```

Run:

```bash
cargo test parquet_preview::tests
```

Expected: compilation or tests fail because the query implementation does not exist.

- [ ] **Step 4: Implement schema discovery and safe query compilation**

Implement the minimum helpers:

```rust
fn quote_identifier(value: &str) -> String {
    format!("\"{}\"", value.replace('"', "\"\""))
}

fn validate_query(query: &ParquetQuery, columns: &[ParquetColumn]) -> Result<(), String>;
fn build_where_clause(
    filters: &[ParquetFilter],
    columns: &[ParquetColumn],
) -> Result<(String, Vec<duckdb::types::Value>), String>;
fn query_local_parquet(path: &Path, query: &ParquetQuery) -> Result<ParquetPage, String>;
```

Use DuckDB's bundled `read_parquet` with `file_row_number = true`. Build filters only after exact schema-name lookup. Bind scalar values as parameters. Escape `%`, `_`, and `\\` for `contains` and `startsWith`. For the page query, order by the selected scalar column plus physical row number, or physical row number alone when no sort exists. Use `LIMIT ? OFFSET ?`; calculate offset with checked multiplication.

Return page rows with DuckDB JSON conversion so Rust does not maintain a second type-conversion matrix:

```sql
SELECT to_json(page_row)
FROM (
  SELECT * EXCLUDE (file_row_number)
  FROM read_parquet(?, file_row_number = true)
  WHERE ...
  ORDER BY ...
  LIMIT ? OFFSET ?
) AS page_row
```

Run a separate `COUNT(*)` with the same bound filters. Discover columns through DuckDB's Parquet schema/description API and mark complex or binary types `queryable: false`.

- [ ] **Step 5: Run the focused and full Rust checks**

Run:

```bash
cargo test parquet_preview::tests
cargo test
```

Expected: both commands exit `0`; the new tests cover full-data filtering/sorting while returning only one page.

---

### Task 2: Add S3-backed temporary preview sessions

**Files:**
- Modify: `src/parquet_preview.rs`
- Modify: `src/main.rs:1064-1095` and `src/main.rs:2466-2510`
- Modify: `permissions/default.toml:4-43`
- Regenerate/review: `gen/schemas/acl-manifests.json`

**Interfaces:**
- Produces Tauri commands:
  - `open_parquet_preview(..., request_id: String) -> ParquetSessionInfo`
  - `query_parquet_preview(session_id: String, query: ParquetQuery) -> ParquetPage`
  - `close_parquet_preview(session_id: String) -> bool`
- Emits `parquet-preview-progress` with `{ requestId, downloadedBytes, totalBytes }`.

- [ ] **Step 1: Write failing session-store tests**

Add tests proving that inserting a `NamedTempFile` keeps it present, querying an unknown session returns the stable message `Parquet preview session expired. Reopen the file.`, and closing a session removes the temporary file.

Run:

```bash
cargo test parquet_preview::session_tests
```

Expected: FAIL before the session store exists.

- [ ] **Step 2: Implement the session store without retaining credentials**

Use one app-managed store:

```rust
#[derive(Default)]
pub struct ParquetSessionStore(Mutex<HashMap<String, ParquetSession>>);

struct ParquetSession {
    file: tempfile::NamedTempFile,
    columns: Vec<ParquetColumn>,
}
```

Generate opaque session IDs with the already-installed `rand` and `hex` crates. Store only the temporary file and schema—never account credentials, presigned URLs, bucket names, or keys.

- [ ] **Step 3: Implement the three Tauri commands**

`open_parquet_preview` must:

1. Build the existing S3 client from trimmed credentials.
2. `get_object` and stream chunks directly into `NamedTempFile`; never collect the full body in memory.
3. Emit throttled progress events identified by the frontend's `requestId`.
4. Open the completed file with DuckDB, validate it is Parquet, discover schema, insert the session, and return session ID plus columns.
5. Map S3, file, and DuckDB failures to concise messages without credentials, remote request objects, or temporary paths.

`query_parquet_preview` must clone only the session path/schema while holding the mutex, release the lock, and perform DuckDB work in `tokio::task::spawn_blocking`.

`close_parquet_preview` must remove the session so dropping `NamedTempFile` deletes the snapshot.

- [ ] **Step 4: Register the state, commands, and permissions**

In `main`, add:

```rust
.manage(parquet_preview::ParquetSessionStore::default())
```

Register all three commands in `tauri::generate_handler!` and add exactly these names to `permissions/default.toml`:

```toml
"open_parquet_preview",
"query_parquet_preview",
"close_parquet_preview",
```

Regenerate the Tauri ACL manifest through the project's normal Tauri build/check path. Because `gen/schemas/acl-manifests.json` is already dirty, compare its before/after diff and retain both the user's existing changes and the three new command entries; do not hand-rewrite the generated JSON.

- [ ] **Step 5: Verify native behavior**

Run:

```bash
cargo test parquet_preview
cargo test
```

Expected: all tests pass; no test requires AWS credentials or network access.

---

### Task 3: Add typed frontend service contracts

**Files:**
- Modify: `types.ts:34-55`
- Modify: `services/s3Service.ts:60-80` and near `getFileContent`
- Modify: `App.tsx:1650-1690` and the `FileExplorer` props at `App.tsx:1930-1975`

**Interfaces:**
- Produces `ParquetSessionInfo`, `ParquetQuery`, `ParquetPage`, and service wrappers matching Task 2's camelCase serde shapes.
- `FileExplorer` receives `onOpenParquet`, `onQueryParquet`, and `onCloseParquet`; credentials remain inside `App.tsx`/`s3Service.ts`.

- [ ] **Step 1: Add the TypeScript contracts**

Define:

```ts
export type ParquetScalar = string | number | boolean | null;
export type ParquetSortDirection = 'asc' | 'desc';
export type ParquetFilterOperator =
  | 'eq' | 'ne' | 'lt' | 'lte' | 'gt' | 'gte'
  | 'contains' | 'startsWith' | 'isNull' | 'isNotNull';

export interface ParquetColumn {
  name: string;
  dataType: string;
  nullable: boolean;
  queryable: boolean;
}

export interface ParquetFilter {
  column: string;
  operator: ParquetFilterOperator;
  value?: ParquetScalar;
}

export interface ParquetQuery {
  page: number;
  pageSize: 25 | 50 | 100 | 250;
  sort?: { column: string; direction: ParquetSortDirection };
  filters: ParquetFilter[];
}

export interface ParquetSessionInfo {
  sessionId: string;
  columns: ParquetColumn[];
}

export interface ParquetPage {
  columns: ParquetColumn[];
  rows: Record<string, unknown>[];
  page: number;
  pageSize: number;
  totalRows: number;
  totalPages: number;
}
```

- [ ] **Step 2: Recognize Parquet files and wrap native commands**

Map both `parquet` and `pq` extensions to `type: 'parquet'`. Add service methods with exact typed return values:

```ts
openParquetPreview(account, bucket, object, requestId): Promise<ParquetSessionInfo>
queryParquetPreview(sessionId, query): Promise<ParquetPage>
closeParquetPreview(sessionId): Promise<void>
```

The open wrapper performs the same endpoint sanitization and credential trimming as existing S3 service methods. The other wrappers send only session/query data.

- [ ] **Step 3: Pass narrow callbacks through App**

Add memoized callbacks beside `handleGetContent` and `handleGetPreviewUrl`. Require an active account only when opening; querying and closing use the opaque session ID.

- [ ] **Step 4: Run the frontend contract check**

Run:

```bash
pnpm exec tsc --noEmit
```

Expected: exit `0`; no frontend test dependency is introduced for these contract-only changes.

---

### Task 4: Render the full-data query viewer in both existing preview surfaces

**Files:**
- Create: `components/ParquetPreview.tsx`
- Modify: `components/FileExplorer.tsx:1-140`, `components/FileExplorer.tsx:271-306`, `components/FileExplorer.tsx:889-930`, and `components/FileExplorer.tsx:1492-1575`

**Interfaces:**
- Consumes Task 3's contracts and callbacks.
- `ParquetPreview` is presentational: it receives current page/query/draft filters/status and emits user intents; `FileExplorer` owns the single native session so Gallery and modal never download the same file twice.

- [ ] **Step 1: Add one cohesive Parquet preview state in FileExplorer**

Use one object rather than unrelated state variables:

```ts
type ParquetPreviewState = {
  objectKey: string;
  requestId: string;
  sessionId?: string;
  columns: ParquetColumn[];
  query: ParquetQuery;
  page?: ParquetPage;
  downloadedBytes: number;
  totalBytes: number;
  status: 'opening' | 'ready' | 'querying' | 'error';
  error?: string;
};
```

When the active preview target becomes Parquet, open one session and query page 1. On object change, navigation, modal close, Gallery exit, or unmount, close the prior session. Guard asynchronous completions with `requestId`; if a stale open finishes, immediately close the returned session.

Listen for `parquet-preview-progress` only while a Parquet preview is active and unlisten during cleanup.

- [ ] **Step 2: Create the table and query controls**

`ParquetPreview.tsx` must provide:

- A compact summary: displayed row range and total matching rows.
- A native filter builder with column, type-appropriate operator, value, `Add filter`, active filter chips, and `Clear filters`.
- Explicit filter application; do not execute a full-data count on every keystroke.
- Sticky column headers. Clicking a queryable header cycles ascending, descending, then unsorted; show both icon and accessible sort text.
- A horizontally and vertically scrollable semantic table. Render null as `—`, booleans as `true`/`false`, nested JSON compactly, and binary values as a non-secret size/type placeholder.
- Previous/next controls, `Page N of M`, and a native page-size select with `25`, `50`, `100`, `250`.
- Disabled and `aria-busy` states during queries while retaining the previous page to avoid flashing empty content.
- Inline `Retry` for session/query errors and a clear empty result message.

Use only existing tokens, Lucide icons, and native controls. Do not add virtualization: the enforced 250-row maximum bounds DOM size.

- [ ] **Step 3: Replace duplicated Parquet fallback branches only**

In the Gallery and modal preview bodies, insert the Parquet branch before text content:

```tsx
preview.object.type === 'parquet' ? (
  <ParquetPreview {...parquetPreviewProps} />
) : typeof preview.content === 'string' ? (
  <MonacoFilePreview ... />
)
```

Keep image, PDF, text, SVG, unsupported-file, modal, and Gallery behavior unchanged. Use the same parent-owned state in both render locations.

- [ ] **Step 4: Run the narrow frontend checks**

Run after the state wiring, then again after styling:

```bash
pnpm exec tsc --noEmit
pnpm run build
```

Expected: both commands exit `0`; the production build generates every Tailwind class used by the new component.

---

### Task 5: Cross-boundary verification and performance receipts

**Files:**
- No planned source additions; fix only defects found in Tasks 1-4.

**Interfaces:**
- Validates the complete Tauri flow rather than treating web-only rendering as native proof.

- [ ] **Step 1: Run final automated gates**

Run:

```bash
cargo test
pnpm exec tsc --noEmit
pnpm run build
```

Expected: all exit `0`. Review `git diff --check` and the exact scoped diff; do not stage or commit.

- [ ] **Step 2: Verify the desktop flow with deterministic fixtures**

Run:

```bash
pnpm run tauri:dev
```

Using a non-sensitive test bucket/object explicitly authorized at execution time, verify:

1. `.parquet` and `.pq` open in Gallery and View / Preview.
2. Download progress is visible and the UI remains responsive.
3. First, middle, last, and empty pages show correct row ranges.
4. Numeric, text, date/timestamp, boolean, and null filters apply to the full file.
5. Sorting is stable across page boundaries, including duplicate sort values.
6. Multiple filters combine with `AND`; clearing filters restores the full count.
7. Nested/binary columns display safely and do not offer unsupported operators.
8. Closing, switching objects, and navigating away remove the session and temporary file.
9. Invalid/corrupt Parquet, expired sessions, access denial, and network interruption show redacted actionable errors.
10. Existing image, PDF, text, SVG, and unsupported-file previews still work.
11. Light and dark themes remain legible; keyboard focus and accessible names are visible.

- [ ] **Step 3: Measure the dependency and query cost**

Record before/after release binary or bundle size from the same build target, plus query timings for first open, filter, sort, and page navigation on one representative large Parquet object. Treat a large binary-size increase as expected evidence from bundled DuckDB, not as proof of a regression; report the exact delta so the user can decide whether the feature is worth the distribution cost.

Do not claim full-file support from a small fixture alone. Runtime evidence must show that the returned page is bounded while the count/filter/sort covers the complete representative object.

---

## Explicitly Deferred

- Multi-column sorting; add only when a concrete workflow needs it.
- `OR` groups, arbitrary SQL, regex, aggregation, joins, charting, editing, or Parquet export.
- Remote DuckDB `httpfs` queries; local temporary snapshots avoid extension downloads, CORS, presigned-URL leakage, and provider-specific endpoint behavior.
- Frontend virtualization; the 250-row page ceiling makes it unnecessary.
- Background session TTL and reusable cross-open cache; explicit close plus `NamedTempFile` cleanup is sufficient until leaked-session evidence exists.
- Download cancellation; stale completions are closed immediately, and cancellation can be added if large-object interruption becomes a measured problem.

## Plan Self-Review

- Requirements covered: full-file pagination, full-file typed filtering, full-file stable sorting, existing viewer layouts, S3/custom-provider credentials, session cleanup, security, accessibility, themes, and native verification.
- No raw SQL or identifiers cross the frontend boundary.
- Type names and command names match across Rust, TypeScript, service, App, and FileExplorer tasks.
- The plan adds one necessary query-engine dependency and one UI component; no speculative framework or grid dependency is introduced.
- No implementation, commit, push, deployment, or remote data access is authorized by this plan.
