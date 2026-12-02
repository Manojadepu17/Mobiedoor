import { ApiError, apiRequest, getApiRequestUrl } from "../../api-client";
import type {
  QuoteInput,
  SellMobileBrand,
  SellMobileCity,
  SellMobileFeatureState,
  SellMobileAdminRequest,
  SellMobileInspectionEvidence,
  SellMobileInspectionResult,
  SellMobileAssignmentResult,
  SellMobileHandoverResult,
  SellMobilePaymentResult,
  SellMobileEvidenceUploadCapability,
  SellMobileMarketObservation,
  SellMobileModel,
  SellMobileOffer,
  SellMobilePhoneVerification,
  SellMobilePhoneVerificationResult,
  SellMobileQuestionnaire,
  SellMobileQuote,
  SellMobileRequestDetail,
  SellMobileRequestResult,
  SellMobilePricingPolicy,
  SellMobileServiceability,
  SellMobileServicePin,
  SellMobileVariant,
  SellingRequestInput,
} from "./types";

function withSearch(path: string, search: string) {
  const query = new URLSearchParams();
  if (search.trim()) query.set("search", search.trim());
  const serialized = query.toString();
  return serialized ? `${path}?${serialized}` : path;
}

const sellMobileReadTimeoutMs = 15_000;

async function sellMobileRead<T>(path: string, signal?: AbortSignal) {
  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, sellMobileReadTimeoutMs);
  const abortForCaller = () => controller.abort(signal?.reason);
  if (signal?.aborted) abortForCaller();
  else signal?.addEventListener("abort", abortForCaller, { once: true });

  try {
    return (await apiRequest<T>(path, { signal: controller.signal })).data;
  } catch (error) {
    if (timedOut) {
      throw new ApiError("The Sell Mobile service took too long to respond. Please retry.", 408);
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener("abort", abortForCaller);
  }
}

export const sellMobileApi = {
  getFeatureState(signal?: AbortSignal) {
    return sellMobileRead<SellMobileFeatureState>("/sell-mobile/state", signal);
  },
  getBrands(search = "", signal?: AbortSignal) {
    return sellMobileRead<SellMobileBrand[]>(withSearch("/sell-mobile/brands", search), signal);
  },
  getModels(brandId: string, search = "", offset = 0, limit = 50, signal?: AbortSignal) {
    const path = `/sell-mobile/brands/${encodeURIComponent(brandId)}/models`;
    const query = new URLSearchParams();
    if (search.trim()) query.set("search", search.trim());
    query.set("offset", String(offset));
    query.set("limit", String(limit));
    return sellMobileRead<SellMobileModel[]>(`${path}?${query}`, signal);
  },
  getVariants(modelId: string, signal?: AbortSignal) {
    const path = `/sell-mobile/models/${encodeURIComponent(modelId)}/variants`;
    return sellMobileRead<SellMobileVariant[]>(path, signal);
  },
  getCities(search = "", signal?: AbortSignal) {
    return sellMobileRead<SellMobileCity[]>(withSearch("/sell-mobile/cities", search), signal);
  },
  getQuestionnaire(variantId: string, signal?: AbortSignal) {
    const query = new URLSearchParams({ variantId });
    return sellMobileRead<SellMobileQuestionnaire>(`/sell-mobile/questionnaires?${query}`, signal);
  },
  async createQuote(input: QuoteInput) {
    return (await apiRequest<SellMobileQuote>("/sell-mobile/quotes", {
      method: "POST",
      body: JSON.stringify(input),
    })).data;
  },
  async createRequest(input: SellingRequestInput, idempotencyKey: string) {
    return (await apiRequest<SellMobileRequestResult>("/sell-mobile/requests", {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify(input),
    })).data;
  },
  async checkServiceability(input: { cityId: string; pinCode: string }) {
    return (await apiRequest<SellMobileServiceability>("/sell-mobile/serviceability", {
      method: "POST",
      body: JSON.stringify(input),
    })).data;
  },
  async startPhoneVerification(input: { phoneNumber: string }) {
    return (await apiRequest<SellMobilePhoneVerification>("/sell-mobile/phone-verifications", {
      method: "POST",
      body: JSON.stringify(input),
    })).data;
  },
  async confirmPhoneVerification(verificationId: string, code: string) {
    return (await apiRequest<SellMobilePhoneVerificationResult>(
      `/sell-mobile/phone-verifications/${encodeURIComponent(verificationId)}/confirm`,
      { method: "POST", body: JSON.stringify({ code }) },
    )).data;
  },
  async getMyRequests() {
    return (await apiRequest<SellMobileRequestDetail[]>("/sell-mobile/requests/mine")).data;
  },
  async getMyRequest(id: string) {
    return (await apiRequest<SellMobileRequestDetail>(`/sell-mobile/requests/${encodeURIComponent(id)}`)).data;
  },
  async respondToOffer(requestId: string, offerId: string, decision: "ACCEPTED" | "REJECTED") {
    return (await apiRequest<{ id: string; status: string; respondedAt: string; requestStatus: string }>(
      `/sell-mobile/requests/${encodeURIComponent(requestId)}/offers/${encodeURIComponent(offerId)}/respond`,
      { method: "POST", body: JSON.stringify({ decision }) },
    )).data;
  },
  async getAdminFeatureState() {
    return (await apiRequest<SellMobileFeatureState>("/sell-mobile/admin/feature-state")).data;
  },
  async updateAdminFeatureState(customerJourneyEnabled: boolean) {
    return (await apiRequest<SellMobileFeatureState>("/sell-mobile/admin/feature-state", {
      method: "PATCH",
      body: JSON.stringify({ customerJourneyEnabled }),
    })).data;
  },
  async getAdminRequests(status?: string) {
    const query = status ? `?${new URLSearchParams({ status })}` : "";
    return (await apiRequest<SellMobileAdminRequest[]>(`/sell-mobile/admin/requests${query}`)).data;
  },
  async getAdminRequest(id: string) {
    return (await apiRequest<SellMobileRequestDetail>(`/sell-mobile/admin/requests/${encodeURIComponent(id)}`)).data;
  },
  async assignRequest(id: string, assigneeId: string) {
    return (await apiRequest<SellMobileAssignmentResult>(`/sell-mobile/admin/requests/${encodeURIComponent(id)}/assignment`, {
      method: "PATCH",
      body: JSON.stringify({ assigneeId }),
    })).data;
  },
  async recordInspection(id: string, input: {
    actualAnswers: Record<string, string | boolean>;
    notes: string;
    repairCostInPaise: number;
    logisticsCostInPaise: number;
    evidence: Array<{ id: string; kind: string }>;
  }) {
    return (await apiRequest<SellMobileInspectionResult>(`/sell-mobile/admin/requests/${encodeURIComponent(id)}/inspection`, {
      method: "POST",
      body: JSON.stringify(input),
    })).data;
  },
  async uploadInspectionEvidence(requestId: string, file: File) {
    const form = new FormData();
    form.append("image", file, file.name);
    return (await apiRequest<SellMobileInspectionEvidence>(`/sell-mobile/admin/requests/${encodeURIComponent(requestId)}/evidence`, {
      method: "POST",
      body: form,
    })).data;
  },
  async getEvidenceUploadCapability() {
    return (await apiRequest<SellMobileEvidenceUploadCapability>("/sell-mobile/admin/evidence-upload-capability")).data;
  },
  getInspectionEvidenceHref(requestId: string, evidenceId: string) {
    return getApiRequestUrl(`/sell-mobile/admin/requests/${encodeURIComponent(requestId)}/evidence/${encodeURIComponent(evidenceId)}/access`);
  },
  async createFinalOffer(id: string, expiresAt: string) {
    return (await apiRequest<SellMobileOffer>(`/sell-mobile/admin/requests/${encodeURIComponent(id)}/offers`, {
      method: "POST",
      body: JSON.stringify({ expiresAt }),
    })).data;
  },
  async recordHandover(id: string, imei: string) {
    return (await apiRequest<SellMobileHandoverResult>(`/sell-mobile/admin/requests/${encodeURIComponent(id)}/handover`, {
      method: "POST",
      body: JSON.stringify({ imei, deviceReceived: true }),
    })).data;
  },
  async recordPayment(id: string, input: { amountInPaise: number; method: string; reference: string }) {
    return (await apiRequest<SellMobilePaymentResult>(`/sell-mobile/admin/requests/${encodeURIComponent(id)}/payments`, {
      method: "POST",
      body: JSON.stringify(input),
    })).data;
  },
  async getMarketObservations() {
    return (await apiRequest<SellMobileMarketObservation[]>("/sell-mobile/admin/market-observations")).data;
  },
  async createMarketObservation(input: Omit<SellMobileMarketObservation, "id" | "approvalStatus">) {
    return (await apiRequest<SellMobileMarketObservation>("/sell-mobile/admin/market-observations", {
      method: "POST",
      body: JSON.stringify(input),
    })).data;
  },
  async reviewMarketObservation(id: string, input: { decision: "APPROVED" | "REJECTED"; reason: string }) {
    return (await apiRequest<SellMobileMarketObservation>(
      `/sell-mobile/admin/market-observations/${encodeURIComponent(id)}/approval`,
      { method: "PATCH", body: JSON.stringify(input) },
    )).data;
  },
  async getPricingPolicy() {
    return (await apiRequest<SellMobilePricingPolicy | null>("/sell-mobile/admin/pricing-policy")).data;
  },
  async savePricingPolicy(input: SellMobilePricingPolicy) {
    return (await apiRequest<SellMobilePricingPolicy>("/sell-mobile/admin/pricing-policy", {
      method: "PUT",
      body: JSON.stringify(input),
    })).data;
  },
  async approvePricingPolicy(input: { decision: "APPROVED" | "REJECTED"; reason: string }) {
    return (await apiRequest<SellMobilePricingPolicy>("/sell-mobile/admin/pricing-policy/approval", {
      method: "PATCH",
      body: JSON.stringify(input),
    })).data;
  },
  async getAdminBrands() {
    return (await apiRequest<SellMobileBrand[]>("/sell-mobile/admin/brands")).data;
  },
  async updateBrand(id: string, input: { isActive: boolean }) {
    return (await apiRequest<SellMobileBrand>(`/sell-mobile/admin/brands/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    })).data;
  },
  async createBrand(name: string) {
    return (await apiRequest<SellMobileBrand>("/sell-mobile/admin/brands", {
      method: "POST",
      body: JSON.stringify({ name }),
    })).data;
  },
  async createModel(brandId: string, name: string) {
    return (await apiRequest<SellMobileModel>(`/sell-mobile/admin/brands/${encodeURIComponent(brandId)}/models`, {
      method: "POST",
      body: JSON.stringify({ name }),
    })).data;
  },
  async getAdminModels(brandId: string) {
    return (await apiRequest<SellMobileModel[]>(`/sell-mobile/admin/brands/${encodeURIComponent(brandId)}/models`)).data;
  },
  async updateModel(id: string, input: { isActive: boolean }) {
    return (await apiRequest<SellMobileModel>(`/sell-mobile/admin/models/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    })).data;
  },
  async getAdminVariants(modelId: string) {
    return (await apiRequest<SellMobileVariant[]>(`/sell-mobile/admin/models/${encodeURIComponent(modelId)}/variants`)).data;
  },
  async createVariant(modelId: string, input: { ramGb: number; storageGb: number; regionCode: string }) {
    return (await apiRequest<SellMobileVariant>(`/sell-mobile/admin/models/${encodeURIComponent(modelId)}/variants`, {
      method: "POST",
      body: JSON.stringify(input),
    })).data;
  },
  async updateVariant(id: string, input: { isActive: boolean }) {
    return (await apiRequest<SellMobileVariant>(`/sell-mobile/admin/variants/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    })).data;
  },
  async getAdminCities() {
    return (await apiRequest<SellMobileCity[]>("/sell-mobile/admin/cities")).data;
  },
  async updateCity(id: string, input: { isActive: boolean }) {
    return (await apiRequest<SellMobileCity>(`/sell-mobile/admin/cities/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    })).data;
  },
  async createCity(input: { code: string; name: string; state: string }) {
    return (await apiRequest<SellMobileCity>("/sell-mobile/admin/cities", {
      method: "POST",
      body: JSON.stringify(input),
    })).data;
  },
  async getServiceablePins(cityId: string) {
    const query = new URLSearchParams({ cityId });
    return (await apiRequest<SellMobileServicePin[]>(`/sell-mobile/admin/serviceability?${query}`)).data;
  },
  async createServiceablePin(input: { cityId: string; pinCode: string; isServiceable: boolean }) {
    return (await apiRequest<SellMobileServicePin>("/sell-mobile/admin/serviceability", {
      method: "POST",
      body: JSON.stringify(input),
    })).data;
  },
  async updateServiceablePin(id: string, input: { isServiceable: boolean }) {
    return (await apiRequest<SellMobileServicePin>(`/sell-mobile/admin/serviceability/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    })).data;
  },
  async getAdminQuestionnaires() {
    return (await apiRequest<SellMobileQuestionnaire[]>("/sell-mobile/admin/questionnaires")).data;
  },
  async createQuestionnaire(input: { version: number; definition: SellMobileQuestionnaire["definition"]; modelId?: string; variantId?: string }) {
    return (await apiRequest<SellMobileQuestionnaire>("/sell-mobile/admin/questionnaires", {
      method: "POST",
      body: JSON.stringify(input),
    })).data;
  },
  async publishQuestionnaire(id: string) {
    return (await apiRequest<SellMobileQuestionnaire>(`/sell-mobile/admin/questionnaires/${encodeURIComponent(id)}/publish`, {
      method: "POST",
    })).data;
  },
};
