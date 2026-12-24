export type PaymentEvidenceStatus =
  | "draft"
  | "confirmed"
  | "discarded"
  | "deleted";

export interface PaymentEvidenceRecord {
  id: string;
  business_id: string;
  created_by: string | null;
  image_hash: string;
  mime_type: "image/jpeg" | "image/png" | "image/webp";
  extracted: Record<string, unknown>;
  reference: string | null;
  amount_kobo: number | null;
  status: PaymentEvidenceStatus;
  payment_id: string | null;
  created_at: string;
  updated_at: string;
}

export type PaymentMethod = "transfer" | "cash" | "other";
export type PaymentKind = "payment" | "refund";
export type SaleStatusFlag = "active" | "cancelled";
export type SaleDerivedStatus = "paid" | "owing" | "overdue" | "cancelled";

export interface Business {
  id: string;
  owner_id: string;
  name: string | null;
  created_at: string;
  updated_at: string;
}

export interface Customer {
  id: string;
  business_id: string;
  name: string;
  phone: string | null;
  notes: string | null;
  archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface Sale {
  id: string;
  business_id: string;
  customer_id: string;
  description: string;
  total_kobo: number;
  sale_date: string; // YYYY-MM-DD (Africa/Lagos calendar date)
  due_date: string | null; // YYYY-MM-DD (optional)
  status_flag: SaleStatusFlag;
  note: string | null;
  client_request_id: string;
  created_at: string;
  updated_at: string;
}

export interface Payment {
  id: string;
  business_id: string;
  sale_id: string;
  amount_kobo: number;
  paid_on: string; // YYYY-MM-DD
  method: PaymentMethod;
  note: string | null;
  kind: PaymentKind;
  reversed: boolean;
  client_request_id: string;
  created_at: string;
  updated_at: string;
}

export interface ChangeHistoryEntry {
  id: string;
  business_id: string;
  table_name: "sales" | "payments";
  record_id: string;
  summary: string;
  before_text: string | null;
  after_text: string | null;
  changed_by: string;
  changed_at: string;
}

export interface SaleWithSummary extends Sale {
  customer_name: string;
  customer_phone: string | null;
  paid_kobo: number;
  balance_kobo: number;
  status: SaleDerivedStatus;
}

export interface SaleDetail extends SaleWithSummary {
  payments: Payment[];
  history: ChangeHistoryEntry[];
}

export interface CustomerWithSummary extends Customer {
  total_owed_kobo: number;
  sales_count: number;
  open_sales_count: number;
  last_activity_at: string;
}

export interface CustomerDetail {
  customer: CustomerWithSummary;
  sales: SaleWithSummary[];
  payments: Payment[];
}

export interface CreateSaleInput {
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  description: string;
  totalKobo: number;
  saleDate: string;
  dueDate?: string | null;
  note?: string | null;
  firstPaymentKobo?: number;
  firstPaymentMethod?: PaymentMethod;
  clientRequestId: string;
  confirmDuplicate?: boolean;
}

export interface AddPaymentInput {
  saleId: string;
  amountKobo: number;
  paidOn: string;
  method: PaymentMethod;
  kind?: PaymentKind;
  note?: string | null;
  clientRequestId: string;
}

export interface CorrectSaleInput {
  saleId: string;
  description: string;
  totalKobo: number;
  saleDate: string;
  dueDate?: string | null;
  note?: string | null;
}

export interface CancelSaleInput {
  saleId: string;
  refundAmountKobo?: number;
  refundMethod?: PaymentMethod;
  refundDate?: string;
  refundNote?: string | null;
  refundClientRequestId?: string;
}

export type ActionResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      error: string;
      code?:
        | "DUPLICATE_WARNING"
        | "VALIDATION_ERROR"
        | "NOT_FOUND"
        | "CONFLICT"
        | "LIMIT_REACHED";
    };
