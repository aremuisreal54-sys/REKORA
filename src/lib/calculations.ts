import { getLagosTodayISO, isDueDateOverdue, isValidISODate } from "./dates";
import type {
  AddPaymentInput,
  CorrectSaleInput,
  CreateSaleInput,
  Payment,
  Sale,
  SaleDerivedStatus,
} from "./types";

export const OVERPAYMENT_ERROR =
  "That's more than the customer owes. Please check the amount.";

/**
 * Paid so far = sum of non-reversed payment amounts minus sum of non-reversed refund amounts.
 */
export function calculatePaidSoFarKobo(payments: readonly Payment[]): number {
  let total = 0;
  for (const payment of payments) {
    if (payment.reversed) {
      continue;
    }
    if (payment.kind === "payment") {
      total += payment.amount_kobo;
    } else if (payment.kind === "refund") {
      total -= payment.amount_kobo;
    }
  }
  return total;
}

/**
 * Balance = total - paid so far.
 */
export function calculateSaleBalanceKobo(
  totalKobo: number,
  payments: readonly Payment[]
): number {
  return totalKobo - calculatePaidSoFarKobo(payments);
}

/**
 * Derives sale status from status_flag, balance, and optional due_date in Africa/Lagos.
 */
export function deriveSaleStatus(
  sale: Pick<Sale, "status_flag" | "due_date">,
  balanceKobo: number,
  todayLagos: string = getLagosTodayISO()
): SaleDerivedStatus {
  if (sale.status_flag === "cancelled") {
    return "cancelled";
  }
  if (balanceKobo <= 0) {
    return "paid";
  }
  if (isDueDateOverdue(sale.due_date, todayLagos)) {
    return "overdue";
  }
  return "owing";
}

export function validateCreateSaleInput(input: CreateSaleInput): string | null {
  if (!input.description.trim()) {
    return "Please enter what was sold.";
  }
  if (!Number.isInteger(input.totalKobo) || input.totalKobo <= 0) {
    return "Sale total must be more than ₦0.";
  }
  if (!isValidISODate(input.saleDate)) {
    return "Please enter a valid sale date.";
  }
  if (input.dueDate) {
    if (!isValidISODate(input.dueDate)) {
      return "Please enter a valid due date.";
    }
    if (input.dueDate < input.saleDate) {
      return "Due date cannot be before the sale date.";
    }
  }
  const firstPayment = input.firstPaymentKobo ?? 0;
  if (firstPayment < 0 || !Number.isInteger(firstPayment)) {
    return "Amount paid must be a valid whole amount.";
  }
  if (firstPayment > input.totalKobo) {
    return OVERPAYMENT_ERROR;
  }
  if (!input.clientRequestId.trim()) {
    return "Missing request ID. Please try again.";
  }
  return null;
}

export function validateAddPaymentInput(
  sale: Pick<Sale, "total_kobo" | "status_flag">,
  existingPayments: readonly Payment[],
  input: AddPaymentInput
): string | null {
  const kind = input.kind ?? "payment";

  if (sale.status_flag === "cancelled" && kind === "payment") {
    return "You cannot add a payment to a cancelled sale.";
  }
  if (!Number.isInteger(input.amountKobo) || input.amountKobo <= 0) {
    return "Amount must be more than ₦0.";
  }
  if (!isValidISODate(input.paidOn)) {
    return "Please enter a valid payment date.";
  }
  if (!input.clientRequestId.trim()) {
    return "Missing request ID. Please try again.";
  }

  const paidSoFar = calculatePaidSoFarKobo(existingPayments);

  if (kind === "payment") {
    const balance = sale.total_kobo - paidSoFar;
    if (input.amountKobo > balance) {
      return OVERPAYMENT_ERROR;
    }
  } else {
    if (input.amountKobo > paidSoFar) {
      return "Refund cannot be more than what the customer has paid.";
    }
  }

  return null;
}

export function validateCorrectSaleInput(
  existingPayments: readonly Payment[],
  input: CorrectSaleInput
): string | null {
  if (!input.description.trim()) {
    return "Please enter what was sold.";
  }
  if (!Number.isInteger(input.totalKobo) || input.totalKobo <= 0) {
    return "Sale total must be more than ₦0.";
  }
  if (!isValidISODate(input.saleDate)) {
    return "Please enter a valid sale date.";
  }
  if (input.dueDate) {
    if (!isValidISODate(input.dueDate)) {
      return "Please enter a valid due date.";
    }
    if (input.dueDate < input.saleDate) {
      return "Due date cannot be before the sale date.";
    }
  }

  const paidSoFar = calculatePaidSoFarKobo(existingPayments);
  if (input.totalKobo < paidSoFar) {
    return "Sale total cannot be less than what has already been paid. Reverse a payment first.";
  }

  return null;
}
