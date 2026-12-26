import { cookies } from "next/headers";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  validateAddPaymentInput,
  validateCorrectSaleInput,
  validateCreateSaleInput,
} from "@/lib/calculations";
import { getLagosTodayISO } from "@/lib/dates";
import { buildActivityFeed, type ActivityItem } from "@/lib/activity";
import {
  summarizeBusiness,
  type BusinessSummary,
  type SummaryPeriod,
} from "@/lib/summary";
import {
  customersLimitMessage,
  getLagosMonthRange,
  getPilotLimits,
  salesThisMonthMessage,
} from "@/lib/limits";
import type {
  ActionResult,
  AddPaymentInput,
  Business,
  CancelSaleInput,
  ChangeHistoryEntry,
  CorrectSaleInput,
  CreateSaleInput,
  CustomerDetail,
  CustomerWithSummary,
  CapturedPaymentResult,
  EvidenceClaimResult,
  Payment,
  PaymentEvidenceInput,
  PaymentEvidenceRecord,
  SaleDetail,
  SaleWithSummary,
} from "@/lib/types";
import {
  detectDuplicatePaymentEvidence,
  EVIDENCE_ALREADY_RECORDED,
  EVIDENCE_IN_ANOTHER_WINDOW,
  paymentEvidenceToExtraction,
  pickEvidenceFields,
} from "@/lib/ai/payment-draft";
import { reportError } from "@/lib/monitoring";
import { DEFAULT_DEMO_OWNER_ID, demoStore } from "./demo-store";

export const DEMO_OWNER_COOKIE = "rekora_demo_owner";

async function getDemoOwnerId(): Promise<string> {
  try {
    const cookieStore = await cookies();
    const value = cookieStore.get(DEMO_OWNER_COOKIE)?.value?.trim();
    return value || DEFAULT_DEMO_OWNER_ID;
  } catch {
    return DEFAULT_DEMO_OWNER_ID;
  }
}

/**
 * Supabase errors must never be swallowed: a failed read must throw so the
 * error page renders — it must never show up as ₦0, an empty list, a
 * "not found", or a skipped guard (AGENTS.md rule 2).
 */
function unwrapOrThrow<T>(
  result: { data: T | null; error: { message: string } | null },
  what: string
): T | null {
  if (result.error) {
    throw new Error(`${what} failed: ${result.error.message}`);
  }
  return result.data;
}

/** Same contract for count/head queries where the value rides on `count`. */
function assertNoError(
  result: { error: { message: string } | null },
  what: string
): void {
  if (result.error) {
    throw new Error(`${what} failed: ${result.error.message}`);
  }
}

/**
 * Ensures the signed-in Supabase user has a Business row (created on first login).
 */
async function ensureSupabaseBusiness(): Promise<Business | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const existing = unwrapOrThrow(
    await supabase
      .from("businesses")
      .select("*")
      .eq("owner_id", user.id)
      .maybeSingle(),
    "Load business"
  ) as Business | null;

  if (existing) return existing;

  const { data: created, error } = await supabase
    .from("businesses")
    .insert({ owner_id: user.id })
    .select("*")
    .single();

  if (error) {
    throw new Error(error.message);
  }
  return created as Business;
}

export async function getDashboardData(): Promise<{
  mode: "supabase" | "demo";
  authenticated: boolean;
  business: Business | null;
  totalOwedKobo: number;
  owingCount: number;
  recentSales: SaleWithSummary[];
}> {
  if (!isSupabaseConfigured()) {
    const ownerId = await getDemoOwnerId();
    const demo = await demoStore.getDashboardData(ownerId);
    return { mode: "demo", authenticated: true, ...demo };
  }

  const business = await ensureSupabaseBusiness();
  if (!business) {
    return {
      mode: "supabase",
      authenticated: false,
      business: null,
      totalOwedKobo: 0,
      owingCount: 0,
      recentSales: [],
    };
  }

  const supabase = await createSupabaseServerClient();
  const sales = unwrapOrThrow(
    await supabase
      .from("sales_with_balance")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50),
    "Load recent sales"
  ) as SaleWithSummary[];

  // "Still to collect" must cover every open sale in the database, not
  // just the latest page. The 50-row cap above is only for the
  // recent-sales list.
  const owed = unwrapOrThrow(
    await supabase
      .from("sales_with_balance")
      .select("balance_kobo")
      .eq("status_flag", "active")
      .gt("balance_kobo", 0),
    "Load open sales"
  ) as Array<{ balance_kobo: number | string }>;
  const totalOwedKobo = owed.reduce((sum, s) => sum + Number(s.balance_kobo), 0);

  return {
    mode: "supabase",
    authenticated: true,
    business,
    totalOwedKobo,
    owingCount: owed.length,
    recentSales: sales.slice(0, 8),
  };
}

export async function updateBusinessName(
  name: string
): Promise<ActionResult<Business>> {
  if (!isSupabaseConfigured()) {
    const ownerId = await getDemoOwnerId();
    return demoStore.updateBusinessName(name, ownerId);
  }

  const business = await ensureSupabaseBusiness();
  if (!business) {
    return { ok: false, error: "Please sign in first.", code: "NOT_FOUND" };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("businesses")
    .update({ name: name.trim() || null })
    .eq("id", business.id)
    .select("*")
    .single();

  if (error || !data) {
    return { ok: false, error: error?.message ?? "Could not update business name." };
  }

  return { ok: true, data: data as Business };
}

export async function listOwing(sort: "biggest" | "oldest" = "biggest"): Promise<SaleWithSummary[]> {
  if (!isSupabaseConfigured()) {
    const ownerId = await getDemoOwnerId();
    return demoStore.listOwing(sort, ownerId);
  }

  const supabase = await createSupabaseServerClient();
  const query = supabase
    .from("sales_with_balance")
    .select("*")
    .eq("status_flag", "active")
    .gt("balance_kobo", 0);

  const result =
    sort === "oldest"
      ? await query.order("sale_date", { ascending: true })
      : await query.order("balance_kobo", { ascending: false });

  return (unwrapOrThrow(result, "Load owing sales") ?? []) as SaleWithSummary[];
}

export async function searchCustomers(query: string, limit = 8): Promise<CustomerWithSummary[]> {
  if (!isSupabaseConfigured()) {
    const ownerId = await getDemoOwnerId();
    return demoStore.searchCustomers(query, limit, ownerId);
  }

  const supabase = await createSupabaseServerClient();
  let req = supabase
    .from("customers_with_summary")
    .select("*")
    .eq("archived", false)
    .order("last_activity_at", { ascending: false })
    .limit(limit);

  const trimmed = query.trim();
  if (trimmed) {
    req = req.or(`name.ilike.%${trimmed}%,phone.ilike.%${trimmed}%`);
  }

  const data = unwrapOrThrow(await req, "Search customers");
  return (data ?? []) as CustomerWithSummary[];
}

export async function getRecentItemSuggestions(
  limit = 6
): Promise<Array<{ description: string; total_kobo: number }>> {
  if (!isSupabaseConfigured()) {
    const ownerId = await getDemoOwnerId();
    return demoStore.getRecentItemSuggestions(limit, ownerId);
  }

  const supabase = await createSupabaseServerClient();
  const data = unwrapOrThrow(
    await supabase
      .from("sales")
      .select("description, total_kobo")
      .order("created_at", { ascending: false })
      .limit(20),
    "Load recent items"
  );

  const seen = new Set<string>();
  const results: Array<{ description: string; total_kobo: number }> = [];
  for (const row of data ?? []) {
    const key = String(row.description).trim().toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      results.push({
        description: String(row.description),
        total_kobo: Number(row.total_kobo),
      });
    }
    if (results.length >= limit) break;
  }
  return results;
}

export async function getSaleDetail(saleId: string): Promise<SaleDetail | null> {
  if (!isSupabaseConfigured()) {
    const ownerId = await getDemoOwnerId();
    return demoStore.getSaleDetail(saleId, ownerId);
  }

  const supabase = await createSupabaseServerClient();
  const sale = unwrapOrThrow(
    await supabase
      .from("sales_with_balance")
      .select("*")
      .eq("id", saleId)
      .maybeSingle(),
    "Load sale"
  ) as SaleWithSummary | null;

  if (!sale) return null;

  const payments = (unwrapOrThrow(
    await supabase
      .from("payments")
      .select("*")
      .eq("sale_id", saleId)
      .order("paid_on", { ascending: false }),
    "Load payments"
  ) ?? []) as Payment[];

  const paymentIds = payments.map((p) => p.id as string);
  const saleHistory = (unwrapOrThrow(
    await supabase
      .from("change_history")
      .select("*")
      .eq("table_name", "sales")
      .eq("record_id", saleId),
    "Load sale history"
  ) ?? []) as ChangeHistoryEntry[];

  const paymentHistory =
    paymentIds.length > 0
      ? ((unwrapOrThrow(
          await supabase
            .from("change_history")
            .select("*")
            .eq("table_name", "payments")
            .in("record_id", paymentIds),
          "Load payment history"
        ) ?? []) as ChangeHistoryEntry[])
      : [];

  const history = [...saleHistory, ...paymentHistory].sort((a, b) =>
    String(b.changed_at).localeCompare(String(a.changed_at))
  );

  return {
    ...sale,
    payments,
    history,
  };
}

export async function findSaleByRequestId(
  clientRequestId: string
): Promise<SaleWithSummary | null> {
  if (!clientRequestId.trim()) return null;

  if (!isSupabaseConfigured()) {
    const ownerId = await getDemoOwnerId();
    return demoStore.findSaleByRequestId(clientRequestId, ownerId);
  }

  const supabase = await createSupabaseServerClient();
  const data = unwrapOrThrow(
    await supabase
      .from("sales_with_balance")
      .select("*")
      .eq("client_request_id", clientRequestId)
      .maybeSingle(),
    "Find sale by request id"
  ) as SaleWithSummary | null;

  return data ?? null;
}

export async function findPaymentByRequestId(
  saleId: string,
  clientRequestId: string
): Promise<SaleWithSummary | null> {
  if (!saleId.trim() || !clientRequestId.trim()) return null;

  if (!isSupabaseConfigured()) {
    const ownerId = await getDemoOwnerId();
    return demoStore.findPaymentByRequestId(saleId, clientRequestId, ownerId);
  }

  const supabase = await createSupabaseServerClient();
  const payment = unwrapOrThrow(
    await supabase
      .from("payments")
      .select("id")
      .eq("sale_id", saleId)
      .eq("client_request_id", clientRequestId)
      .maybeSingle(),
    "Find payment by request id"
  );

  if (!payment) return null;

  const sale = unwrapOrThrow(
    await supabase
      .from("sales_with_balance")
      .select("*")
      .eq("id", saleId)
      .maybeSingle(),
    "Load sale"
  ) as SaleWithSummary | null;

  return sale ?? null;
}

export async function getCustomerDetail(customerId: string): Promise<CustomerDetail | null> {
  if (!isSupabaseConfigured()) {
    const ownerId = await getDemoOwnerId();
    return demoStore.getCustomerDetail(customerId, ownerId);
  }

  const supabase = await createSupabaseServerClient();
  const customer = unwrapOrThrow(
    await supabase
      .from("customers_with_summary")
      .select("*")
      .eq("id", customerId)
      .maybeSingle(),
    "Load customer"
  ) as CustomerWithSummary | null;

  if (!customer) return null;

  const sales = (unwrapOrThrow(
    await supabase
      .from("sales_with_balance")
      .select("*")
      .eq("customer_id", customerId)
      .order("sale_date", { ascending: false }),
    "Load customer sales"
  ) ?? []) as SaleWithSummary[];

  const saleIds = sales.map((s) => s.id as string);
  const payments =
    saleIds.length > 0
      ? ((unwrapOrThrow(
          await supabase
            .from("payments")
            .select("*")
            .in("sale_id", saleIds)
            .order("paid_on", { ascending: false }),
          "Load customer payments"
        ) ?? []) as Payment[])
      : [];

  return {
    customer,
    sales,
    payments,
  };
}

export async function createSale(
  input: CreateSaleInput
): Promise<ActionResult<SaleWithSummary>> {
  if (!isSupabaseConfigured()) {
    const ownerId = await getDemoOwnerId();
    return demoStore.createSale(input, ownerId);
  }

  const validationError = validateCreateSaleInput(input);
  if (validationError) {
    return { ok: false, error: validationError, code: "VALIDATION_ERROR" };
  }

  const supabase = await createSupabaseServerClient();

  if (!input.confirmDuplicate) {
    let dupQuery = supabase
      .from("sales_with_balance")
      .select("id")
      .eq("total_kobo", input.totalKobo)
      .eq("sale_date", input.saleDate)
      .eq("status_flag", "active")
      .limit(1);

    if (input.customerId) {
      dupQuery = dupQuery.eq("customer_id", input.customerId);
    } else {
      const targetName = input.customerName?.trim() || "Walk-in customer";
      dupQuery = dupQuery.ilike("customer_name", targetName);
    }

    const dup = unwrapOrThrow(await dupQuery, "Check for a duplicate sale");
    if (dup && dup.length > 0) {
      return {
        ok: false,
        error: "This looks like a sale you already recorded. Save anyway?",
        code: "DUPLICATE_WARNING",
      };
    }
  }

  // T6: soft limits are checked per business before any write happens.
  const business = await ensureSupabaseBusiness();
  if (!business) {
    return { ok: false, error: "Please sign in first.", code: "NOT_FOUND" };
  }
  const limits = getPilotLimits();

  if (limits.maxSalesPerMonth !== null) {
    const { start, endExclusive } = getLagosMonthRange(input.saleDate);
    const salesCountResult = await supabase
      .from("sales")
      .select("id", { count: "exact", head: true })
      .eq("business_id", business.id)
      .gte("sale_date", start)
      .lt("sale_date", endExclusive);
    assertNoError(salesCountResult, "Count this month's sales");
    const salesCount = salesCountResult.count ?? 0;

    if (salesCount >= limits.maxSalesPerMonth) {
      return {
        ok: false,
        error: salesThisMonthMessage(limits.maxSalesPerMonth),
        code: "LIMIT_REACHED",
      };
    }
  }

  if (!input.customerId && limits.maxCustomers !== null) {
    const targetName = input.customerName?.trim() || "Walk-in customer";
    const matchingCustomers = unwrapOrThrow(
      await supabase
        .from("customers")
        .select("id")
        .eq("business_id", business.id)
        .ilike("name", targetName)
        .limit(1),
      "Look up matching customers"
    );

    if (!matchingCustomers || matchingCustomers.length === 0) {
      const customerCountResult = await supabase
        .from("customers")
        .select("id", { count: "exact", head: true })
        .eq("business_id", business.id)
        .eq("archived", false);
      assertNoError(customerCountResult, "Count customers");
      const customerCount = customerCountResult.count ?? 0;

      if (customerCount >= limits.maxCustomers) {
        return {
          ok: false,
          error: customersLimitMessage(limits.maxCustomers),
          code: "LIMIT_REACHED",
        };
      }
    }
  }

  const { data: saleId, error } = await supabase.rpc("create_sale_atomic", {
    p_customer_id: input.customerId ?? null,
    p_customer_name: input.customerName ?? null,
    p_customer_phone: input.customerPhone ?? null,
    p_description: input.description,
    p_total_kobo: input.totalKobo,
    p_sale_date: input.saleDate,
    p_due_date: input.dueDate ?? null,
    p_note: input.note ?? null,
    p_first_payment_kobo: input.firstPaymentKobo ?? 0,
    p_first_payment_method: input.firstPaymentMethod ?? "transfer",
    p_client_request_id: input.clientRequestId,
  });

  if (error || !saleId) {
    return {
      ok: false,
      error: error?.message ?? "Not saved yet. Try again.",
      code: "VALIDATION_ERROR",
    };
  }

  const sale = unwrapOrThrow(
    await supabase
      .from("sales_with_balance")
      .select("*")
      .eq("id", saleId)
      .single(),
    "Load the saved sale"
  ) as SaleWithSummary | null;

  return { ok: true, data: sale! };
}

export async function addPayment(
  input: AddPaymentInput
): Promise<ActionResult<SaleWithSummary>> {
  if (!isSupabaseConfigured()) {
    const ownerId = await getDemoOwnerId();
    return demoStore.addPayment(input, ownerId);
  }

  const detail = await getSaleDetail(input.saleId);
  if (!detail) {
    return { ok: false, error: "Sale not found.", code: "NOT_FOUND" };
  }

  const existing = detail.payments.find(
    (p) => p.client_request_id === input.clientRequestId
  );
  if (existing) {
    return { ok: true, data: detail };
  }

  const error = validateAddPaymentInput(detail, detail.payments, input);
  if (error) {
    return { ok: false, error, code: "VALIDATION_ERROR" };
  }

  const supabase = await createSupabaseServerClient();
  const { error: insertError } = await supabase.from("payments").insert({
    business_id: detail.business_id,
    sale_id: detail.id,
    amount_kobo: input.amountKobo,
    paid_on: input.paidOn,
    method: input.method,
    kind: input.kind ?? "payment",
    note: input.note ?? null,
    client_request_id: input.clientRequestId,
  });

  if (insertError) {
    return { ok: false, error: insertError.message, code: "VALIDATION_ERROR" };
  }

  const updated = await getSaleDetail(input.saleId);
  return { ok: true, data: updated! };
}

export async function correctSale(
  input: CorrectSaleInput
): Promise<ActionResult<SaleWithSummary>> {
  if (!isSupabaseConfigured()) {
    const ownerId = await getDemoOwnerId();
    return demoStore.correctSale(input, ownerId);
  }

  const detail = await getSaleDetail(input.saleId);
  if (!detail) {
    return { ok: false, error: "Sale not found.", code: "NOT_FOUND" };
  }

  const error = validateCorrectSaleInput(detail.payments, input);
  if (error) {
    return { ok: false, error, code: "VALIDATION_ERROR" };
  }

  const supabase = await createSupabaseServerClient();
  const { error: updateError } = await supabase
    .from("sales")
    .update({
      description: input.description.trim(),
      total_kobo: input.totalKobo,
      sale_date: input.saleDate,
      due_date: input.dueDate || null,
      note: input.note?.trim() || null,
    })
    .eq("id", input.saleId);

  if (updateError) {
    return { ok: false, error: updateError.message, code: "VALIDATION_ERROR" };
  }

  const updated = await getSaleDetail(input.saleId);
  return { ok: true, data: updated! };
}

export async function reversePayment(
  paymentId: string
): Promise<ActionResult<SaleWithSummary>> {
  if (!isSupabaseConfigured()) {
    const ownerId = await getDemoOwnerId();
    return demoStore.reversePayment(paymentId, ownerId);
  }

  const supabase = await createSupabaseServerClient();
  const payment = unwrapOrThrow(
    await supabase
      .from("payments")
      .select("*")
      .eq("id", paymentId)
      .maybeSingle(),
    "Load payment"
  ) as { reversed: boolean; sale_id: unknown } | null;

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

  const { error } = await supabase
    .from("payments")
    .update({ reversed: true })
    .eq("id", paymentId);

  if (error) {
    return { ok: false, error: error.message, code: "VALIDATION_ERROR" };
  }

  const updated = await getSaleDetail(payment.sale_id as string);
  return { ok: true, data: updated! };
}

export async function cancelSale(
  inputOrSaleId: string | CancelSaleInput
): Promise<ActionResult<SaleWithSummary>> {
  const input: CancelSaleInput =
    typeof inputOrSaleId === "string"
      ? { saleId: inputOrSaleId }
      : inputOrSaleId;

  if (!isSupabaseConfigured()) {
    const ownerId = await getDemoOwnerId();
    return demoStore.cancelSale(input, ownerId);
  }

  const detail = await getSaleDetail(input.saleId);
  if (!detail) {
    return { ok: false, error: "Sale not found.", code: "NOT_FOUND" };
  }

  if (input.refundAmountKobo && input.refundAmountKobo > 0) {
    const refundRes = await addPayment({
      saleId: input.saleId,
      amountKobo: input.refundAmountKobo,
      paidOn: input.refundDate ?? getLagosTodayISO(),
      method: input.refundMethod ?? "transfer",
      kind: "refund",
      note: input.refundNote?.trim() || "Refund on cancelled sale",
      clientRequestId:
        input.refundClientRequestId?.trim() || `${input.saleId}:cancel-refund`,
    });
    if (!refundRes.ok) {
      return refundRes;
    }
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("sales")
    .update({ status_flag: "cancelled" })
    .eq("id", input.saleId);

  if (error) {
    return { ok: false, error: error.message, code: "VALIDATION_ERROR" };
  }

  const updated = await getSaleDetail(input.saleId);
  return { ok: true, data: updated! };
}

export async function getActivityFeed(): Promise<ActivityItem[]> {
  if (!isSupabaseConfigured()) {
    const ownerId = await getDemoOwnerId();
    return demoStore.getActivityFeed(ownerId);
  }

  const supabase = await createSupabaseServerClient();
  const [salesRes, paymentsRes] = await Promise.all([
    supabase
      .from("sales_with_balance")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("payments")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  return buildActivityFeed({
    sales: (unwrapOrThrow(salesRes, "Load recent sales") ?? []) as SaleWithSummary[],
    payments: (unwrapOrThrow(paymentsRes, "Load payments") ?? []) as Payment[],
  });
}

export async function getBusinessSummary(
  period: SummaryPeriod = "month"
): Promise<BusinessSummary> {
  if (!isSupabaseConfigured()) {
    const ownerId = await getDemoOwnerId();
    return demoStore.getBusinessSummary(period, ownerId);
  }

  const supabase = await createSupabaseServerClient();
  const [salesRes, paymentsRes, customersRes] = await Promise.all([
    supabase.from("sales_with_balance").select("*").limit(1000),
    supabase.from("payments").select("*").limit(1000),
    supabase
      .from("customers_with_summary")
      .select("*")
      .eq("archived", false)
      .limit(500),
  ]);

  return summarizeBusiness({
    sales: (unwrapOrThrow(salesRes, "Load sales") ?? []) as SaleWithSummary[],
    payments: (unwrapOrThrow(paymentsRes, "Load payments") ?? []) as Payment[],
    customers: (unwrapOrThrow(customersRes, "Load customers") ?? []) as CustomerWithSummary[],
    period,
  });
}

/** Unlinked receipt claims older than this are purged on the business's next import. */
export const EVIDENCE_CLAIM_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** A claim taken by another request more recently than this is treated as in flight. */
const EVIDENCE_CLAIM_IN_FLIGHT_MS = 5 * 60 * 1000;

function isLinkedRow(row: Pick<PaymentEvidenceRecord, "payment_id">): boolean {
  return row.payment_id !== null;
}

function evidenceFields(input: PaymentEvidenceInput) {
  return {
    image_hash: input.imageHash,
    mime_type: input.mimeType,
    extracted: input.extracted,
    reference: input.reference,
    direction: input.direction,
    provider: input.provider,
    amount_kobo: input.amountKobo,
    paid_on: input.paidOn,
  };
}

/** Confirmed (linked) receipt evidence for the current business, newest first. */
export async function listPaymentEvidence(): Promise<PaymentEvidenceRecord[]> {
  if (!isSupabaseConfigured()) {
    const ownerId = await getDemoOwnerId();
    return demoStore.listPaymentEvidence(ownerId);
  }

  const supabase = await createSupabaseServerClient();
  const rows = unwrapOrThrow(
    await supabase
      .from("payment_evidence")
      .select("*")
      .not("payment_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(200),
    "Load payment evidence"
  );
  return (rows ?? []) as PaymentEvidenceRecord[];
}

/**
 * Server-side duplicate check against confirmed evidence: the same screenshot
 * fingerprint, or the same reference with the same amount.
 */
export async function findEvidenceDuplicate(candidate: {
  imageHash?: string | null;
  reference?: string | null;
  amountKobo?: number | null;
}): Promise<string | null> {
  const existing = (await listPaymentEvidence()).map(paymentEvidenceToExtraction);
  return detectDuplicatePaymentEvidence(
    {
      direction: "unknown",
      amountKobo: candidate.amountKobo ?? null,
      paidOn: null,
      reference: candidate.reference ?? null,
      sender: null,
      recipient: null,
      counterparty: null,
      description: null,
      provider: null,
      status: "unknown",
      confidence: 0,
      unconfirmedFields: [],
      needsVerification: true,
      source: "manual",
      imageHash: candidate.imageHash ?? null,
    },
    existing
  );
}

/**
 * Takes (or re-takes) the evidence row for a screenshot so that only one
 * request can record it. Nothing here is financial data: the row is a
 * fingerprint plus extracted fields, and it is only linked to a payment after
 * the owner's confirmed payment has been saved.
 */
export async function claimPaymentEvidence(
  input: PaymentEvidenceInput,
  claimRequestId: string
): Promise<EvidenceClaimResult> {
  if (!/^[a-f0-9]{32,128}$/i.test(input.imageHash)) {
    return { ok: false, error: "Invalid image fingerprint.", code: "VALIDATION_ERROR" };
  }

  if (!isSupabaseConfigured()) {
    const ownerId = await getDemoOwnerId();
    return demoStore.claimPaymentEvidence(input, claimRequestId, ownerId);
  }

  const business = await ensureSupabaseBusiness();
  if (!business) {
    return { ok: false, error: "Please sign in first.", code: "NOT_FOUND" };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError) throw new Error(`Auth check failed: ${authError.message}`);
  if (!user) return { ok: false, error: "Please sign in first.", code: "NOT_FOUND" };

  // Retention: forget this business's abandoned claims. RLS scopes the delete
  // to the owner's own rows.
  const cutoff = new Date(Date.now() - EVIDENCE_CLAIM_TTL_MS).toISOString();
  assertNoError(
    await supabase
      .from("payment_evidence")
      .delete()
      .eq("business_id", business.id)
      .is("payment_id", null)
      .lt("created_at", cutoff),
    "Clean up old receipt claims"
  );

  const existing = unwrapOrThrow(
    await supabase
      .from("payment_evidence")
      .select("*")
      .eq("image_hash", input.imageHash)
      .maybeSingle(),
    "Look up this receipt"
  ) as PaymentEvidenceRecord | null;

  if (existing) {
    if (isLinkedRow(existing)) {
      return { ok: false, error: EVIDENCE_ALREADY_RECORDED, code: "DUPLICATE_WARNING" };
    }
    const heldByAnotherRequest =
      Boolean(existing.claim_request_id) &&
      existing.claim_request_id !== claimRequestId &&
      Date.now() - Date.parse(existing.updated_at) < EVIDENCE_CLAIM_IN_FLIGHT_MS;
    if (heldByAnotherRequest) {
      return { ok: false, error: EVIDENCE_IN_ANOTHER_WINDOW, code: "DUPLICATE_WARNING" };
    }

    const updated = unwrapOrThrow(
      await supabase
        .from("payment_evidence")
        .update({ ...evidenceFields(input), claim_request_id: claimRequestId })
        .eq("id", existing.id)
        .select("*")
        .maybeSingle(),
      "Take over this receipt"
    ) as PaymentEvidenceRecord | null;
    if (!updated) return { ok: false, error: "Evidence not found.", code: "NOT_FOUND" };
    return { ok: true, data: updated, created: false };
  }

  const { data, error } = await supabase
    .from("payment_evidence")
    .insert({
      business_id: business.id,
      created_by: user.id,
      ...evidenceFields(input),
      claim_request_id: claimRequestId,
    })
    .select("*")
    .single();

  if (error) {
    // Another request claimed this screenshot between our lookup and insert.
    if (error.code === "23505") {
      return { ok: false, error: EVIDENCE_IN_ANOTHER_WINDOW, code: "DUPLICATE_WARNING" };
    }
    throw new Error(`Save payment evidence failed: ${error.message}`);
  }

  return { ok: true, data: data as PaymentEvidenceRecord, created: true };
}

/** Links a claimed receipt to the payment it produced. */
export async function linkPaymentEvidence(
  id: string,
  link: { paymentId: string | null }
): Promise<ActionResult<PaymentEvidenceRecord>> {
  if (!isSupabaseConfigured()) {
    const ownerId = await getDemoOwnerId();
    return demoStore.linkPaymentEvidence(id, link, ownerId);
  }

  const supabase = await createSupabaseServerClient();
  const data = unwrapOrThrow(
    await supabase
      .from("payment_evidence")
      .update({ payment_id: link.paymentId, claim_request_id: null })
      .eq("id", id)
      .select("*")
      .maybeSingle(),
    "Link receipt to payment"
  ) as PaymentEvidenceRecord | null;
  if (!data) return { ok: false, error: "Evidence not found.", code: "NOT_FOUND" };
  return { ok: true, data };
}

export async function deletePaymentEvidence(id: string): Promise<boolean> {
  if (!isSupabaseConfigured()) {
    const ownerId = await getDemoOwnerId();
    return demoStore.deletePaymentEvidence(id, ownerId);
  }

  const supabase = await createSupabaseServerClient();
  const data = unwrapOrThrow(
    await supabase
      .from("payment_evidence")
      .delete()
      .eq("id", id)
      .select("id")
      .maybeSingle(),
    "Delete payment evidence"
  );
  return Boolean(data);
}

/**
 * Saves a confirmed payment (or refund) and, when a receipt is attached,
 * claims and links its evidence. Order matters:
 *   1. claim the screenshot  -> a second tab recording the same receipt stops here
 *   2. save the payment     -> the existing validated, idempotent addPayment path
 *   3. link the evidence    -> a failure here is reported but never claims the
 *                              payment failed
 * If step 2 fails, a claim created in this call is removed again.
 */
export async function recordPaymentWithEvidence(
  input: AddPaymentInput & { evidence?: PaymentEvidenceInput | null }
): Promise<CapturedPaymentResult> {
  let claim: PaymentEvidenceRecord | null = null;
  let createdClaim = false;

  // Only the confirmed receipt fields are stored, whatever else the client
  // sends along with them.
  const evidence = input.evidence
    ? { ...input.evidence, extracted: pickEvidenceFields(input.evidence.extracted) }
    : null;

  if (evidence) {
    const duplicate = await findEvidenceDuplicate({
      imageHash: evidence.imageHash,
      reference: evidence.reference,
      amountKobo: evidence.amountKobo,
    });
    if (duplicate) return { ok: false, error: duplicate, code: "DUPLICATE_WARNING" };

    const claimResult = await claimPaymentEvidence(
      evidence,
      input.clientRequestId
    );
    if (!claimResult.ok) return claimResult;
    claim = claimResult.data;
    createdClaim = claimResult.created;
  }

  const saved = await addPayment(input);
  if (!saved.ok) {
    if (createdClaim && claim) {
      try {
        await deletePaymentEvidence(claim.id);
      } catch (error) {
        reportError(error, { source: "evidence-release" });
      }
    }
    return saved;
  }

  if (!claim) return { ok: true, data: saved.data, evidenceLinked: false };

  const paymentId = await getPaymentIdByRequestId(input.clientRequestId);
  const linked = await linkPaymentEvidence(claim.id, { paymentId });
  if (!linked.ok) {
    reportError(new Error(linked.error), { source: "evidence-link" });
  }
  return { ok: true, data: saved.data, evidenceLinked: linked.ok };
}

/**
 * Active sales that already have money paid, for refund (money out) capture.
 * Ordered newest first; optional customer-name filter.
 */
export async function listRefundableSales(
  query: string = "",
  limit = 20
): Promise<SaleWithSummary[]> {
  if (!isSupabaseConfigured()) {
    const ownerId = await getDemoOwnerId();
    return demoStore.listRefundableSales(query, limit, ownerId);
  }

  const supabase = await createSupabaseServerClient();
  let req = supabase
    .from("sales_with_balance")
    .select("*")
    .eq("status_flag", "active")
    .gt("paid_kobo", 0)
    .order("created_at", { ascending: false })
    .limit(limit);

  const trimmed = query.trim();
  if (trimmed) {
    req = req.ilike("customer_name", `%${trimmed}%`);
  }

  return (unwrapOrThrow(await req, "Load refundable sales") ?? []) as SaleWithSummary[];
}

/** Resolves the payment created for a client request id (used to link evidence). */
export async function getPaymentIdByRequestId(
  clientRequestId: string
): Promise<string | null> {
  if (!clientRequestId.trim()) return null;

  if (!isSupabaseConfigured()) {
    const ownerId = await getDemoOwnerId();
    return demoStore.getPaymentIdByRequestId(clientRequestId, ownerId);
  }

  const supabase = await createSupabaseServerClient();
  const row = unwrapOrThrow(
    await supabase
      .from("payments")
      .select("id")
      .eq("client_request_id", clientRequestId)
      .maybeSingle(),
    "Find payment id by request id"
  ) as { id: string } | null;
  return row?.id ?? null;
}
