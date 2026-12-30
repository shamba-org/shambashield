import { z } from "zod";
import { isValidIanaTimeZone } from "../time.ts";
import {
  hex32Schema,
  isoUtcTimestampSchema,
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
    thresholdMmX100: z.number().int().min(0).max(10_000_000),
    payoutAmountStroops: positiveStroopsSchema,
  })
  .superRefine((value, ctx) => {
    const start = Date.parse(value.seasonStart);
    const end = Date.parse(value.seasonEnd);
    const evaluation = Date.parse(value.evaluationAt);
    if (!(start < end && end < evaluation)) {
      ctx.addIssue({
        code: "custom",
        path: ["evaluationAt"],
        message: "Require seasonStart < seasonEnd < evaluationAt.",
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
  thresholdMmX100: z.number().int().min(0),
  payoutAmountStroops: positiveStroopsSchema,
  premiumStroops: positiveStroopsSchema,
  totalLiabilityStroops: positiveStroopsSchema,
  merkleRoot: hex32Schema.nullable(),
  status: batchStatusSchema,
  txHash: z.string().nullable(),
  createdAt: isoUtcTimestampSchema,
  updatedAt: isoUtcTimestampSchema,
});

export type BatchInput = z.infer<typeof batchInputSchema>;
export type CoverBatch = z.infer<typeof coverBatchSchema>;
