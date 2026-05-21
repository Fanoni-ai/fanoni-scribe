import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { Readable } from 'stream';

export const s3 = new S3Client({
  region: process.env.AWS_REGION ?? 'us-east-1',
});

export const AUDIO_BUCKET = process.env.AWS_S3_AUDIO_BUCKET ?? 'fanoni-scribe-audio';
export const OUTPUT_BUCKET = process.env.AWS_S3_OUTPUT_BUCKET ?? 'fanoni-scribe-output';

export async function uploadAudio(key: string, body: Buffer, contentType: string): Promise<string> {
  const upload = new Upload({
    client: s3,
    params: {
      Bucket: AUDIO_BUCKET,
      Key: key,
      Body: body,
      ContentType: contentType,
    },
  });
  await upload.done();
  return `s3://${AUDIO_BUCKET}/${key}`;
}

export async function getJsonFromS3(uri: string): Promise<unknown> {
  // uri format: s3://bucket/key  or  https://bucket.s3.region.amazonaws.com/key
  let bucket: string;
  let key: string;

  if (uri.startsWith('s3://')) {
    const path = uri.slice(5);
    const slash = path.indexOf('/');
    bucket = path.slice(0, slash);
    key = path.slice(slash + 1);
  } else {
    const url = new URL(uri);
    bucket = url.hostname.split('.')[0];
    key = url.pathname.slice(1);
  }

  const res = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  const body = await streamToString(res.Body as Readable);
  return JSON.parse(body);
}

function streamToString(stream: Readable): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    stream.on('data', (chunk: Buffer) => chunks.push(chunk));
    stream.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    stream.on('error', reject);
  });
}
