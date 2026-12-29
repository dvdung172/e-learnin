import {
  S3Client,
  CreateMultipartUploadCommand,
  UploadPartCommand,
  AbortMultipartUploadCommand,
  ListPartsCommand,
  CompleteMultipartUploadCommand,
  HeadObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  ListObjectsV2Command,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createHash } from 'node:crypto';
import { z } from 'zod';

const bucket = z.string().regex(/^[a-z0-9-]{3,63}$/);
const config = z.object({
  endpoint: z.url(),
  source: bucket,
  output: bucket,
  key: z.string().min(1),
  secret: z.string().min(1),
});
export type StorageConfig = z.infer<typeof config>;
export function storageConfig(env: NodeJS.ProcessEnv): StorageConfig {
  const result = config.safeParse({
    endpoint: env['R2_ENDPOINT'],
    source: env['R2_SOURCE_BUCKET'],
    output: env['R2_OUTPUT_BUCKET'],
    key: env['R2_ACCESS_KEY_ID'],
    secret: env['R2_SECRET_ACCESS_KEY'],
  });
  if (!result.success) throw new Error('Missing object storage settings');
  const { endpoint, source, output } = result.data;
  const url = new URL(endpoint);
  const local =
    env['NODE_ENV'] === 'test' && url.hostname === '127.0.0.1' && url.protocol === 'http:';
  if (
    source === output ||
    url.origin !== endpoint ||
    (!local && (!url.hostname.endsWith('.r2.cloudflarestorage.com') || url.protocol !== 'https:'))
  )
    throw new Error('Invalid object storage settings');
  return result.data;
}
export function digest(data: Uint8Array | string): string {
  return createHash('sha256').update(data).digest('hex');
}
function deadline() {
  return { abortSignal: AbortSignal.timeout(15000) };
}
export type Multipart = { object_key: string; multipart_id: string | null };
export class Storage {
  readonly client: S3Client;
  readonly source: string;
  readonly output: string;
  constructor(settings: StorageConfig) {
    this.source = settings.source;
    this.output = settings.output;
    this.client = new S3Client({
      region: 'auto',
      forcePathStyle: true,
      endpoint: settings.endpoint,
      credentials: { accessKeyId: settings.key, secretAccessKey: settings.secret },
      maxAttempts: 2,
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
  }
  async initiate(key: string): Promise<string> {
    const res = await this.client.send(
      new CreateMultipartUploadCommand({ Bucket: this.source, Key: key, ContentType: 'video/mp4' }),
      deadline(),
    );
    return z.string().min(1).parse(res.UploadId);
  }
  private params(row: Multipart) {
    return {
      Bucket: this.source,
      Key: row.object_key,
      UploadId: z.string().min(1).parse(row.multipart_id),
    };
  }
  async abort(row: Multipart): Promise<void> {
    await this.client.send(new AbortMultipartUploadCommand(this.params(row)), deadline());
  }
  part(row: Multipart, no: number, size: number): Promise<string> {
    return getSignedUrl(
      this.client,
      new UploadPartCommand({ ...this.params(row), PartNumber: no, ContentLength: size }),
      { expiresIn: 300 },
    );
  }
  async complete(row: Multipart, sizes: number[]): Promise<void> {
    const params = this.params(row);
    const { Parts, IsTruncated } = await this.client.send(new ListPartsCommand(params), deadline());
    if (
      IsTruncated ||
      !Parts ||
      Parts.length !== sizes.length ||
      Parts.some((p, i) => p.PartNumber !== i + 1 || !p.ETag || p.Size !== sizes[i])
    )
      throw new Error('MISSING_PARTS');
    await this.client.send(
      new CompleteMultipartUploadCommand({
        ...params,
        MultipartUpload: { Parts: Parts.map(({ ETag, PartNumber }) => ({ ETag, PartNumber })) },
      }),
      deadline(),
    );
  }
  async head(key: string): Promise<{ size: number; etag: string }> {
    const result = await this.client.send(
      new HeadObjectCommand({ Bucket: this.source, Key: key }),
      deadline(),
    );
    return {
      size: z.int().positive().parse(result.ContentLength),
      etag: z.string().min(1).parse(result.ETag),
    };
  }
  readGrant(key: string): Promise<string> {
    return getSignedUrl(this.client, new GetObjectCommand({ Bucket: this.source, Key: key }), {
      expiresIn: 120,
    });
  }
  writeGrant(key: string): Promise<string> {
    return getSignedUrl(this.client, new PutObjectCommand({ Bucket: this.output, Key: key }), {
      expiresIn: 120,
    });
  }
  async read(key: string, limit: number): Promise<Buffer> {
    const { Body, ContentLength } = await this.client.send(
      new GetObjectCommand({ Bucket: this.output, Key: key }),
      deadline(),
    );
    if (!Body || !ContentLength || ContentLength > limit) {
      if (Body && 'destroy' in Body) Body.destroy();
      throw new Error('Invalid output size');
    }
    return Buffer.from(await Body.transformToByteArray());
  }
  async list(prefix: string): Promise<string[]> {
    const result = await this.client.send(
      new ListObjectsV2Command({ Bucket: this.output, Prefix: prefix, MaxKeys: 70 }),
      deadline(),
    );
    if (result.IsTruncated) throw new Error('Unexpected object count');
    return (result.Contents ?? []).map((item) => z.string().parse(item.Key));
  }
  async writeOnce(key: string, bytes: Buffer): Promise<void> {
    try {
      await this.client.send(
        new PutObjectCommand({ Bucket: this.output, Key: key, Body: bytes, IfNoneMatch: '*' }),
        deadline(),
      );
    } catch (error) {
      if (
        !(error instanceof Error) ||
        error.name !== 'PreconditionFailed' ||
        !(await this.read(key, bytes.length)).equals(bytes)
      )
        throw error;
    }
  }
  async discard(key: string): Promise<void> {
    if (!key.startsWith('staging/')) throw new Error('Invalid cleanup prefix');
    await this.client.send(new DeleteObjectCommand({ Bucket: this.output, Key: key }), deadline());
  }
}
