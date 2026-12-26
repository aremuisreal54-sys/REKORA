/**
 * Minimal stand-in for the Supabase server client used by data-layer tests.
 * A chainable, thenable query builder over in-memory tables that returns
 * PostgREST-shaped `{ data, error }` results, so repository functions can be
 * exercised in Supabase mode without a database.
 *
 * It emulates just enough of Postgres/PostgREST for the data layer:
 *   - filters (eq, neq, gt, gte, lt, is, not … is null, in, ilike)
 *   - insert / update / delete with returning rows
 *   - a unique constraint per table (`uniqueOn`) → error code 23505
 *   - RLS visibility (`visible`) for the current user
 *   - a forced failure per table (`failTable`) → error code 42501
 */

export type Row = Record<string, unknown>;
export type FakeError = { message: string; code: string };
export type FakeResult = { data: Row[] | null; error: FakeError | null };

export interface FakeSupabaseState {
  tables: Record<string, Row[]>;
  /** Unique constraint columns per table, emulated on insert. */
  uniqueOn?: Record<string, string[]>;
  /** Reads/writes against this table fail with "permission denied". */
  failTable?: string | null;
  /** false → auth.getUser() reports a signed-out user. */
  authed?: boolean;
  userId?: string;
  /** Emulates row-level security: which rows the current user can see. */
  visible?: (table: string, row: Row) => boolean;
  /** One-shot error returned by the next insert into a table (race tests). */
  failNextInsert?: { table: string; code: string; message: string } | null;
}

let autoId = 0;

function compare(a: unknown, b: unknown): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b));
}

export function makeFakeSupabase(state: FakeSupabaseState) {
  function build(table: string) {
    const filters: Array<(row: Row) => boolean> = [];
    let orderKey: string | null = null;
    let ascending = true;
    let maxRows: number | null = null;
    let operation: "select" | "insert" | "update" | "delete" = "select";
    let values: Row | Row[] | null = null;

    const rowsOf = () => {
      state.tables[table] ??= [];
      return state.tables[table]!;
    };
    const scoped = () => {
      const all = rowsOf();
      return state.visible ? all.filter((row) => state.visible!(table, row)) : all;
    };
    const matched = () =>
      scoped().filter((row) => filters.every((matches) => matches(row)));

    const execute = (): FakeResult => {
      if (state.failTable === table) {
        return {
          data: null,
          error: { message: `permission denied for table ${table}`, code: "42501" },
        };
      }

      if (operation === "insert") {
        const list = (Array.isArray(values) ? values : [values]) as Row[];
        const oneShot = state.failNextInsert;
        if (oneShot && oneShot.table === table) {
          state.failNextInsert = undefined;
          return { data: null, error: { code: oneShot.code, message: oneShot.message } };
        }
        const keyColumns = state.uniqueOn?.[table];
        const inserted: Row[] = [];
        for (const value of list) {
          if (
            keyColumns &&
            scoped().some((row) => keyColumns.every((col) => row[col] === value[col]))
          ) {
            return {
              data: null,
              error: {
                code: "23505",
                message: "duplicate key value violates unique constraint",
              },
            };
          }
          const row: Row = { ...value, id: (value.id as string) ?? `${table}-${++autoId}` };
          if ("updated_at" in row) row.updated_at = new Date().toISOString();
          rowsOf().push(row);
          inserted.push(row);
        }
        return { data: inserted, error: null };
      }

      const rows = matched();
      if (operation === "delete") {
        const removed = new Set(rows);
        state.tables[table] = rowsOf().filter((row) => !removed.has(row));
        return { data: rows, error: null };
      }
      if (operation === "update") {
        for (const row of rows) {
          Object.assign(row, values);
          if ("updated_at" in row) row.updated_at = new Date().toISOString();
        }
      }

      let result = rows;
      if (orderKey) {
        result = [...result].sort((a, b) =>
          ascending ? compare(a[orderKey!], b[orderKey!]) : compare(b[orderKey!], a[orderKey!])
        );
      }
      if (maxRows !== null) result = result.slice(0, maxRows);
      return { data: result, error: null };
    };

    // The supabase-js builder is loosely typed at runtime; the fake mirrors
    // only the calls the data layer makes.
    /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
    const builder: any = {
      select() {
        return builder;
      },
      eq(key: string, value: unknown) {
        filters.push((row) => row[key] === value);
        return builder;
      },
      neq(key: string, value: unknown) {
        filters.push((row) => row[key] !== value);
        return builder;
      },
      // Numeric comparison for numbers; ISO timestamps compare correctly as
      // strings, as they do in Postgres.
      gt(key: string, value: unknown) {
        filters.push((row) => compare(row[key], value) > 0);
        return builder;
      },
      gte(key: string, value: unknown) {
        filters.push((row) => compare(row[key], value) >= 0);
        return builder;
      },
      lt(key: string, value: unknown) {
        filters.push((row) => compare(row[key], value) < 0);
        return builder;
      },
      is(key: string, value: unknown) {
        filters.push((row) => (value === null ? row[key] == null : row[key] === value));
        return builder;
      },
      not(key: string, operator: string, value: unknown) {
        if (operator === "is" && value === null) {
          filters.push((row) => row[key] != null);
        }
        return builder;
      },
      in(key: string, list: readonly unknown[]) {
        filters.push((row) => list.includes(row[key]));
        return builder;
      },
      ilike(key: string, pattern: string) {
        const needle = pattern.replace(/%/g, "").toLowerCase();
        filters.push((row) => String(row[key] ?? "").toLowerCase().includes(needle));
        return builder;
      },
      order(key: string, options?: { ascending?: boolean }) {
        orderKey = key;
        ascending = options?.ascending !== false;
        return builder;
      },
      limit(count: number) {
        maxRows = count;
        return builder;
      },
      insert(rowValues: Row | Row[]) {
        operation = "insert";
        values = rowValues;
        return builder;
      },
      update(rowValues: Row) {
        operation = "update";
        values = rowValues;
        return builder;
      },
      delete() {
        operation = "delete";
        return builder;
      },
      single() {
        const result = execute();
        if (result.error) return Promise.resolve({ data: null, error: result.error });
        return Promise.resolve({ data: result.data![0] ?? null, error: null });
      },
      maybeSingle() {
        return builder.single();
      },
      then(
        onFulfilled?: (value: FakeResult) => unknown,
        onRejected?: (reason: unknown) => unknown
      ) {
        return Promise.resolve(execute()).then(onFulfilled, onRejected);
      },
    };
    return builder;
  }

  return {
    auth: {
      getUser: async () => ({
        data: {
          user:
            state.authed === false ? null : { id: state.userId ?? "owner-1" },
        },
        error: null,
      }),
    },
    from: (table: string) => build(table),
  };
}
