export type PhoneVerificationRequest = {
  phoneNumber: string;
  code: string;
};

export interface SellMobileSmsProvider {
  readonly name: string;
  sendVerification(input: PhoneVerificationRequest & { signal?: AbortSignal }): Promise<void>;
}

export interface SellMobilePaymentProvider {
  readonly name: string;
  verifyPayment(input: { reference: string; amountInPaise: number }): Promise<boolean>;
}

export interface SellMobileMarketDataProvider {
  readonly name: string;
  fetchObservations(input: { variantId: string; cityId: string }): Promise<Array<{
    kind: "LISTING" | "COMPLETED_SALE" | "MOBIEDOOR_PURCHASE" | "MOBIEDOOR_SALE";
    sourceName: string;
    sourceUrl?: string;
    observedAt: Date;
    priceInPaise: number;
    confidence: number;
    transactionReference?: string;
  }>>;
}

export interface SellMobileEvidenceStorageProvider {
  readonly name: string;
  upload(input: {
    requestId: string;
    kind: string;
    fileName: string;
    contentType: string;
    bytes: Buffer;
  }): Promise<{ storageKey: string }>;
  getTemporaryAccessUrl(storageKey: string): Promise<{ url: string; expiresAt: Date }>;
}

let smsProvider: SellMobileSmsProvider | undefined;
let paymentProvider: SellMobilePaymentProvider | undefined;
let marketDataProvider: SellMobileMarketDataProvider | undefined;
let evidenceStorageProvider: SellMobileEvidenceStorageProvider | undefined;

/**
 * Application bootstrap may install an actual provider. The default is deliberately
 * unavailable: the API never treats a locally generated code as a delivered OTP.
 */
export function configureSellMobileSmsProvider(provider: SellMobileSmsProvider | undefined) {
  smsProvider = provider;
}

export function getSellMobileSmsProvider() {
  return smsProvider;
}

/** Payment confirmation is separate from the admin-recorded payment route. */
export function configureSellMobilePaymentProvider(provider: SellMobilePaymentProvider | undefined) {
  paymentProvider = provider;
}

export function getSellMobilePaymentProvider() {
  return paymentProvider;
}

export function configureSellMobileMarketDataProvider(provider: SellMobileMarketDataProvider | undefined) {
  marketDataProvider = provider;
}

export function getSellMobileMarketDataProvider() {
  return marketDataProvider;
}

export function configureSellMobileEvidenceStorageProvider(provider: SellMobileEvidenceStorageProvider | undefined) {
  evidenceStorageProvider = provider;
}

export function getSellMobileEvidenceStorageProvider() {
  return evidenceStorageProvider;
}
