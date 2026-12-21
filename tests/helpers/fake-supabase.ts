/**
 * Minimal stand-in for the Supabase server client used by data-layer tests.
 * A chainable, thenable query builder over in-memory tables that returns
 * PostgREST-shaped `{ data, error }` results, so repository functions can be
 * exercised in Supabase mode without a database.
 */

export type Row = Record<string, unknown>;

type FakeResult =
  | { data: Row[]; error: null }
  | { data: null; error: { message: string; code: string } };

export interface FakeSupabaseState {
  tables: Record<string, Row[]>;
  /** When set, reads against this table return a PostgREST error instead of rows. */
  failTable: string | null;
}

export function makeFakeSupabase(state: FakeSupabaseState) {
  function build(table: string) {
    const query = {
      filters: [] as Array<(row: Row) => boolean>,
      orderKey: null as string | null,
      ascending: true,
      maxRows: null as number | null,
    };

    const run = () => {
      if (state.failTable === table) {
        return {
          data: null,
          error: {
            message: `permission denied for table ${table}`,
            code: "42501",
          },
        };
      }
      let rows = (state.tables[table] ?? []).filter((row) =>
        query.filters.every((matches) => matches(row))
      );
      if (query.orderKey) {
        const key = query.orderKey;
        rows = [...rows].sort((a, b) => {
          const av = String(a[key]);
          const bv = String(b[key]);
          return query.ascending ? av.localeCompare(bv) : bv.localeCompare(av);
        });
      }
      if (query.maxRows !== null) rows = rows.slice(0, query.maxRows);
      return { data: rows, error: null };
    };

    // The supabase-js builder is loosely typed at runtime; the fake mirrors
    // only the calls the data layer makes on the tested paths.
    /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
    const builder: any = {
      select() {
        return builder;
      },
      eq(key: string, value: unknown) {
        query.filters.push((row) => row[key] === value);
        return builder;
      },
      gt(key: string, value: number) {
        query.filters.push((row) => Number(row[key]) > value);
        return builder;
      },
      order(key: string, options?: { ascending?: boolean }) {
        query.orderKey = key;
        query.ascending = options?.ascending !== false;
        return builder;
      },
      limit(count: number) {
        query.maxRows = count;
        return builder;
      },
      maybeSingle() {
        const result = run();
        if (result.error) {
          return Promise.resolve({ data: null, error: result.error });
        }
        return Promise.resolve({ data: result.data[0] ?? null, error: null });
      },
      single() {
        const result = run();
        if (result.error) {
          return Promise.resolve({ data: null, error: result.error });
        }
        return Promise.resolve({ data: result.data[0] ?? null, error: null });
      },
      insert(_values: Row) {
        return {
          select() {
            return this;
          },
          single() {
            return Promise.resolve({ data: { id: "new-1" }, error: null });
          },
        };
      },
      then(
        onFulfilled?: (value: FakeResult) => unknown,
        onRejected?: (reason: unknown) => unknown
      ) {
        return Promise.resolve(run()).then(onFulfilled, onRejected);
      },
    };
    return builder;
  }

  return {
    auth: {
      getUser: async () => ({ data: { user: { id: "owner-1" } }, error: null }),
    },
    from: (table: string) => build(table),
  };
}
