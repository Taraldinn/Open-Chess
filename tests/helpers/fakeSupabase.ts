import { randomUUID } from 'node:crypto';

type Row = Record<string, any>;
type Op = 'select' | 'insert' | 'update' | 'delete' | 'upsert';

export interface FakeSupabaseOptions {
  tables?: Record<string, Row[]>;
  /** Make a given op on a table fail with this message. */
  failures?: { table: string; op: Op; message: string }[];
  user?: { id: string } | null;
  /** Tables whose insert().select() returns rows in reverse order (Postgres gives no RETURNING order guarantee). */
  reverseInsertReturn?: string[];
}

/**
 * Minimal in-memory stand-in for the supabase-js query builder, enough for the
 * server actions under test: eq / in / order / limit / single, insert / update /
 * delete / upsert, and awaiting the builder.
 */
export function createFakeSupabase(options: FakeSupabaseOptions = {}) {
  const tables: Record<string, Row[]> = {};
  for (const [name, rows] of Object.entries(options.tables ?? {})) {
    tables[name] = rows.map((r) => ({ ...r }));
  }
  const uploads: { bucket: string; path: string; contentType?: string }[] = [];

  const getTable = (name: string) => (tables[name] ??= []);

  function from(table: string) {
    let op: Op = 'select';
    let patch: Row | null = null;
    let inserted: Row[] = [];
    const filters: ((r: Row) => boolean)[] = [];
    let wantSingle: 'single' | 'maybe' | null = null;
    let headOnly = false;
    let wantCount = false;
    let limitN: number | null = null;
    let orderBy: { col: string; asc: boolean } | null = null;
    let selectCols: string | null = null;

    const failure = () =>
      options.failures?.find((f) => f.table === table && f.op === op) ?? null;

    function execute() {
      const fail = failure();
      if (fail) return { data: null, error: { message: fail.message }, count: null };
      const rows = getTable(table);
      if (op === 'insert' || op === 'upsert') {
        const out: Row[] = inserted.map((r) => ({ id: r.id ?? randomUUID(), ...r }));
        if (op === 'upsert') {
          for (const r of out) {
            const idx = rows.findIndex(
              (x) => r.player_id !== undefined && x.player_id === r.player_id
            );
            if (idx >= 0) rows[idx] = { ...rows[idx], ...r };
            else rows.push(r);
          }
        } else rows.push(...out);
        const returned = options.reverseInsertReturn?.includes(table) ? out.slice().reverse() : out;
        return finish(selectCols !== null ? returned : null);
      }
      const matched = rows.filter((r) => filters.every((f) => f(r)));
      if (op === 'update') {
        for (const r of matched) Object.assign(r, patch);
        return finish(selectCols !== null ? matched : null);
      }
      if (op === 'delete') {
        tables[table] = rows.filter((r) => !matched.includes(r));
        return finish(null);
      }
      let result = matched.slice();
      if (orderBy) {
        const { col, asc } = orderBy;
        result.sort((a, b) => (a[col] > b[col] ? 1 : a[col] < b[col] ? -1 : 0) * (asc ? 1 : -1));
      }
      if (limitN !== null) result = result.slice(0, limitN);
      return finish(headOnly ? null : result, matched.length);
    }

    function finish(data: Row[] | null, count?: number) {
      const countOut = wantCount ? (count ?? data?.length ?? 0) : null;
      if (wantSingle && data) {
        if (data.length === 0) {
          return {
            data: null,
            error: wantSingle === 'single' ? { message: 'No rows found' } : null,
            count: countOut,
          };
        }
        // A copy, like a real query result: later updates must not change what was already read.
        return { data: { ...data[0] }, error: null, count: countOut };
      }
      return { data, error: null, count: countOut };
    }

    const builder: any = {
      select(cols?: string, opts?: { count?: string; head?: boolean }) {
        selectCols = cols ?? '*';
        if (opts?.count) wantCount = true;
        if (opts?.head) headOnly = true;
        return builder;
      },
      insert(rows: Row | Row[]) {
        op = 'insert';
        inserted = (Array.isArray(rows) ? rows : [rows]).map((r) => ({ ...r }));
        return builder;
      },
      upsert(rows: Row | Row[]) {
        op = 'upsert';
        inserted = (Array.isArray(rows) ? rows : [rows]).map((r) => ({ ...r }));
        return builder;
      },
      update(p: Row) {
        op = 'update';
        patch = p;
        return builder;
      },
      delete() {
        op = 'delete';
        return builder;
      },
      eq(col: string, val: any) {
        filters.push((r) => r[col] === val);
        return builder;
      },
      in(col: string, vals: any[]) {
        filters.push((r) => vals.includes(r[col]));
        return builder;
      },
      order(col: string, o?: { ascending?: boolean }) {
        orderBy = { col, asc: o?.ascending !== false };
        return builder;
      },
      limit(n: number) {
        limitN = n;
        return builder;
      },
      single() {
        wantSingle = 'single';
        return builder;
      },
      maybeSingle() {
        wantSingle = 'maybe';
        return builder;
      },
      then(resolve: (v: any) => any, reject?: (e: any) => any) {
        try {
          return Promise.resolve(execute()).then(resolve, reject);
        } catch (e) {
          return Promise.reject(e).then(resolve, reject);
        }
      },
    };
    return builder;
  }

  const client = {
    from,
    auth: {
      getUser: async () => ({
        data: { user: options.user === undefined ? { id: 'admin-1' } : options.user },
      }),
    },
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, _file: unknown, opts?: { contentType?: string }) => {
          uploads.push({ bucket, path, contentType: opts?.contentType });
          return { data: { path }, error: null };
        },
        getPublicUrl: (path: string) => ({
          data: { publicUrl: `https://project.supabase.co/storage/v1/object/public/${bucket}/${path}` },
        }),
      }),
    },
  };

  return { client, tables, uploads };
}
