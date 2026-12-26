import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

/**
 * Runs the REAL migration files against a genuine Postgres (PGlite: Postgres
 * compiled to WebAssembly) with a stand-in for Supabase Auth, then proves the
 * row-level security, grants and constraints that demo mode can never show.
 */

const MIGRATIONS_DIR = fileURLToPath(new URL("../supabase/migrations", import.meta.url));
const OWNER_A = "00000000-0000-4000-8000-00000000000a";
const OWNER_B = "00000000-0000-4000-8000-00000000000b";

/** The parts of Supabase Auth the schema references. */
const AUTH_STUB = `
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key);
create role authenticated;
create role anon;
grant usage on schema auth to authenticated;
create or replace function auth.uid() returns uuid
language sql stable as $$
  select nullif(current_setting('rekora.test_uid', true), '')::uuid
$$;
`;

function migrationFiles() {
  return readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith(".sql"))
    .sort();
}

async function applyMigrations(db: PGlite, files: string[] = migrationFiles()) {
  for (const file of files) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
  }
}

async function newDatabase(): Promise<PGlite> {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(AUTH_STUB);
  return db;
}

/** Switch the session to a signed-in business owner (or a signed-out user). */
async function signIn(db: PGlite, ownerId: string | null, role = "authenticated") {
  await db.exec("reset role");
  await db.exec(`set role ${role}`);
  await db.exec(`set rekora.test_uid = '${ownerId ?? ""}'`);
}

async function asAdmin(db: PGlite) {
  await db.exec("reset role");
  await db.exec(`set rekora.test_uid = ''`);
}

async function businessOf(db: PGlite, ownerId: string): Promise<string> {
  const result = await db.query<{ id: string }>(
    "select id from public.businesses where owner_id = $1",
    [ownerId]
  );
  return result.rows[0]!.id;
}

/** A stable UUID for a fixture name. */
function uuidFor(tag: string): string {
  const hex = createHash("md5").update(tag).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/** A customer, sale and payment owned by `owner` (inserted as that owner). */
async function seedPaidSale(db: PGlite, ownerId: string, tag: string) {
  await signIn(db, ownerId);
  const business = await businessOf(db, ownerId);
  await db.query(
    "insert into public.customers (id, business_id, name) values ($1, $2, 'Ada')",
    [uuidFor(`customer-${tag}`), business]
  );
  await db.query(
    `insert into public.sales (id, business_id, customer_id, description, total_kobo, client_request_id)
     values ($1, $2, $3, 'Shoes', 2000000, $4)`,
    [uuidFor(`sale-${tag}`), business, uuidFor(`customer-${tag}`), `req-${tag}`]
  );
  await db.query(
    `insert into public.payments (id, business_id, sale_id, amount_kobo, method, client_request_id)
     values ($1, $2, $3, 2000000, 'transfer', $4)`,
    [uuidFor(`payment-${tag}`), business, uuidFor(`sale-${tag}`), `req-${tag}:first`]
  );
  return business;
}

describe("migration chain and payment_evidence (real Postgres + Supabase Auth stand-in)", () => {
  let db: PGlite;
  let businessA: string;
  let businessB: string;

  beforeAll(async () => {
    db = await newDatabase();
    await applyMigrations(db);
    await asAdmin(db);
    // The signup trigger (0002) gives each user a business automatically.
    await db.exec(`insert into auth.users (id) values ('${OWNER_A}'), ('${OWNER_B}')`);
    businessA = await businessOf(db, OWNER_A);
    businessB = await businessOf(db, OWNER_B);
  });

  afterAll(async () => {
    await db.close();
  });

  async function clearEvidence() {
    await asAdmin(db);
    await db.exec("delete from public.payment_evidence");
  }

  /** An unlinked claim, as the app writes it when the owner confirms. */
  const claimRow = (hash: string, business: string, createdBy = OWNER_A) => `
    insert into public.payment_evidence
      (business_id, created_by, image_hash, mime_type, amount_kobo, claim_request_id)
    values
      ('${business}', '${createdBy}', '${hash}', 'image/jpeg', 2500000, 'req-claim');
  `;

  it("applies every migration in order and leaves payment_evidence in its final shape", async () => {
    await asAdmin(db);
    const columns = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns
       where table_schema = 'public' and table_name = 'payment_evidence'
       order by column_name`
    );
    const names = columns.rows.map((row) => row.column_name);

    expect(names).toEqual(
      [
        "amount_kobo",
        "claim_request_id",
        "created_at",
        "created_by",
        "business_id",
        "direction",
        "extracted",
        "id",
        "image_hash",
        "mime_type",
        "paid_on",
        "payment_id",
        "provider",
        "reference",
        "updated_at",
      ].sort()
    );
    // 0005 removed the draft/discarded/deleted status model and its unused cleanup function.
    expect(names).not.toContain("status");
    const functions = await db.query<{ proname: string }>(
      "select proname from pg_proc where proname = 'delete_expired_payment_evidence'"
    );
    expect(functions.rows).toHaveLength(0);

    const rls = await db.query<{ relrowsecurity: boolean }>(
      "select relrowsecurity from pg_class where relname = 'payment_evidence'"
    );
    expect(rls.rows[0]!.relrowsecurity).toBe(true);
  });

  it("lets a signed-in owner claim, link, list and delete their own receipt evidence", async () => {
    await clearEvidence();
    await seedPaidSale(db, OWNER_A, "own");
    await signIn(db, OWNER_A);

    await db.exec(claimRow("a".repeat(64), businessA));
    await db.query(
      "update public.payment_evidence set payment_id = $1 where image_hash = $2",
      [uuidFor("payment-own"), "a".repeat(64)]
    );

    const linked = await db.query<{ payment_id: string }>(
      "select payment_id from public.payment_evidence"
    );
    expect(linked.rows).toEqual([{ payment_id: uuidFor("payment-own") }]);

    await db.query("delete from public.payment_evidence where image_hash = $1", ["a".repeat(64)]);
    const remaining = await db.query<{ count: number }>(
      "select count(*) from public.payment_evidence"
    );
    expect(remaining.rows[0]!.count).toBe(0);
  });

  it("hides another business's receipt evidence (row-level security)", async () => {
    await clearEvidence();
    await signIn(db, OWNER_A);
    await db.exec(claimRow("b".repeat(64), businessA));

    await signIn(db, OWNER_B);
    const visible = await db.query<{ count: number }>(
      "select count(*) from public.payment_evidence"
    );
    expect(visible.rows[0]!.count).toBe(0);

    // Nor can B update or delete it by guessing the id.
    const updated = await db.query("update public.payment_evidence set reference = 'stolen'");
    expect(updated.affectedRows).toBe(0);
    const deleted = await db.query("delete from public.payment_evidence");
    expect(deleted.affectedRows).toBe(0);
  });

  it("refuses to write evidence into another business", async () => {
    await clearEvidence();
    await signIn(db, OWNER_A);

    await expect(db.exec(claimRow("c".repeat(64), businessB))).rejects.toThrow(
      /row-level security/i
    );
  });

  it("allows the same screenshot fingerprint for two businesses but only once per business", async () => {
    await clearEvidence();
    const hash = "d".repeat(64);

    await signIn(db, OWNER_A);
    await db.exec(claimRow(hash, businessA));
    await signIn(db, OWNER_B);
    await db.exec(claimRow(hash, businessB, OWNER_B));

    await signIn(db, OWNER_A);
    await expect(db.exec(claimRow(hash, businessA))).rejects.toThrow(/unique/i);
  });

  it("only links to a payment that exists", async () => {
    await clearEvidence();
    await seedPaidSale(db, OWNER_A, "fk");
    await signIn(db, OWNER_A);
    await db.exec(claimRow("e".repeat(64), businessA));

    await expect(
      db.query(
        "update public.payment_evidence set payment_id = $1 where image_hash = $2",
        ["00000000-0000-4000-8000-00000000dead", "e".repeat(64)]
      )
    ).rejects.toThrow(/foreign key/i);
  });

  it("keeps signed-out visitors out entirely", async () => {
    await clearEvidence();
    await signIn(db, OWNER_A);
    await db.exec(claimRow("f".repeat(64), businessA));

    await signIn(db, null);
    const visible = await db.query<{ count: number }>(
      "select count(*) from public.payment_evidence"
    );
    expect(visible.rows[0]!.count).toBe(0);

    await signIn(db, null, "anon");
    await expect(db.query("select * from public.payment_evidence")).rejects.toThrow(
      /permission denied/i
    );
  });

  it("rejects values that would corrupt the record", async () => {
    await clearEvidence();
    await signIn(db, OWNER_A);
    const insert = (
      hash: string,
      mimeType: string,
      direction: string | null,
      amountKobo: number
    ) =>
      db.query(
        `insert into public.payment_evidence
           (business_id, created_by, image_hash, mime_type, direction, amount_kobo)
         values ($1, $2, $3, $4, $5, $6)`,
        [businessA, OWNER_A, hash, mimeType, direction, amountKobo]
      );

    await expect(insert("1".repeat(64), "image/tiff", null, 2500000)).rejects.toThrow(/check/i);
    await expect(insert("2".repeat(64), "image/jpeg", "sideways", 2500000)).rejects.toThrow(/check/i);
    await expect(insert("3".repeat(64), "image/jpeg", null, -500)).rejects.toThrow(/check/i);
    await expect(insert("too-short", "image/jpeg", null, 2500000)).rejects.toThrow(/check/i);
  });
});

describe("migration 0005 on a database that already ran 0004", () => {
  it("removes 0004-era unlinked drafts and keeps anything already linked to a payment", async () => {
    const files = migrationFiles();
    const db = await newDatabase();
    try {
      // Apply up to and including 0004, then create rows the 0004-era code made.
      await applyMigrations(db, files.slice(0, files.indexOf("0005_payment_evidence_lifecycle.sql")));
      await asAdmin(db);
      await db.exec(`insert into auth.users (id) values ('${OWNER_A}')`);
      const business = await seedPaidSale(db, OWNER_A, "legacy");
      await signIn(db, OWNER_A);
      await db.exec(`
        insert into public.payment_evidence
          (business_id, created_by, image_hash, mime_type, status, reference, amount_kobo)
        values
          ('${business}', '${OWNER_A}', '${"9".repeat(64)}', 'image/jpeg', 'draft', null, 1000000),
          ('${business}', '${OWNER_A}', '${"8".repeat(64)}', 'image/jpeg', 'discarded', 'OLD', 1000000);
      `);
      // What 0004 produced when its link step succeeded.
      await db.exec(`
        insert into public.payment_evidence
          (business_id, created_by, image_hash, mime_type, status, reference, amount_kobo, payment_id)
        values
          ('${business}', '${OWNER_A}', '${"7".repeat(64)}', 'image/jpeg', 'confirmed', 'KEPT', 2000000, '${uuidFor("payment-legacy")}');
      `);

      // Migrations always run as the database owner, not as a signed-in user.
      await asAdmin(db);
      await applyMigrations(db, files.slice(files.indexOf("0005_payment_evidence_lifecycle.sql")));

      const rows = await db.query<{ reference: string | null; payment_id: string | null }>(
        "select reference, payment_id from public.payment_evidence order by reference"
      );
      expect(rows.rows).toEqual([
        { reference: "KEPT", payment_id: uuidFor("payment-legacy") },
      ]);
    } finally {
      await db.close();
    }
  });
});
