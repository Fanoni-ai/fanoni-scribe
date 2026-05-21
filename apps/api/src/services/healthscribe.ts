import {
  TranscribeClient,
  StartMedicalScribeJobCommand,
  GetMedicalScribeJobCommand,
  MedicalScribeJobStatus,
} from '@aws-sdk/client-transcribe';
import { getJsonFromS3, OUTPUT_BUCKET } from './s3.js';
import type { SoapNote } from '../types/index.js';

export const transcribe = new TranscribeClient({
  region: process.env.AWS_REGION ?? 'us-east-1',
});

const ROLE_ARN = process.env.AWS_HEALTHSCRIBE_ROLE_ARN ?? '';

export async function startScribeJob(jobName: string, audioS3Uri: string): Promise<void> {
  await transcribe.send(new StartMedicalScribeJobCommand({
    MedicalScribeJobName: jobName,
    Media: { MediaFileUri: audioS3Uri },
    OutputBucketName: OUTPUT_BUCKET,
    DataAccessRoleArn: ROLE_ARN,
    Settings: {
      ShowSpeakerLabels: true,
      MaxSpeakerLabels: 2,
      ChannelIdentification: false,
    },
  }));
}

export async function getJobStatus(jobName: string): Promise<{
  status: MedicalScribeJobStatus | string;
  transcriptUri?: string;
  clinicalDocUri?: string;
  failureReason?: string;
}> {
  const res = await transcribe.send(new GetMedicalScribeJobCommand({ MedicalScribeJobName: jobName }));
  const job = res.MedicalScribeJob;
  return {
    status: job?.MedicalScribeJobStatus ?? 'UNKNOWN',
    transcriptUri: job?.MedicalScribeOutput?.TranscriptFileUri,
    clinicalDocUri: job?.MedicalScribeOutput?.ClinicalDocumentUri,
    failureReason: job?.FailureReason,
  };
}

export async function parseClinicalDocument(clinicalDocUri: string): Promise<SoapNote> {
  const doc = await getJsonFromS3(clinicalDocUri) as ClinicalDoc;
  const sections = doc.ClinicalDocumentation?.Sections ?? [];

  const get = (type: string) =>
    sections.find((s) => s.SectionName === type)?.Summary
      ?.map((s: { SummarizedSegment: string }) => s.SummarizedSegment)
      .join('\n') ?? '';

  return {
    chiefComplaint: get('CHIEF_COMPLAINT'),
    historyOfPresentIllness: get('HISTORY_OF_PRESENT_ILLNESS'),
    reviewOfSystems: get('REVIEW_OF_SYSTEMS'),
    physicalExamination: get('PHYSICAL_EXAMINATION'),
    assessmentAndPlan: get('ASSESSMENT_AND_PLAN'),
    raw: doc,
  };
}

export async function parseTranscript(transcriptUri: string): Promise<string> {
  const data = await getJsonFromS3(transcriptUri) as TranscriptDoc;
  return data.Transcript?.map((seg) => {
    const speaker = seg.ParticipantRole === 'CLINICIAN' ? 'Doctor' : 'Patient';
    return `${speaker}: ${seg.Content}`;
  }).join('\n') ?? '';
}

interface ClinicalDoc {
  ClinicalDocumentation?: {
    Sections?: Array<{
      SectionName: string;
      Summary?: Array<{ SummarizedSegment: string }>;
    }>;
  };
}

interface TranscriptDoc {
  Transcript?: Array<{ ParticipantRole: string; Content: string }>;
}
