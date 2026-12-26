import { promises as fs } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  calculatePaidSoFarKobo,
  calculateSaleBalanceKobo,
  deriveSaleStatus,
  validateAddPaymentInput,
  validateCorrectSaleInput,
  validateCreateSaleInput,
} from "@/lib/calculations";
import { getLagosTodayISO } from "@/lib/dates";
import { buildActivityFeed, type ActivityItem } from "@/lib/activity";
import {
  customersLimitMessage,
  getLagosMonthRange,
  getPilotLimits,
  salesThisMonthMessage,
} from "@/lib/limits";
import { formatKoboAsNaira } from "@/lib/money";
import {
  EVIDENCE_ALREADY_RECORDED,
  EVIDENCE_CLAIM_IN_FLIGHT_MS,
  EVIDENCE_CLAIM_TTL_MS,
  EVIDENCE_IN_ANOTHER_WINDOW,
} from "@/lib/ai/payment-draft";
import {
  summarizeBusiness,
  type BusinessSummary,
  type SummaryPeriod,
} from "@/lib/summary";
import type {
  ActionResult,
  AddPaymentInput,
  Business,
  CancelSaleInput,
  ChangeHistoryEntry,
  CorrectSaleInput,
  CreateSaleInput,
  Customer,
  CustomerDetail,
  CustomerWithSummary,
  EvidenceClaimResult,
  Payment,
  PaymentEvidenceInput,
  PaymentEvidenceRecord,
  Sale,
  SaleDetail,
  SaleWithSummary,
} from "@/lib/types";

interface DemoDatabase {
  businesses: Business[];
  customers: Customer[];
  sales: Sale[];
  payments: Payment[];
  history: ChangeHistoryEntry[];
  paymentEvidence?: PaymentEvidenceRecord[];
}

export const DEFAULT_DEMO_OWNER_ID = "owner-demo-001";
const DEMO_DB_PATH = path.join(process.cwd(), ".rekora-demo-db.json");

function createInitialSeed(): DemoDatabase {
  const today = getLagosTodayISO();
  const nowIso = new Date().toISOString();
  const bizId = "biz-demo-001";
  const ownerId = DEFAULT_DEMO_OWNER_ID;

  const adaId = "cust-ada-001";
  const tobiId = "cust-tobi-002";
  const zainabId = "cust-zainab-003";

  const sale1Id = "sale-shirts-001";
  const sale2Id = "sale-bag-002";
  const sale3Id = "sale-sneakers-003";

  return {
    businesses: [
      {
        id: bizId,
        owner_id: ownerId,
        name: "Adaeze Closet (Demo)",
        created_at: nowIso,
        updated_at: nowIso,
      },
    ],
    customers: [
      {
        id: adaId,
        business_id: bizId,
        name: "Amaka Okafor",
        phone: "0803 412 8890",
        notes: "Prefers transfer receipts on WhatsApp",
        archived: false,
        created_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: tobiId,
        business_id: bizId,
        name: "Tunde Bakare",
        phone: "0812 901 3341",
        notes: null,
        archived: false,
        created_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: zainabId,
        business_id: bizId,
        name: "Zainab Bello",
        phone: "0706 550 1122",
        notes: null,
        archived: false,
        created_at: nowIso,
        updated_at: nowIso,
      },
    ],
    sales: [
      {
        id: sale1Id,
        business_id: bizId,
        customer_id: adaId,
        description: "Three shirts",
        total_kobo: 4500000, // ₦45,000
        sale_date: today,
        due_date: null,
        status_flag: "active",
        note: "Balance on delivery",
        client_request_id: "seed-sale-1",
        created_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: sale2Id,
        business_id: bizId,
        customer_id: tobiId,
        description: "Leather crossbody bag",
        total_kobo: 3200000, // ₦32,000
        sale_date: "2026-12-10",
        due_date: "2026-12-15",
        status_flag: "active",
        note: null,
        client_request_id: "seed-sale-2",
        created_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: sale3Id,
        business_id: bizId,
        customer_id: zainabId,
        description: "Two silk scarves",
        total_kobo: 1800000, // ₦18,000
        sale_date: today,
        due_date: null,
        status_flag: "active",
        note: null,
        client_request_id: "seed-sale-3",
        created_at: nowIso,
        updated_at: nowIso,
      },
    ],
    payments: [
      {
        id: "pay-seed-001",
        business_id: bizId,
        sale_id: sale1Id,
        amount_kobo: 3000000, // ₦30,000
        paid_on: today,
        method: "transfer",
        note: "OPay transfer",
        kind: "payment",
        reversed: false,
        client_request_id: "seed-pay-1",
        created_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: "pay-seed-002",
        business_id: bizId,
        sale_id: sale2Id,
        amount_kobo: 1200000, // ₦12,000
        paid_on: "2026-12-10",
        method: "cash",
        note: "Deposit",
        kind: "payment",
        reversed: false,
        client_request_id: "seed-pay-2",
        created_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: "pay-seed-003",
        business_id: bizId,
        sale_id: sale3Id,
        amount_kobo: 1800000, // ₦18,000
        paid_on: today,
        method: "transfer",
        note: null,
        kind: "payment",
        reversed: false,
        client_request_id: "seed-pay-3",
        created_at: nowIso,
        updated_at: nowIso,
      },
    ],
    history: [],
    paymentEvidence: [],
  };
}

async function readDb(dbPath = DEMO_DB_PATH): Promise<DemoDatabase> {
  try {
    const raw = await fs.readFile(dbPath, "utf-8");
    const parsed = JSON.parse(raw) as DemoDatabase & { business?: Business };
    // Migrate single-business seed cleanly if an earlier file exists
    if (!Array.isArray(parsed.businesses) && parsed.business) {
      return {
        businesses: [parsed.business],
        customers: parsed.customers ?? [],
        sales: parsed.sales ?? [],
        payments: parsed.payments ?? [],
        history: parsed.history ?? [],
        paymentEvidence: parsed.paymentEvidence ?? [],
      };
    }
    return {
      ...parsed,
      paymentEvidence: parsed.paymentEvidence ?? [],
    };
  } catch {
    const seed = createInitialSeed();
    await writeDb(seed, dbPath);
    return seed;
  }
}

async function writeDb(db: DemoDatabase, dbPath = DEMO_DB_PATH): Promise<void> {
  await fs.writeFile(dbPath, JSON.stringify(db, null, 2), "utf-8");
}

function ensureBusinessForOwner(db: DemoDatabase, ownerId: string): {
  business: Business;
  created: boolean;
} {
  const existing = db.businesses.find((b) => b.owner_id === ownerId);
  if (existing) {
    return { business: existing, created: false };
  }

  const nowIso = new Date().toISOString();
  const created: Business = {
    id: crypto.randomUUID(),
    owner_id: ownerId,
    name: null,
    created_at: nowIso,
    updated_at: nowIso,
  };
  db.businesses.push(created);
  return { business: created, created: true };
}

function summarizeSale(db: DemoDatabase, sale: Sale): SaleWithSummary {
  const customer = db.customers.find(
    (c) => c.id === sale.customer_id && c.business_id === sale.business_id
  );
  const salePayments = db.payments.filter(
    (p) => p.sale_id === sale.id && p.business_id === sale.business_id
  );
  const paidKobo = calculatePaidSoFarKobo(salePayments);
  const balanceKobo = calculateSaleBalanceKobo(sale.total_kobo, salePayments);
  const status = deriveSaleStatus(sale, balanceKobo);

  return {
    ...sale,
    customer_name: customer?.name ?? "Walk-in customer",
    customer_phone: customer?.phone ?? null,
    paid_kobo: paidKobo,
    balance_kobo: balanceKobo,
    status,
  };
}

function summarizeCustomer(
  db: DemoDatabase,
  customer: Customer
): CustomerWithSummary {
  const customerSales = db.sales
    .filter(
      (s) => s.customer_id === customer.id && s.business_id === customer.business_id
    )
    .map((s) => summarizeSale(db, s));

  const totalOwed = customerSales.reduce(
    (sum, s) => (s.status_flag === "active" ? sum + s.balance_kobo : sum),
    0
  );
  const openCount = customerSales.filter(
    (s) => s.status_flag === "active" && s.balance_kobo > 0
  ).length;
  const latestUpdate = customerSales.reduce(
    (latest, s) => (s.updated_at > latest ? s.updated_at : latest),
    customer.updated_at
  );

  return {
    ...customer,
    total_owed_kobo: totalOwed,
    sales_count: customerSales.length,
    open_sales_count: openCount,
    last_activity_at: latestUpdate,
  };
}

export function createDemoStore(dbPath = DEMO_DB_PATH) {
  return {
    async getDashboardData(ownerId = DEFAULT_DEMO_OWNER_ID): Promise<{
      business: Business;
      totalOwedKobo: number;
      owingCount: number;
      recentSales: SaleWithSummary[];
    }> {
      const db = await readDb(dbPath);
      const { business, created } = ensureBusinessForOwner(db, ownerId);
      if (created) {
        await writeDb(db, dbPath);
      }

      const summaries = db.sales
        .filter((s) => s.business_id === business.id)
        .map((s) => summarizeSale(db, s))
        .sort((a, b) => b.created_at.localeCompare(a.created_at));

      const openSales = summaries.filter(
        (s) => s.status_flag === "active" && s.balance_kobo > 0
      );
      const totalOwedKobo = openSales.reduce((acc, s) => acc + s.balance_kobo, 0);

      return {
        business,
        totalOwedKobo,
        owingCount: openSales.length,
        recentSales: summaries.slice(0, 8),
      };
    },

    async updateBusinessName(
      name: string,
      ownerId = DEFAULT_DEMO_OWNER_ID
    ): Promise<ActionResult<Business>> {
      const db = await readDb(dbPath);
      const { business } = ensureBusinessForOwner(db, ownerId);
      business.name = name.trim() || null;
      business.updated_at = new Date().toISOString();
      await writeDb(db, dbPath);
      return { ok: true, data: business };
    },

    async listOwing(
      sort: "biggest" | "oldest" = "biggest",
      ownerId = DEFAULT_DEMO_OWNER_ID
    ): Promise<SaleWithSummary[]> {
      const db = await readDb(dbPath);
      const { business, created } = ensureBusinessForOwner(db, ownerId);
      if (created) await writeDb(db, dbPath);

      const open = db.sales
        .filter((s) => s.business_id === business.id)
        .map((s) => summarizeSale(db, s))
        .filter((s) => s.status_flag === "active" && s.balance_kobo > 0);

      if (sort === "oldest") {
        return open.sort((a, b) => a.sale_date.localeCompare(b.sale_date));
      }
      return open.sort((a, b) => b.balance_kobo - a.balance_kobo);
    },

    async searchCustomers(
      query: string,
      limit = 8,
      ownerId = DEFAULT_DEMO_OWNER_ID
    ): Promise<CustomerWithSummary[]> {
      const db = await readDb(dbPath);
      const { business, created } = ensureBusinessForOwner(db, ownerId);
      if (created) await writeDb(db, dbPath);

      const q = query.trim().toLowerCase();
      const items = db.customers
        .filter((c) => c.business_id === business.id && !c.archived)
        .filter((c) => {
          if (!q) return true;
          return (
            c.name.toLowerCase().includes(q) ||
            (c.phone?.toLowerCase().includes(q) ?? false)
          );
        })
        .map((c) => summarizeCustomer(db, c))
        .sort((a, b) => b.last_activity_at.localeCompare(a.last_activity_at));

      return items.slice(0, limit);
    },

    async getRecentItemSuggestions(
      limit = 6,
      ownerId = DEFAULT_DEMO_OWNER_ID
    ): Promise<Array<{ description: string; total_kobo: number }>> {
      const db = await readDb(dbPath);
      const { business, created } = ensureBusinessForOwner(db, ownerId);
      if (created) await writeDb(db, dbPath);

      const seen = new Set<string>();
      const results: Array<{ description: string; total_kobo: number }> = [];
      const sorted = db.sales
        .filter((s) => s.business_id === business.id)
        .sort((a, b) => b.created_at.localeCompare(a.created_at));

      for (const sale of sorted) {
        const key = sale.description.trim().toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          results.push({ description: sale.description, total_kobo: sale.total_kobo });
        }
        if (results.length >= limit) break;
      }
      return results;
    },

    async getSaleDetail(
      saleId: string,
      ownerId = DEFAULT_DEMO_OWNER_ID
    ): Promise<SaleDetail | null> {
      const db = await readDb(dbPath);
      const { business } = ensureBusinessForOwner(db, ownerId);
      const sale = db.sales.find(
        (s) => s.id === saleId && s.business_id === business.id
      );
      if (!sale) return null;

      const summary = summarizeSale(db, sale);
      const payments = db.payments
        .filter((p) => p.sale_id === sale.id && p.business_id === business.id)
        .sort(
          (a, b) =>
            b.paid_on.localeCompare(a.paid_on) ||
            b.created_at.localeCompare(a.created_at)
        );
      const paymentIds = new Set(payments.map((p) => p.id));
      const history = db.history
        .filter(
          (h) =>
            h.business_id === business.id &&
            ((h.table_name === "sales" && h.record_id === sale.id) ||
              (h.table_name === "payments" && paymentIds.has(h.record_id)))
        )
        .sort((a, b) => b.changed_at.localeCompare(a.changed_at));

      return {
        ...summary,
        payments,
        history,
      };
    },

    async findSaleByRequestId(
      clientRequestId: string,
      ownerId = DEFAULT_DEMO_OWNER_ID
    ): Promise<SaleWithSummary | null> {
      const db = await readDb(dbPath);
      const { business } = ensureBusinessForOwner(db, ownerId);
      const sale = db.sales.find(
        (s) =>
          s.business_id === business.id &&
          s.client_request_id === clientRequestId
      );
      return sale ? summarizeSale(db, sale) : null;
    },

    async findPaymentByRequestId(
      saleId: string,
      clientRequestId: string,
      ownerId = DEFAULT_DEMO_OWNER_ID
    ): Promise<SaleWithSummary | null> {
      const db = await readDb(dbPath);
      const { business } = ensureBusinessForOwner(db, ownerId);
      const payment = db.payments.find(
        (p) =>
          p.business_id === business.id &&
          p.sale_id === saleId &&
          p.client_request_id === clientRequestId
      );
      if (!payment) return null;
      const sale = db.sales.find(
        (s) => s.id === saleId && s.business_id === business.id
      );
      return sale ? summarizeSale(db, sale) : null;
    },

    async getCustomerDetail(
      customerId: string,
      ownerId = DEFAULT_DEMO_OWNER_ID
    ): Promise<CustomerDetail | null> {
      const db = await readDb(dbPath);
      const { business } = ensureBusinessForOwner(db, ownerId);
      const customer = db.customers.find(
        (c) => c.id === customerId && c.business_id === business.id
      );
      if (!customer) return null;

      const sales = db.sales
        .filter(
          (s) => s.customer_id === customer.id && s.business_id === business.id
        )
        .map((s) => summarizeSale(db, s))
        .sort(
          (a, b) =>
            b.sale_date.localeCompare(a.sale_date) ||
            b.created_at.localeCompare(a.created_at)
        );

      const saleIds = new Set(sales.map((s) => s.id));
      const payments = db.payments
        .filter((p) => p.business_id === business.id && saleIds.has(p.sale_id))
        .sort((a, b) => b.paid_on.localeCompare(a.paid_on));

      return {
        customer: summarizeCustomer(db, customer),
        sales,
        payments,
      };
    },

    async getActivityFeed(
      ownerId = DEFAULT_DEMO_OWNER_ID
    ): Promise<ActivityItem[]> {
      const db = await readDb(dbPath);
      const { business, created } = ensureBusinessForOwner(db, ownerId);
      if (created) await writeDb(db, dbPath);

      const sales = db.sales
        .filter((s) => s.business_id === business.id)
        .map((s) => summarizeSale(db, s));
      const payments = db.payments.filter(
        (p) => p.business_id === business.id
      );

      return buildActivityFeed({ sales, payments });
    },

    async getBusinessSummary(
      period: SummaryPeriod = "month",
      ownerId = DEFAULT_DEMO_OWNER_ID
    ): Promise<BusinessSummary> {
      const db = await readDb(dbPath);
      const { business, created } = ensureBusinessForOwner(db, ownerId);
      if (created) await writeDb(db, dbPath);

      const sales = db.sales
        .filter((s) => s.business_id === business.id)
        .map((s) => summarizeSale(db, s));
      const payments = db.payments.filter(
        (p) => p.business_id === business.id
      );
      const customers = db.customers
        .filter((c) => c.business_id === business.id && !c.archived)
        .map((c) => summarizeCustomer(db, c));

      return summarizeBusiness({ sales, payments, customers, period });
    },

    async createSale(
      input: CreateSaleInput,
      ownerId = DEFAULT_DEMO_OWNER_ID
    ): Promise<ActionResult<SaleWithSummary>> {
      const validationError = validateCreateSaleInput(input);
      if (validationError) {
        return { ok: false, error: validationError, code: "VALIDATION_ERROR" };
      }

      const db = await readDb(dbPath);
      const { business } = ensureBusinessForOwner(db, ownerId);

      // Idempotency scoped to this business
      const existingByReq = db.sales.find(
        (s) =>
          s.business_id === business.id &&
          s.client_request_id === input.clientRequestId
      );
      if (existingByReq) {
        return { ok: true, data: summarizeSale(db, existingByReq) };
      }

      // T6: soft monthly sales limit, scoped to this business.
      const limits = getPilotLimits();
      if (limits.maxSalesPerMonth !== null) {
        const { start, endExclusive } = getLagosMonthRange(input.saleDate);
        const salesThisMonth = db.sales.filter(
          (sale) =>
            sale.business_id === business.id &&
            sale.sale_date >= start &&
            sale.sale_date < endExclusive
        ).length;
        if (salesThisMonth >= limits.maxSalesPerMonth) {
          return {
            ok: false,
            error: salesThisMonthMessage(limits.maxSalesPerMonth),
            code: "LIMIT_REACHED",
          };
        }
      }

      const nowIso = new Date().toISOString();

      let customer = input.customerId
        ? db.customers.find(
            (c) => c.id === input.customerId && c.business_id === business.id
          )
        : undefined;

      if (input.customerId && !customer) {
        return { ok: false, error: "Customer not found.", code: "NOT_FOUND" };
      }

      if (!customer) {
        const targetName = input.customerName?.trim() || "Walk-in customer";
        const targetPhone = input.customerPhone?.trim() || null;

        if (targetName.toLowerCase() === "walk-in customer") {
          customer = db.customers.find(
            (c) =>
              c.business_id === business.id &&
              !c.archived &&
              c.name.toLowerCase() === "walk-in customer"
          );
        }

        if (!customer) {
          // T6: soft customer limit, scoped to this business.
          if (limits.maxCustomers !== null) {
            const customerCount = db.customers.filter(
              (c) => c.business_id === business.id && !c.archived
            ).length;
            if (customerCount >= limits.maxCustomers) {
              return {
                ok: false,
                error: customersLimitMessage(limits.maxCustomers),
                code: "LIMIT_REACHED",
              };
            }
          }

          customer = {
            id: crypto.randomUUID(),
            business_id: business.id,
            name: targetName,
            phone: targetPhone,
            notes: null,
            archived: false,
            created_at: nowIso,
            updated_at: nowIso,
          };
          db.customers.push(customer);
        }
      }

      if (!input.confirmDuplicate) {
        const targetLower = customer.name.trim().toLowerCase();
        const possibleDup = db.sales.find((s) => {
          if (
            s.business_id !== business.id ||
            s.status_flag !== "active" ||
            s.total_kobo !== input.totalKobo ||
            s.sale_date !== input.saleDate
          ) {
            return false;
          }
          if (s.customer_id === customer.id) {
            return true;
          }
          const existingCust = db.customers.find((c) => c.id === s.customer_id);
          return existingCust?.name.trim().toLowerCase() === targetLower;
        });
        if (possibleDup) {
          return {
            ok: false,
            error: "This looks like a sale you already recorded. Save anyway?",
            code: "DUPLICATE_WARNING",
          };
        }
      }

      const sale: Sale = {
        id: crypto.randomUUID(),
        business_id: business.id,
        customer_id: customer.id,
        description: input.description.trim(),
        total_kobo: input.totalKobo,
        sale_date: input.saleDate,
        due_date: input.dueDate || null,
        status_flag: "active",
        note: input.note?.trim() || null,
        client_request_id: input.clientRequestId,
        created_at: nowIso,
        updated_at: nowIso,
      };

      db.sales.push(sale);

      if (input.firstPaymentKobo && input.firstPaymentKobo > 0) {
        const payment: Payment = {
          id: crypto.randomUUID(),
          business_id: business.id,
          sale_id: sale.id,
          amount_kobo: input.firstPaymentKobo,
          paid_on: input.saleDate,
          method: input.firstPaymentMethod ?? "transfer",
          note: null,
          kind: "payment",
          reversed: false,
          client_request_id: `${input.clientRequestId}:first`,
          created_at: nowIso,
          updated_at: nowIso,
        };
        db.payments.push(payment);
      }

      await writeDb(db, dbPath);
      return { ok: true, data: summarizeSale(db, sale) };
    },

    async addPayment(
      input: AddPaymentInput,
      ownerId = DEFAULT_DEMO_OWNER_ID
    ): Promise<ActionResult<SaleWithSummary>> {
      const db = await readDb(dbPath);
      const { business } = ensureBusinessForOwner(db, ownerId);
      const sale = db.sales.find(
        (s) => s.id === input.saleId && s.business_id === business.id
      );
      if (!sale) {
        return { ok: false, error: "Sale not found.", code: "NOT_FOUND" };
      }

      const existingReq = db.payments.find(
        (p) =>
          p.business_id === business.id &&
          p.client_request_id === input.clientRequestId
      );
      if (existingReq) {
        return { ok: true, data: summarizeSale(db, sale) };
      }

      const existingPayments = db.payments.filter(
        (p) => p.sale_id === sale.id && p.business_id === business.id
      );
      const error = validateAddPaymentInput(sale, existingPayments, input);
      if (error) {
        return { ok: false, error, code: "VALIDATION_ERROR" };
      }

      const nowIso = new Date().toISOString();
      const payment: Payment = {
        id: crypto.randomUUID(),
        business_id: business.id,
        sale_id: sale.id,
        amount_kobo: input.amountKobo,
        paid_on: input.paidOn,
        method: input.method,
        note: input.note?.trim() || null,
        kind: input.kind ?? "payment",
        reversed: false,
        client_request_id: input.clientRequestId,
        created_at: nowIso,
        updated_at: nowIso,
      };

      db.payments.push(payment);
      sale.updated_at = nowIso;
      await writeDb(db, dbPath);

      return { ok: true, data: summarizeSale(db, sale) };
    },

    async correctSale(
      input: CorrectSaleInput,
      ownerId = DEFAULT_DEMO_OWNER_ID
    ): Promise<ActionResult<SaleWithSummary>> {
      const db = await readDb(dbPath);
      const { business } = ensureBusinessForOwner(db, ownerId);
      const sale = db.sales.find(
        (s) => s.id === input.saleId && s.business_id === business.id
      );
      if (!sale) {
        return { ok: false, error: "Sale not found.", code: "NOT_FOUND" };
      }

      const payments = db.payments.filter(
        (p) => p.sale_id === sale.id && p.business_id === business.id
      );
      const error = validateCorrectSaleInput(payments, input);
      if (error) {
        return { ok: false, error, code: "VALIDATION_ERROR" };
      }

      const beforeText = `${sale.description} · ${formatKoboAsNaira(
        sale.total_kobo
      )} · due ${sale.due_date ?? "none"}`;
      const nowIso = new Date().toISOString();

      sale.description = input.description.trim();
      sale.total_kobo = input.totalKobo;
      sale.sale_date = input.saleDate;
      sale.due_date = input.dueDate || null;
      sale.note = input.note?.trim() || null;
      sale.updated_at = nowIso;

      const afterText = `${sale.description} · ${formatKoboAsNaira(
        sale.total_kobo
      )} · due ${sale.due_date ?? "none"}`;

      db.history.push({
        id: crypto.randomUUID(),
        business_id: business.id,
        table_name: "sales",
        record_id: sale.id,
        summary: "Sale corrected",
        before_text: beforeText,
        after_text: afterText,
        changed_by: business.owner_id,
        changed_at: nowIso,
      });

      await writeDb(db, dbPath);
      return { ok: true, data: summarizeSale(db, sale) };
    },

    async reversePayment(
      paymentId: string,
      ownerId = DEFAULT_DEMO_OWNER_ID
    ): Promise<ActionResult<SaleWithSummary>> {
      const db = await readDb(dbPath);
      const { business } = ensureBusinessForOwner(db, ownerId);
      const payment = db.payments.find(
        (p) => p.id === paymentId && p.business_id === business.id
      );
      if (!payment) {
        return { ok: false, error: "Payment not found.", code: "NOT_FOUND" };
      }
      if (payment.reversed) {
        return {
          ok: false,
          error: "This payment has already been reversed.",
          code: "CONFLICT",
        };
      }

      const sale = db.sales.find(
        (s) => s.id === payment.sale_id && s.business_id === business.id
      );
      if (!sale) {
        return { ok: false, error: "Sale not found.", code: "NOT_FOUND" };
      }

      const nowIso = new Date().toISOString();
      payment.reversed = true;
      payment.updated_at = nowIso;
      sale.updated_at = nowIso;

      db.history.push({
        id: crypto.randomUUID(),
        business_id: business.id,
        table_name: "payments",
        record_id: payment.id,
        summary: "Payment reversed",
        before_text: `${formatKoboAsNaira(payment.amount_kobo)} (${
          payment.method
        }) active`,
        after_text: `${formatKoboAsNaira(payment.amount_kobo)} (${
          payment.method
        }) reversed`,
        changed_by: business.owner_id,
        changed_at: nowIso,
      });

      await writeDb(db, dbPath);
      return { ok: true, data: summarizeSale(db, sale) };
    },

    async cancelSale(
      inputOrSaleId: string | CancelSaleInput,
      ownerId = DEFAULT_DEMO_OWNER_ID
    ): Promise<ActionResult<SaleWithSummary>> {
      const input: CancelSaleInput =
        typeof inputOrSaleId === "string"
          ? { saleId: inputOrSaleId }
          : inputOrSaleId;

      const db = await readDb(dbPath);
      const { business } = ensureBusinessForOwner(db, ownerId);
      const sale = db.sales.find(
        (s) => s.id === input.saleId && s.business_id === business.id
      );
      if (!sale) {
        return { ok: false, error: "Sale not found.", code: "NOT_FOUND" };
      }

      const salePayments = db.payments.filter(
        (p) => p.sale_id === sale.id && p.business_id === business.id
      );
      const refundKobo = input.refundAmountKobo ?? 0;

      if (refundKobo > 0) {
        const refundReqId =
          input.refundClientRequestId?.trim() || `${sale.id}:cancel-refund`;
        const existingRefund = db.payments.find(
          (p) =>
            p.business_id === business.id &&
            p.client_request_id === refundReqId
        );

        if (!existingRefund) {
          const refundError = validateAddPaymentInput(sale, salePayments, {
            saleId: sale.id,
            amountKobo: refundKobo,
            paidOn: input.refundDate ?? getLagosTodayISO(),
            method: input.refundMethod ?? "transfer",
            kind: "refund",
            note: input.refundNote ?? "Refund on cancelled sale",
            clientRequestId: refundReqId,
          });
          if (refundError) {
            return { ok: false, error: refundError, code: "VALIDATION_ERROR" };
          }

          const nowIso = new Date().toISOString();
          db.payments.push({
            id: crypto.randomUUID(),
            business_id: business.id,
            sale_id: sale.id,
            amount_kobo: refundKobo,
            paid_on: input.refundDate ?? getLagosTodayISO(),
            method: input.refundMethod ?? "transfer",
            note: input.refundNote?.trim() || "Refund on cancelled sale",
            kind: "refund",
            reversed: false,
            client_request_id: refundReqId,
            created_at: nowIso,
            updated_at: nowIso,
          });
        }
      }

      if (sale.status_flag !== "cancelled") {
        const nowIso = new Date().toISOString();
        sale.status_flag = "cancelled";
        sale.updated_at = nowIso;

        const paidAfter = calculatePaidSoFarKobo(
          db.payments.filter(
            (p) => p.sale_id === sale.id && p.business_id === business.id
          )
        );
        const detailSuffix =
          refundKobo > 0
            ? ` · refunded ${formatKoboAsNaira(refundKobo)}`
            : paidAfter > 0
            ? ` · ${formatKoboAsNaira(paidAfter)} left on record`
            : "";

        db.history.push({
          id: crypto.randomUUID(),
          business_id: business.id,
          table_name: "sales",
          record_id: sale.id,
          summary: "Sale cancelled",
          before_text: `${sale.description} · active`,
          after_text: `${sale.description} · cancelled${detailSuffix}`,
          changed_by: business.owner_id,
          changed_at: nowIso,
        });
      }

      await writeDb(db, dbPath);
      return { ok: true, data: summarizeSale(db, sale) };
    },

    async listPaymentEvidence(
      ownerId = DEFAULT_DEMO_OWNER_ID
    ): Promise<PaymentEvidenceRecord[]> {
      const db = await readDb(dbPath);
      const { business } = ensureBusinessForOwner(db, ownerId);
      return (db.paymentEvidence ?? [])
        .filter((e) => e.business_id === business.id && e.payment_id !== null)
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
    },

    async claimPaymentEvidence(
      input: PaymentEvidenceInput,
      claimRequestId: string,
      ownerId = DEFAULT_DEMO_OWNER_ID
    ): Promise<EvidenceClaimResult> {
      if (!/^[a-f0-9]{32,128}$/i.test(input.imageHash)) {
        return { ok: false, error: "Invalid image fingerprint.", code: "VALIDATION_ERROR" };
      }
      const db = await readDb(dbPath);
      const { business } = ensureBusinessForOwner(db, ownerId);
      const nowMs = Date.now();

      // Retention: forget this business's abandoned claims.
      db.paymentEvidence = (db.paymentEvidence ?? []).filter(
        (e) =>
          !(
            e.business_id === business.id &&
            e.payment_id === null &&
            nowMs - Date.parse(e.created_at) > EVIDENCE_CLAIM_TTL_MS
          )
      );

      const fields = {
        image_hash: input.imageHash,
        mime_type: input.mimeType,
        extracted: input.extracted,
        reference: input.reference,
        direction: input.direction,
        provider: input.provider,
        amount_kobo: input.amountKobo,
        paid_on: input.paidOn,
      };
      const existing = db.paymentEvidence.find(
        (e) => e.business_id === business.id && e.image_hash === input.imageHash
      );

      if (existing) {
        if (existing.payment_id !== null) {
          return { ok: false, error: EVIDENCE_ALREADY_RECORDED, code: "DUPLICATE_WARNING" };
        }
        const heldByAnotherRequest =
          Boolean(existing.claim_request_id) &&
          existing.claim_request_id !== claimRequestId &&
          nowMs - Date.parse(existing.updated_at) < EVIDENCE_CLAIM_IN_FLIGHT_MS;
        if (heldByAnotherRequest) {
          return { ok: false, error: EVIDENCE_IN_ANOTHER_WINDOW, code: "DUPLICATE_WARNING" };
        }
        Object.assign(existing, fields, {
          claim_request_id: claimRequestId,
          updated_at: new Date().toISOString(),
        });
        await writeDb(db, dbPath);
        return { ok: true, data: existing, created: false };
      }

      const nowIso = new Date().toISOString();
      const record: PaymentEvidenceRecord = {
        id: crypto.randomUUID(),
        business_id: business.id,
        created_by: ownerId,
        ...fields,
        claim_request_id: claimRequestId,
        payment_id: null,
        created_at: nowIso,
        updated_at: nowIso,
      };
      db.paymentEvidence = [...(db.paymentEvidence ?? []), record];
      await writeDb(db, dbPath);
      return { ok: true, data: record, created: true };
    },

    async linkPaymentEvidence(
      id: string,
      link: { paymentId: string | null },
      ownerId = DEFAULT_DEMO_OWNER_ID
    ): Promise<ActionResult<PaymentEvidenceRecord>> {
      const db = await readDb(dbPath);
      const { business } = ensureBusinessForOwner(db, ownerId);
      const record = (db.paymentEvidence ?? []).find(
        (e) => e.id === id && e.business_id === business.id
      );
      if (!record) {
        return { ok: false, error: "Evidence not found.", code: "NOT_FOUND" };
      }
      record.payment_id = link.paymentId;
      record.claim_request_id = null;
      record.updated_at = new Date().toISOString();
      await writeDb(db, dbPath);
      return { ok: true, data: record };
    },

    async deletePaymentEvidence(
      id: string,
      ownerId = DEFAULT_DEMO_OWNER_ID
    ): Promise<boolean> {
      const db = await readDb(dbPath);
      const { business } = ensureBusinessForOwner(db, ownerId);
      const before = (db.paymentEvidence ?? []).length;
      db.paymentEvidence = (db.paymentEvidence ?? []).filter(
        (e) => !(e.id === id && e.business_id === business.id)
      );
      if (db.paymentEvidence.length !== before) {
        await writeDb(db, dbPath);
        return true;
      }
      return false;
    },

    async listRefundableSales(
      query = "",
      limit = 20,
      ownerId = DEFAULT_DEMO_OWNER_ID
    ): Promise<SaleWithSummary[]> {
      const db = await readDb(dbPath);
      const { business } = ensureBusinessForOwner(db, ownerId);
      const paidBySale = new Map<string, number>();
      for (const p of db.payments ?? []) {
        if (p.business_id !== business.id || p.reversed) continue;
        paidBySale.set(
          p.sale_id,
          (paidBySale.get(p.sale_id) ?? 0) +
            (p.kind === "refund" ? -p.amount_kobo : p.amount_kobo)
        );
      }
      const refundable = (db.sales ?? [])
        .filter(
          (s) =>
            s.business_id === business.id &&
            s.status_flag === "active" &&
            (paidBySale.get(s.id) ?? 0) > 0
        )
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, limit);
      const trimmed = query.trim().toLowerCase();
      const filtered = trimmed
        ? refundable.filter((s) => {
            const customer = (db.customers ?? []).find(
              (c) => c.id === s.customer_id
            );
            return (customer?.name ?? "").toLowerCase().includes(trimmed);
          })
        : refundable;
      return filtered.map((s) => summarizeSale(db, s));
    },

    async getPaymentIdByRequestId(
      clientRequestId: string,
      ownerId = DEFAULT_DEMO_OWNER_ID
    ): Promise<string | null> {
      const db = await readDb(dbPath);
      const { business } = ensureBusinessForOwner(db, ownerId);
      const match = (db.payments ?? []).find(
        (p) =>
          p.business_id === business.id &&
          p.client_request_id === clientRequestId
      );
      return match?.id ?? null;
    },
  };
}

export const demoStore = createDemoStore();
