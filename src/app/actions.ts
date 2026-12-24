"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  DEMO_OWNER_COOKIE,
  addPayment,
  cancelSale,
  correctSale,
  createSale,
  deletePaymentEvidence,
  findPaymentByRequestId,
  findSaleByRequestId,
  getCustomerDetail,
  getRecentItemSuggestions,
  listOwing,
  listPaymentEvidence,
  reversePayment,
  savePaymentEvidence,
  searchCustomers,
  updateBusinessName,
  updatePaymentEvidence,
} from "@/lib/data/repository";
import { DEFAULT_DEMO_OWNER_ID } from "@/lib/data/demo-store";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  ActionResult,
  AddPaymentInput,
  Business,
  CancelSaleInput,
  CorrectSaleInput,
  CreateSaleInput,
  CustomerWithSummary,
  PaymentEvidenceRecord,
  SaleWithSummary,
} from "@/lib/types";

export async function searchCustomersAction(
  query: string
): Promise<CustomerWithSummary[]> {
  return searchCustomers(query, 8);
}

/** Bootstrap data for the in-app Record-a-sale sheet. */
export async function getSaleFormBootstrapAction(customerId?: string): Promise<{
  customers: CustomerWithSummary[];
  itemSuggestions: Array<{ description: string; total_kobo: number }>;
  preselectedCustomer: CustomerWithSummary | null;
}> {
  const [customers, itemSuggestions, detail] = await Promise.all([
    searchCustomers("", 8),
    getRecentItemSuggestions(6),
    customerId ? getCustomerDetail(customerId) : Promise.resolve(null),
  ]);

  return {
    customers,
    itemSuggestions,
    preselectedCustomer: detail?.customer ?? null,
  };
}

export async function createSaleAction(
  input: CreateSaleInput
): Promise<ActionResult<SaleWithSummary>> {
  const result = await createSale(input);
  if (result.ok) {
    revalidatePath("/");
    revalidatePath("/owing");
    revalidatePath("/customers");
    revalidatePath(`/customers/${result.data.customer_id}`);
  }
  return result;
}

export async function addPaymentAction(
  input: AddPaymentInput
): Promise<ActionResult<SaleWithSummary>> {
  const result = await addPayment(input);
  if (result.ok) {
    revalidatePath("/");
    revalidatePath("/owing");
    revalidatePath("/customers");
    revalidatePath(`/sales/${input.saleId}`);
    revalidatePath(`/customers/${result.data.customer_id}`);
  }
  return result;
}

export async function correctSaleAction(
  input: CorrectSaleInput
): Promise<ActionResult<SaleWithSummary>> {
  const result = await correctSale(input);
  if (result.ok) {
    revalidatePath("/");
    revalidatePath("/owing");
    revalidatePath("/customers");
    revalidatePath(`/sales/${input.saleId}`);
    revalidatePath(`/customers/${result.data.customer_id}`);
  }
  return result;
}

export async function reversePaymentAction(
  paymentId: string,
  saleId: string
): Promise<ActionResult<SaleWithSummary>> {
  const result = await reversePayment(paymentId);
  if (result.ok) {
    revalidatePath("/");
    revalidatePath("/owing");
    revalidatePath("/customers");
    revalidatePath(`/sales/${saleId}`);
    revalidatePath(`/customers/${result.data.customer_id}`);
  }
  return result;
}

export async function cancelSaleAction(
  inputOrSaleId: string | CancelSaleInput
): Promise<ActionResult<SaleWithSummary>> {
  const saleId =
    typeof inputOrSaleId === "string" ? inputOrSaleId : inputOrSaleId.saleId;
  const result = await cancelSale(inputOrSaleId);
  if (result.ok) {
    revalidatePath("/");
    revalidatePath("/owing");
    revalidatePath("/customers");
    revalidatePath(`/sales/${saleId}`);
    revalidatePath(`/customers/${result.data.customer_id}`);
  }
  return result;
}

export async function updateBusinessNameAction(
  name: string
): Promise<ActionResult<Business>> {
  const result = await updateBusinessName(name);
  if (result.ok) {
    revalidatePath("/");
    revalidatePath("/help");
  }
  return result;
}

export async function switchDemoOwnerAction(ownerKey: string): Promise<void> {
  if (isSupabaseConfigured()) {
    return;
  }

  const cookieStore = await cookies();
  const normalized =
    ownerKey.trim() === "" || ownerKey.trim() === DEFAULT_DEMO_OWNER_ID
      ? DEFAULT_DEMO_OWNER_ID
      : `demo-${ownerKey.trim().toLowerCase().replace(/[^a-z0-9+]/g, "_")}`;

  cookieStore.set(DEMO_OWNER_COOKIE, normalized, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
  });

  revalidatePath("/");
  revalidatePath("/owing");
  revalidatePath("/customers");
  redirect("/");
}

export async function findSaleByRequestIdAction(
  clientRequestId: string
): Promise<SaleWithSummary | null> {
  return findSaleByRequestId(clientRequestId);
}

export async function findPaymentByRequestIdAction(
  saleId: string,
  clientRequestId: string
): Promise<SaleWithSummary | null> {
  return findPaymentByRequestId(saleId, clientRequestId);
}

/** Context for AI voice interpretation and payment-to-order matching. */
export async function getAssistantContextAction(): Promise<{
  customers: string[];
  openSales: Array<{
    id: string;
    customerName: string;
    description: string;
    balanceKobo: number;
    saleDate: string;
  }>;
  evidence: PaymentEvidenceRecord[];
}> {
  const [customers, owing, evidence] = await Promise.all([
    searchCustomers("", 30),
    listOwing("biggest"),
    listPaymentEvidence(),
  ]);

  return {
    customers: customers.map((c) => c.name),
    openSales: owing.slice(0, 25).map((sale) => ({
      id: sale.id,
      customerName: sale.customer_name,
      description: sale.description,
      balanceKobo: Number(sale.balance_kobo),
      saleDate: sale.sale_date,
    })),
    evidence,
  };
}

export async function savePaymentEvidenceAction(input: {
  imageHash: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  extracted: Record<string, unknown>;
  reference: string | null;
  amountKobo: number | null;
  status?: "draft" | "confirmed" | "discarded" | "deleted";
}): Promise<ActionResult<PaymentEvidenceRecord>> {
  const result = await savePaymentEvidence({
    ...input,
    status: input.status ?? "draft",
  });
  if (result.ok) revalidatePath("/");
  return result;
}

export async function updatePaymentEvidenceAction(input: {
  id: string;
  status: "draft" | "confirmed" | "discarded" | "deleted";
  paymentId?: string | null;
}): Promise<ActionResult<PaymentEvidenceRecord>> {
  const result = await updatePaymentEvidence(input);
  if (result.ok) {
    revalidatePath("/");
    revalidatePath("/help");
  }
  return result;
}

export async function deletePaymentEvidenceAction(
  id: string
): Promise<boolean> {
  const removed = await deletePaymentEvidence(id);
  if (removed) {
    revalidatePath("/");
    revalidatePath("/help");
  }
  return removed;
}

export async function signOutAction(): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  } else {
    const cookieStore = await cookies();
    cookieStore.delete(DEMO_OWNER_COOKIE);
  }
  redirect("/sign-in");
}
