import { z } from 'zod'

const presignedUploadSourceSchema = z.looseObject({
  sourceId: z.string(),
  storagePath: z.string(),
  uploadUrl: z.string(),
  contentType: z.string(),
  originalFilename: z.string(),
  byteSize: z.number(),
})

export const groupPresignResponseSchema = z.looseObject({
  uploadId: z.string(),
  receiptId: z.string().nullable(),
  recipeId: z.string().nullable(),
  sources: z.array(presignedUploadSourceSchema),
  method: z.literal('PUT'),
  expiresIn: z.number(),
})

export const uploadCompleteResponseSchema = z.looseObject({
  uploadId: z.string(),
  receiptId: z.string().nullable(),
  recipeId: z.string().nullable(),
  queued: z.boolean(),
  jobId: z.string().nullable(),
  reason: z.string().optional(),
})

const sourcePreviewSchema = z.looseObject({
  storagePath: z.string(),
  contentType: z.literal('image/webp'),
  width: z.number(),
  height: z.number(),
})

export const documentSourceSchema = z.looseObject({
  sourceId: z.string(),
  storagePath: z.string(),
  contentType: z.string(),
  originalFilename: z.string().nullable(),
  byteSize: z.number().optional(),
  preview: sourcePreviewSchema.optional(),
})
