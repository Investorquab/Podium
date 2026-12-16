export interface QrInfo {
  isValid: boolean;
  encodedString: string;
  country: string;
  qrProvider: string;
  bankBin: string;
  accountNumber: string;
  amount?: number;
  currency?: string;
  purpose?: string;
  beneficiaryName: string;
  bankName?: string;
}

export interface Quote {
  quoteId: string;
  fiatAmount: number;
  fiatCurrency: string;
  settlementAmount: string;
  settlementCurrency: string;
  chainId: number;
  exchangeRate: string;
  protocolFeeUsd: string;
  minimumFeeUsd: string;
  qrInfo: QrInfo;
  expiresAt: string;
}

export interface PlacedOrder {
  orderId: string;
  status: number;
  statusLabel: string;
  chainId: number;
  depositAddress: string;
  encodedTransaction: string;
  expiresAt: string;
  memo?: string;
  sourceAsset?: "XLM";
  sendMax?: string;
  settlementAmount: string;
  settlementCurrency: string;
  tokenAddress: string;
}

export interface VerifiedOrder {
  orderId: string;
  status: number;
  statusLabel: string;
  transactionHash: string;
  message: string;
  reasonCode?: string;
}

export interface OrderStatus {
  orderId: string;
  status: number;
  statusLabel: string;
  chainId: number;
  depositAddress?: string;
  transactionHash?: string;
  fiatAmount: number;
  fiatCurrency: string;
  settlementAmount: string;
  settlementCurrency: string;
  exchangeRate: string;
  createdAt: string;
  updatedAt: string;
}

export type MarketStatus = "APPROVED" | "PENDING" | "NOT_STARTED" | "REJECTED" | string;
export type Markets = Record<
  string,
  { status: MarketStatus; rejectReason?: string; action?: string }
>;

export interface KycSubmission {
  email: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  nationality: string;
  type: "ID_CARD" | "PASSPORT" | "DRIVERS_LICENSE" | "RESIDENCE_PERMIT";
  nationalId: string;
  expiryDate: string;
  addressLine1: string;
  city: string;
  countryOfResidence: string;
  occupation: string;
  [extra: string]: unknown;
}

/** Order status codes from Gaian's Order Status reference. */
export const ORDER_STATUS = {
  pending: 0,
  awaiting_deposit: 1,
  payment_received: 2,
  queued: 3,
  processing: 4,
  completed: 10,
  failed: 20,
  cancelled: 21,
  expired: 22,
  unknown: 99,
} as const;

export const TERMINAL_STATUSES: readonly number[] = [10, 20, 21, 22];
export const isTerminal = (status: number) => TERMINAL_STATUSES.includes(status);

/** Stellar chain id in Gaian's API. */
export const STELLAR_CHAIN_ID = 148;

/** Markets where Gaian can pay out by QR (from its Supported Countries page). */
export const GAIAN_QR_COUNTRIES = ["VN", "PH", "BR", "AR", "PE", "TH", "ID", "CO"] as const;

export type SandboxOutcome = "fail" | "pending" | "stuck" | "timeout" | "paidbutfailed";
