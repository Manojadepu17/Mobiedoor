import { createHash, randomBytes, randomUUID } from "node:crypto";
import { hash } from "bcryptjs";
import type { PrismaClient, SellMobileRequestStatus } from "@prisma/client";

export const sellMobileFixtureModels = [
  "user",
  "session",
  "sellMobileBrand",
  "sellMobileModel",
  "sellMobileVariant",
  "sellMobileCity",
  "sellMobileQuestionnaireVersion",
  "sellMobileValuationSession",
  "sellMobileQuote",
  "sellMobileServiceabilityPin",
  "sellMobilePhoneVerification",
  "sellMobileRequest",
  "sellMobileInspection",
  "sellMobileInspectionEvidence",
  "sellMobileRequestOffer",
  "sellMobileRequestStatusHistory",
  "sellMobileHandover",
  "sellMobileMarketObservation",
  "sellMobilePricingPolicy",
  "sellMobileFeatureState",
] as const;

export type SellMobileFixtureModel = typeof sellMobileFixtureModels[number];

export type SellMobileFixtureReference<
  Model extends SellMobileFixtureModel = SellMobileFixtureModel,
> = Readonly<{
  runId: string;
  model: Model;
  id: string;
}>;

export type SellMobileFixtureRecord = SellMobileFixtureReference & Readonly<{
  dependsOn: readonly SellMobileFixtureReference[];
}>;

function referenceKey(reference: Pick<SellMobileFixtureReference, "model" | "id">) {
  return `${reference.model}\u0000${reference.id}`;
}

function sameReference(
  left: Pick<SellMobileFixtureReference, "model" | "id">,
  right: Pick<SellMobileFixtureReference, "model" | "id">,
) {
  return left.model === right.model && left.id === right.id;
}

export class SellMobileFixtureRegistry {
  readonly runId = `sell-mobile-it-${randomUUID()}`;
  private readonly records = new Map<string, SellMobileFixtureRecord>();
  private sequence = 0;
  private sealed = false;

  nextSequence() {
    this.assertOpen();
    this.sequence += 1;
    return this.sequence;
  }

  register<Model extends SellMobileFixtureModel>(
    model: Model,
    id: string,
    dependsOn: readonly SellMobileFixtureReference[] = [],
  ): SellMobileFixtureReference<Model> {
    this.assertOpen();
    if (!id.trim()) {
      throw new Error("Cannot register a Sell Mobile fixture without an identifier.");
    }

    const key = referenceKey({ model, id });
    if (this.records.has(key)) {
      throw new Error(`Sell Mobile fixture ${model} is already registered.`);
    }

    const dependencies = dependsOn.map(dependency => {
      this.assertRegistered(dependency);
      return Object.freeze({ ...dependency });
    });
    const reference = Object.freeze({ runId: this.runId, model, id });
    const record = Object.freeze({
      ...reference,
      dependsOn: Object.freeze(dependencies),
    });
    this.records.set(key, record);
    return reference;
  }

  addDependency(
    reference: SellMobileFixtureReference,
    dependency: SellMobileFixtureReference,
  ) {
    this.assertOpen();
    this.assertRegistered(reference);
    this.assertRegistered(dependency);
    if (sameReference(reference, dependency)) {
      throw new Error("A Sell Mobile fixture cannot depend on itself.");
    }

    const key = referenceKey(reference);
    const record = this.records.get(key);
    if (!record) {
      throw new Error("Sell Mobile fixture dependency is not owned by this run.");
    }
    if (record.dependsOn.some(item => sameReference(item, dependency))) return;

    this.records.set(key, Object.freeze({
      ...record,
      dependsOn: Object.freeze([
        ...record.dependsOn,
        Object.freeze({ ...dependency }),
      ]),
    }));
  }

  assertReferencesOwned(references: readonly SellMobileFixtureReference[]) {
    this.assertOpen();
    for (const reference of references) {
      this.assertRegistered(reference);
    }
  }

  getRecords(): readonly SellMobileFixtureRecord[] {
    return [...this.records.values()];
  }

  dependsOn(
    reference: SellMobileFixtureReference,
    dependency: SellMobileFixtureReference,
  ) {
    this.assertRegistered(reference);
    this.assertRegistered(dependency);
    const record = this.records.get(referenceKey(reference));
    return record?.dependsOn.some(item => sameReference(item, dependency)) ?? false;
  }

  getCleanupOrder(): readonly SellMobileFixtureRecord[] {
    const remaining = [...this.records.values()];
    const cleanupOrder: SellMobileFixtureRecord[] = [];

    while (remaining.length > 0) {
      const remainingKeys = new Set(remaining.map(referenceKey));
      const leaves = [...remaining].reverse().filter(
        candidate =>
          !remaining.some(
            record =>
              record.dependsOn.some(dependency =>
                sameReference(dependency, candidate),
              ) && remainingKeys.has(referenceKey(record)),
          ),
      );

      if (leaves.length === 0) {
        throw new Error("Sell Mobile fixture dependencies contain a cycle.");
      }

      cleanupOrder.push(...leaves);
      const leafKeys = new Set(leaves.map(referenceKey));
      for (let index = remaining.length - 1; index >= 0; index -= 1) {
        if (leafKeys.has(referenceKey(remaining[index]))) {
          remaining.splice(index, 1);
        }
      }
    }

    return cleanupOrder;
  }

  sealForCleanup() {
    this.sealed = true;
    return this.getCleanupOrder();
  }

  private assertOpen() {
    if (this.sealed) {
      throw new Error("Sell Mobile fixture registry is sealed for cleanup.");
    }
  }

  private assertRegistered(reference: SellMobileFixtureReference) {
    if (reference.runId !== this.runId || !this.records.has(referenceKey(reference))) {
      throw new Error("Sell Mobile fixture dependency is not owned by this run.");
    }
  }
}

export async function createAndRegisterFixture<
  Model extends Exclude<SellMobileFixtureModel, "sellMobileFeatureState">,
>(
  registry: SellMobileFixtureRegistry,
  model: Model,
  create: () => Promise<{ id: string }>,
  dependsOn: readonly SellMobileFixtureReference[] = [],
): Promise<SellMobileFixtureReference<Model>> {
  registry.assertReferencesOwned(dependsOn);
  const created = await create();
  return registry.register(model, created.id, dependsOn);
}

export type SellMobileTestUserRole = "CUSTOMER" | "STAFF" | "ADMIN";

export type SellMobileCatalogFixtures = Readonly<{
  brand: SellMobileFixtureReference<"sellMobileBrand">;
  model: SellMobileFixtureReference<"sellMobileModel">;
  variant: SellMobileFixtureReference<"sellMobileVariant">;
  city: SellMobileFixtureReference<"sellMobileCity">;
  questionnaire: SellMobileFixtureReference<"sellMobileQuestionnaireVersion">;
}>;

export type SellMobileValuationFixtures = Readonly<{
  session: SellMobileFixtureReference<"sellMobileValuationSession">;
  quote: SellMobileFixtureReference<"sellMobileQuote">;
}>;

export type SellMobilePhoneVerificationFixture = Readonly<{
  verification: SellMobileFixtureReference<"sellMobilePhoneVerification">;
  user: SellMobileFixtureReference<"user">;
  phoneNumber: string;
}>;

export type SellMobileServiceabilityPinFixture = Readonly<{
  pin: SellMobileFixtureReference<"sellMobileServiceabilityPin">;
  city: SellMobileFixtureReference<"sellMobileCity">;
  pinCode: string;
}>;

export type SellMobileRequestFixtureInput = Readonly<{
  customer: SellMobileFixtureReference<"user">;
  quote: SellMobileFixtureReference<"sellMobileQuote">;
  city: SellMobileFixtureReference<"sellMobileCity">;
  verification: SellMobilePhoneVerificationFixture;
  serviceability: SellMobileServiceabilityPinFixture;
  assignee?: SellMobileFixtureReference<"user">;
}>;

export class SellMobileFixtureFactory {
  constructor(
    private readonly prisma: PrismaClient,
    readonly registry = new SellMobileFixtureRegistry(),
  ) {}

  createCustomer() {
    return this.createUser("CUSTOMER");
  }

  createStaff() {
    return this.createUser("STAFF");
  }

  createAdmin() {
    return this.createUser("ADMIN");
  }

  async createSession(user: SellMobileFixtureReference<"user">) {
    const token = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const session = await createAndRegisterFixture(
      this.registry,
      "session",
      () =>
        this.prisma.session.create({
          data: {
            tokenHash,
            userId: user.id,
            expiresAt: new Date(Date.now() + 8 * 60 * 60 * 1000),
          },
          select: { id: true },
        }),
      [user],
    );
    return { session, token };
  }

  async createUser(role: SellMobileTestUserRole) {
    const tag = this.nextTag();
    const passwordHash = await hash(randomBytes(32).toString("hex"), 10);
    return createAndRegisterFixture(
      this.registry,
      "user",
      () =>
        this.prisma.user.create({
          data: {
            name: `Sell Mobile ${role} ${tag}`,
            email: `${role.toLowerCase()}-${tag}@example.test`,
            passwordHash,
            role,
          },
          select: { id: true },
        }),
    );
  }

  async createCatalog(): Promise<SellMobileCatalogFixtures> {
    const tag = this.nextTag();
    const brand = await createAndRegisterFixture(
      this.registry,
      "sellMobileBrand",
      () =>
        this.prisma.sellMobileBrand.create({
          data: { name: `Test Brand ${tag}`, normalizedKey: `test-brand-${tag}` },
          select: { id: true },
        }),
    );
    const model = await createAndRegisterFixture(
      this.registry,
      "sellMobileModel",
      () =>
        this.prisma.sellMobileModel.create({
          data: {
            brandId: brand.id,
            name: `Test Model ${tag}`,
            normalizedKey: `test-model-${tag}`,
          },
          select: { id: true },
        }),
      [brand],
    );
    const variant = await createAndRegisterFixture(
      this.registry,
      "sellMobileVariant",
      () =>
        this.prisma.sellMobileVariant.create({
          data: { modelId: model.id, ramGb: 8, storageGb: 128, regionCode: "IN" },
          select: { id: true },
        }),
      [model],
    );
    const city = await createAndRegisterFixture(
      this.registry,
      "sellMobileCity",
      () =>
        this.prisma.sellMobileCity.create({
          data: {
            code: `SM${tag.replace(/[^a-z0-9]/gi, "").slice(-24).toUpperCase()}`,
            name: `Test City ${tag}`,
            state: `Test State ${tag}`,
          },
          select: { id: true },
        }),
    );
    const questionnaire = await createAndRegisterFixture(
      this.registry,
      "sellMobileQuestionnaireVersion",
      () =>
        this.prisma.sellMobileQuestionnaireVersion.create({
          data: {
            questionnaireKey: "mobile-condition",
            version: 1,
            scopeKey: `variant:${variant.id}`,
            variantId: variant.id,
            status: "PUBLISHED",
            definition: {
              title: "Test condition questionnaire",
              questions: [{
                id: "screen",
                label: "Is the screen in good condition?",
                type: "single_select",
                required: true,
                options: [
                  { value: "good", label: "Good" },
                  { value: "damaged", label: "Damaged" },
                ],
              }],
            },
            publishedAt: new Date(),
          },
          select: { id: true },
        }),
      [variant],
    );

    return { brand, model, variant, city, questionnaire };
  }

  async createValuation(catalog: SellMobileCatalogFixtures): Promise<SellMobileValuationFixtures> {
    const session = await createAndRegisterFixture(
      this.registry,
      "sellMobileValuationSession",
      () =>
        this.prisma.sellMobileValuationSession.create({
          data: {
            variantId: catalog.variant.id,
            cityId: catalog.city.id,
            questionnaireVersionId: catalog.questionnaire.id,
            answers: { screen: "good" },
          },
          select: { id: true },
        }),
      [catalog.variant, catalog.city, catalog.questionnaire],
    );
    const quote = await createAndRegisterFixture(
      this.registry,
      "sellMobileQuote",
      () =>
        this.prisma.sellMobileQuote.create({
          data: {
            sessionId: session.id,
            status: "MANUAL_ASSESSMENT_REQUIRED",
            manualAssessmentReason: "INSUFFICIENT_EVIDENCE",
            calculationVersion: "manual-assessment-v1",
            snapshot: { runId: this.registry.runId, variantId: catalog.variant.id },
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          },
          select: { id: true },
        }),
      [session],
    );
    return { session, quote };
  }

  async createPhoneVerification(
    user: SellMobileFixtureReference<"user">,
    phoneNumber = this.nextPhoneNumber(),
  ): Promise<SellMobilePhoneVerificationFixture> {
    const now = new Date();
    const verification = await createAndRegisterFixture(
      this.registry,
      "sellMobilePhoneVerification",
      () =>
        this.prisma.sellMobilePhoneVerification.create({
          data: {
            userId: user.id,
            phoneNumber,
            codeHash: randomBytes(32).toString("hex"),
            codeSalt: randomBytes(24).toString("hex"),
            status: "VERIFIED",
            verifiedAt: now,
            expiresAt: new Date(now.getTime() + 10 * 60 * 1000),
          },
          select: { id: true },
        }),
      [user],
    );
    return { verification, user, phoneNumber };
  }

  async createServiceabilityPin(
    city: SellMobileFixtureReference<"sellMobileCity">,
    pinCode = this.nextPinCode(),
  ): Promise<SellMobileServiceabilityPinFixture> {
    const pin = await createAndRegisterFixture(
      this.registry,
      "sellMobileServiceabilityPin",
      () =>
        this.prisma.sellMobileServiceabilityPin.create({
          data: { cityId: city.id, pinCode, isActive: true },
          select: { id: true },
        }),
      [city],
    );
    return { pin, city, pinCode };
  }

  async createRequest(input: SellMobileRequestFixtureInput) {
    if (input.verification.user.id !== input.customer.id) {
      throw new Error("Sell Mobile request verification must belong to its customer.");
    }
    if (input.serviceability.city.id !== input.city.id) {
      throw new Error("Sell Mobile request pickup PIN must belong to its city.");
    }

    const tag = this.nextTag();
    const now = new Date();
    const pickupDate = new Date(Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + 1,
    ));
    const payload = {
      quoteId: input.quote.id,
      customerUserId: input.customer.id,
      phoneVerificationId: input.verification.verification.id,
      cityId: input.city.id,
      pinCode: input.serviceability.pinCode,
      pickupDate: pickupDate.toISOString().slice(0, 10),
      runId: this.registry.runId,
    };
    const request = await createAndRegisterFixture(
      this.registry,
      "sellMobileRequest",
      () =>
        this.prisma.sellMobileRequest.create({
          data: {
            quoteId: input.quote.id,
            cityId: input.city.id,
            customerName: `Test Customer ${tag}`,
            phoneNumber: input.verification.phoneNumber,
            email: `request-${tag}@example.test`,
            consentAt: now,
            idempotencyKey: `sell-mobile-${tag}`,
            payloadHash: createHash("sha256").update(JSON.stringify(payload)).digest("hex"),
            customerUserId: input.customer.id,
            assigneeId: input.assignee?.id,
            phoneVerificationId: input.verification.verification.id,
            serviceabilityPinId: input.serviceability.pin.id,
            pinCode: input.serviceability.pinCode,
            addressLine1: `Test address ${tag}`,
            addressLine2: `Unit ${this.registry.nextSequence()}`,
            pickupDate,
            pickupSlot: "10:00-12:00",
          },
          select: { id: true },
        }),
      [
        input.quote,
        input.city,
        input.customer,
        input.verification.verification,
        input.serviceability.pin,
        ...(input.assignee ? [input.assignee] : []),
      ],
    );
    await this.createStatusHistory(request, input.customer, null, "NEW", "Test request created.");
    return request;
  }

  async createInspection(
    request: SellMobileFixtureReference<"sellMobileRequest">,
    inspector: SellMobileFixtureReference<"user">,
  ) {
    return createAndRegisterFixture(
      this.registry,
      "sellMobileInspection",
      () =>
        this.prisma.sellMobileInspection.create({
          data: {
            requestId: request.id,
            inspectorId: inspector.id,
            actualAnswers: { screen: "good" },
            notes: "Synthetic inspection fixture.",
            repairCostInPaise: 100,
            logisticsCostInPaise: 200,
          },
          select: { id: true },
        }),
      [request, inspector],
    );
  }

  async createEvidence(
    request: SellMobileFixtureReference<"sellMobileRequest">,
    uploadedBy: SellMobileFixtureReference<"user">,
    inspection?: SellMobileFixtureReference<"sellMobileInspection">,
  ) {
    if (inspection && !this.registry.dependsOn(inspection, request)) {
      throw new Error("Sell Mobile evidence inspection must belong to its request.");
    }

    const tag = this.nextTag();
    return createAndRegisterFixture(
      this.registry,
      "sellMobileInspectionEvidence",
      () =>
        this.prisma.sellMobileInspectionEvidence.create({
          data: {
            requestId: request.id,
            inspectionId: inspection?.id,
            uploadedById: uploadedBy.id,
            storageKey: `memory://${this.registry.runId}/evidence/${tag}`,
            kind: "FRONT",
            provider: "sell-mobile-integration-memory-evidence",
          },
          select: { id: true },
        }),
      [request, uploadedBy, ...(inspection ? [inspection] : [])],
    );
  }

  async createOffer(
    request: SellMobileFixtureReference<"sellMobileRequest">,
    createdBy: SellMobileFixtureReference<"user">,
    revision = 1,
  ) {
    return createAndRegisterFixture(
      this.registry,
      "sellMobileRequestOffer",
      () =>
        this.prisma.sellMobileRequestOffer.create({
          data: {
            requestId: request.id,
            revision,
            createdById: createdBy.id,
            estimatedResaleInPaise: 100_000,
            amountInPaise: 80_000,
            pricingSnapshot: { runId: this.registry.runId, revision },
            expiresAt: new Date(Date.now() + 60 * 60 * 1000),
          },
          select: { id: true },
        }),
      [request, createdBy],
    );
  }

  async createStatusHistory(
    request: SellMobileFixtureReference<"sellMobileRequest">,
    actor: SellMobileFixtureReference<"user">,
    fromStatus: SellMobileRequestStatus | null,
    toStatus: SellMobileRequestStatus,
    note = "Synthetic status history fixture.",
  ) {
    return createAndRegisterFixture(
      this.registry,
      "sellMobileRequestStatusHistory",
      () =>
        this.prisma.sellMobileRequestStatusHistory.create({
          data: {
            requestId: request.id,
            actorId: actor.id,
            fromStatus,
            toStatus,
            note,
          },
          select: { id: true },
        }),
      [request, actor],
    );
  }

  async createHandover(
    request: SellMobileFixtureReference<"sellMobileRequest">,
    recordedBy: SellMobileFixtureReference<"user">,
  ) {
    const lastFour = String(this.registry.nextSequence()).padStart(4, "0").slice(-4);
    return createAndRegisterFixture(
      this.registry,
      "sellMobileHandover",
      () =>
        this.prisma.sellMobileHandover.create({
          data: {
            requestId: request.id,
            recordedById: recordedBy.id,
            imeiHash: randomBytes(32).toString("hex"),
            imeiLast4: lastFour,
            deviceReceived: true,
          },
          select: { id: true },
        }),
      [request, recordedBy],
    );
  }

  async createMarketObservation(
    catalog: Pick<SellMobileCatalogFixtures, "variant" | "city">,
    createdBy: SellMobileFixtureReference<"user">,
  ) {
    return createAndRegisterFixture(
      this.registry,
      "sellMobileMarketObservation",
      () =>
        this.prisma.sellMobileMarketObservation.create({
          data: {
            variantId: catalog.variant.id,
            cityId: catalog.city.id,
            kind: "COMPLETED_SALE",
            sourceName: "Synthetic integration evidence",
            observedAt: new Date(Date.now() - 60 * 60 * 1000),
            priceInPaise: 100_000,
            confidence: 90,
            createdById: createdBy.id,
          },
          select: { id: true },
        }),
      [catalog.variant, catalog.city, createdBy],
    );
  }

  async createPricingPolicy(createdBy: SellMobileFixtureReference<"user">) {
    this.registry.assertReferencesOwned([createdBy]);
    const existing = await this.prisma.sellMobilePricingPolicy.findUnique({
      where: { id: "global" },
      select: { id: true },
    });
    if (existing) {
      throw new Error(
        "A global Sell Mobile pricing policy already exists; refusing to modify it.",
      );
    }

    const policy = await this.prisma.sellMobilePricingPolicy.create({
      data: {
        id: "global",
        version: 1,
        repairCostInPaise: 100,
        logisticsCostInPaise: 200,
        businessMarginBasisPoints: 1000,
        conditionAdjustments: [],
        minimumEvidenceCount: 1,
        minimumConfidence: 50,
        freshnessDays: 30,
        createdById: createdBy.id,
      },
      select: { id: true },
    });
    return this.registry.register("sellMobilePricingPolicy", policy.id, [createdBy]);
  }

  async createFeatureState() {
    this.registry.assertReferencesOwned([]);
    const existing = await this.prisma.sellMobileFeatureState.findUnique({
      where: { key: "global" },
      select: { key: true },
    });
    if (existing) {
      throw new Error(
        "A global Sell Mobile feature-state row already exists; refusing to modify it.",
      );
    }

    const state = await this.prisma.sellMobileFeatureState.create({
      data: { key: "global", customerJourneyEnabled: false, numericValuationEnabled: false },
      select: { key: true },
    });
    return this.registry.register("sellMobileFeatureState", state.key);
  }

  private nextTag() {
    return `${this.registry.runId}-${this.registry.nextSequence()}`;
  }

  private nextPhoneNumber() {
    return `+919${String(this.registry.nextSequence()).padStart(9, "0")}`;
  }

  private nextPinCode() {
    return String(100_000 + (this.registry.nextSequence() % 900_000));
  }
}
