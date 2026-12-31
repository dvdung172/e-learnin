import { z } from 'zod';

const reference = {
  videoId: z.uuid(),
  profileVersion: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
  correlationId: z.uuid(),
  createdAt: z.iso.datetime(),
};

export const verifiedSource = z
  .strictObject({
    ...reference,
    eventType: z.literal('video.source.verified'),
    eventVersion: z.literal(1),
    eventId: z.uuid(),
    courseId: z.uuid(),
    uploadSessionId: z.uuid(),
    bucket: z.string().regex(/^[a-z0-9-]{3,63}$/),
    objectKey: z.string(),
    fileSize: z.int().positive(),
    contentType: z.string().regex(/^video\/[a-z0-9.+-]{1,80}$/),
  })
  .refine(
    (value) =>
      value.objectKey ===
      'incoming/videos/' + value.videoId + '/' + value.uploadSessionId + '/source',
  );

export const transcode = z.strictObject({
  ...reference,
  commandType: z.literal('video.transcode.requested'),
  commandVersion: z.literal(1),
  commandId: z.uuid(),
  jobId: z.uuid(),
  generation: z.int().positive(),
  causationId: z.uuid(),
});

export const processingFailure = z.strictObject({
  ...reference,
  eventType: z.literal('video.processing.dead-letter'),
  eventVersion: z.literal(1),
  eventId: z.uuid(),
  jobId: z.uuid(),
  generation: z.int().positive(),
  caseId: z.uuid(),
  causationId: z.uuid(),
});
export const decision = z.discriminatedUnion('decision', [
  z.object({
    decision: z.literal('ACCEPTED'),
    attemptNo: z.int().positive(),
    leaseUntil: z.iso.datetime(),
    deadlineAt: z.iso.datetime(),
  }),
  z.object({ decision: z.enum(['DUPLICATE', 'OBSOLETE', 'CANCELLED']) }),
]);
export type Decision = z.infer<typeof decision>;
export type Command = z.infer<typeof transcode>;
export type Dispatch = Command | z.infer<typeof processingFailure>;
export * from './media.ts';
