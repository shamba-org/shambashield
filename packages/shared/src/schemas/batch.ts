import { z } from "zod";
import { isValidIanaTimeZone } from "../time.ts";
import {
  hex32Schema,
  isoUtcTimestampSchema,
  nonNegativeStroopsSchema,
  positiveStroopsSchema,
  uintStringSchema,
  uuidSchema,
} from "./common.ts";

export const batchStatusSchema = z.enum([
  "draft",
  "pending_chain",
  "active",
  "trigger_proposed",
  "disputed",
  "triggered",
  "expired",
  "chain_failed",
]);

export const batchInputSchema = z
  .object({
    orgId: uuidSchema,
    seasonName: z.string().trim().min(1).max(80),
    gridCellId: z.string().trim().min(1).max(64),
    timezone: z.string().refine(isValidIanaTimeZone, "Must be an IANA timezone."),
    seasonStart: isoUtcTimestampSchema,
    seasonEnd: isoUtcTimestampSchema,
    evaluationAt: isoUtcTimestampSchema,
    thresholdMmX100: z.number().int().min(1).max(10_000_000),
    payoutAmountStroops: positiveStroopsSchema,
    premiumStroops: nonNegativeStroopsSchema.default("0"),
  })
  .superRefine((value, ctx) => {
    const start = Date.parse(value.seasonStart);
    const end = Date.parse(value.seasonEnd);
    const evaluation = Date.parse(value.evaluationAt);
    if (!(start < end && end < evaluation)) {
      ctx.addIssue({
        code: "custom",
        path: ["evaluationAt"],
        message:
          "Evaluation date must be after the season end date, and season end must be after season start.",
      });
    }
  });

export const coverBatchSchema = z.object({
  id: uuidSchema,
  orgId: uuidSchema,
  onchainBatchId: uintStringSchema.nullable(),
  seasonName: z.string(),
  gridCellId: z.string(),
  timezone: z.string(),
  seasonStart: isoUtcTimestampSchema,
  seasonEnd: isoUtcTimestampSchema,
  evaluationAt: isoUtcTimestampSchema,
  thresholdMmX100: z.number().int().min(1),
  payoutAmountStroops: positiveStroopsSchema,
  premiumStroops: nonNegativeStroopsSchema,
  totalLiabilityStroops: positiveStroopsSchema,
  merkleRoot: hex32Schema.nullable(),
  status: batchStatusSchema,
  txHash: z.string().nullable(),
  createdAt: isoUtcTimestampSchema,
  updatedAt: isoUtcTimestampSchema,
});

export type BatchInput = z.infer<typeof batchInputSchema>;
export type CoverBatch = z.infer<typeof coverBatchSchema>;
