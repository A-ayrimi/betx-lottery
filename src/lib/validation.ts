import { z } from "zod";
import { locales } from "../i18n/config.ts";
import { ValidationError } from "./errors.ts";
import {
  isValidSolanaAddress,
  isValidSolanaTxSignature,
} from "./solanaValidation.ts";
import { WHEEL_SECTORS } from "./wheel.ts";

type InputParser<T> = {
  safeParse(value: unknown):
    | { success: true; data: T }
    | {
        success: false;
        error: { issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey> }> };
      };
};

export function parseInput<T>(schema: InputParser<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const path = result.error.issues[0]?.path.map(String).join(".");
  throw new ValidationError(path ? `Invalid request field: ${path}` : "Invalid request");
}

export function parseJson<T>(schema: InputParser<T>, value: unknown): T {
  return parseInput(schema, value);
}

const uuidSchema = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);

export const positiveIdSchema = z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
export const positiveIdParamSchema = z.object({ id: positiveIdSchema }).strict();

export const solanaAddressSchema = z
  .string()
  .trim()
  .refine(isValidSolanaAddress, "Invalid Solana address");

export const solanaSignatureSchema = z
  .string()
  .trim()
  .refine(isValidSolanaTxSignature, "Invalid Solana transaction signature");

export const hexSchema = (bytes: number) =>
  z.string().regex(new RegExp(`^[0-9a-f]{${bytes * 2}}$`, "i"));

export const automationTriggerSchema = z.enum(["cron", "admin"]);
export type Trigger = z.infer<typeof automationTriggerSchema>;
export const adminAutomationSchema = z
  .object({ action: z.enum(["run", "evaluate"]) })
  .strict();

const tierCodeSchema = z.string().trim().min(1).max(64);
const tierSelectorShape = {
  tierId: positiveIdSchema.optional(),
  tierCode: tierCodeSchema.optional(),
};

const hasSingleTierSelector = (value: {
  tierId?: number;
  tierCode?: string;
}) => (value.tierId === undefined) !== (value.tierCode === undefined);

export const ticketPurchaseSchema = z
  .object({
    ...tierSelectorShape,
    count: z.number().int().min(1).max(100).default(1),
    slots: z.array(z.number().int().positive()).min(1).max(10).optional(),
  })
  .strict()
  .refine(hasSingleTierSelector, { message: "Provide exactly one tier selector" })
  .refine((value) => !value.slots || value.slots.length === value.count, {
    message: "Slot count must match purchase count",
  })
  .refine((value) => !value.slots || new Set(value.slots).size === value.slots.length, {
    message: "Ticket slots must be unique",
  });

export const adminRoundOpenSchema = z
  .object(tierSelectorShape)
  .strict()
  .refine(hasSingleTierSelector, { message: "Provide exactly one tier selector" });

export const adminRoundReviewSchema = z
  .object({ approved: z.boolean() })
  .strict();

export const wheelSpinSchema = z
  .object({
    idempotencyKey: uuidSchema,
    commitmentId: positiveIdSchema,
    clientSeed: z.string().regex(/^[A-Za-z0-9_-]{8,128}$/),
  })
  .strict();

export const wheelProofSchema = z
  .object({
    profitCents: z.number().int().min(-1_000_000).max(1_000_000),
    serverSeed: hexSchema(32),
    clientSeed: z.string().regex(/^[A-Za-z0-9_-]{8,128}$/),
    nonce: z.string().regex(/^[A-Za-z0-9_-]{8,128}$/),
    commitment: hexSchema(32).optional(),
    digest: hexSchema(32).optional(),
    index: z.number().int().min(0).max(WHEEL_SECTORS.length - 1).optional(),
    prizeCents: z.number().int().min(0).max(1_000_000).optional(),
  })
  .strict();

export const walletNonceSchema = z
  .object({ address: solanaAddressSchema })
  .strict();

export const walletClaimSchema = z
  .object({ txid: solanaSignatureSchema })
  .strict();

export const walletVerifySchema = z
  .object({
    nonce: hexSchema(16),
    signature: solanaSignatureSchema,
    acceptTerms: z.boolean().optional(),
    referral: z.string().trim().max(32).optional(),
  })
  .strict();

const signedTransactionSchema = z
  .unknown()
  .refine((value) => value !== undefined && value !== null && value !== "");

export const walletDepositSchema = z.discriminatedUnion("step", [
  z
    .object({
      step: z.literal("build"),
      amount: z.number().finite().min(0.01).max(500),
      idempotencyKey: uuidSchema,
    })
    .strict(),
  z
    .object({
      step: z.literal("submit"),
      depositId: positiveIdSchema,
      signedTransaction: signedTransactionSchema,
    })
    .strict(),
]);

export const walletDepositStatusSchema = z
  .object({ id: positiveIdSchema })
  .strict();

export const withdrawRequestSchema = z
  .object({
    amount: z.number().finite().min(0.01).max(500),
    address: solanaAddressSchema,
  })
  .strict();

export const adminWithdrawalPaySchema = z.discriminatedUnion("step", [
  z
    .object({
      step: z.literal("reconcile"),
      id: positiveIdSchema,
    })
    .strict(),
  z
    .object({
      step: z.literal("build"),
      id: positiveIdSchema,
      from: solanaAddressSchema,
    })
    .strict(),
  z
    .object({
      step: z.literal("submit"),
      id: positiveIdSchema,
      signedTransaction: signedTransactionSchema,
    })
    .strict(),
]);

export const adminWithdrawalRejectSchema = z
  .object({
    action: z.literal("rejected"),
    id: positiveIdSchema,
    txHash: z.string().trim().max(120).optional(),
    note: z.string().trim().max(200).optional(),
  })
  .strict();

export const accountActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("accept_terms") }).strict(),
  z
    .object({
      action: z.literal("deposit_limit"),
      amount: z.number().finite().min(0).max(1_000_000).nullable(),
    })
    .strict(),
  z.object({ action: z.literal("self_exclude"), days: z.union([
    z.literal(1),
    z.literal(7),
    z.literal(30),
    z.literal(36500),
  ]) }).strict(),
  z.object({ action: z.literal("locale"), locale: z.enum(locales) }).strict(),
]);

export const authConnectSchema = z
  .object({
    username: z.string().trim().min(3).max(64),
    telegram: z.string().trim().max(32).optional(),
    referral: z.string().trim().max(32).optional(),
    acceptTerms: z.literal(true),
  })
  .strict();

export const authTelegramSchema = z
  .object({ initData: z.string().trim().min(1).max(8192) })
  .strict();

export const loginTokenSchema = z
  .object({ token: z.string().trim().regex(/^[A-Za-z0-9_-]{16,256}$/) })
  .strict();

export const auditLimitSchema = z
  .object({ limit: positiveIdSchema.max(500).default(100) })
  .strict();

const numericInputSchema = z
  .union([z.number(), z.string()])
  .transform((value) => Number(value))
  .refine(Number.isFinite)
  .refine((value) => value >= 0);

const positiveNumericInputSchema = numericInputSchema.refine((value) => value > 0);

export const adminTierInputSchema = z
  .object({
    code: tierCodeSchema,
    name: z.string().trim().min(1).max(120),
    priceUsd: positiveNumericInputSchema,
    ticketCapacity: positiveIdSchema,
    drawDurationMinutes: positiveIdSchema,
    prizePercentage: numericInputSchema,
    treasuryPercentage: numericInputSchema,
    adminPercentage: numericInputSchema,
    minimumParticipants: positiveIdSchema.optional(),
    maximumParticipants: positiveIdSchema.nullable().optional(),
    rules: z.unknown().optional(),
    status: z.enum(["ACTIVE", "INACTIVE", "ARCHIVED"]).optional(),
    displayOrder: z.number().int().min(0).max(100000).optional(),
  })
  .strict();

export const adminTierPatchSchema = adminTierInputSchema.partial();
