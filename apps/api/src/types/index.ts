export interface Session {
  id: string;
  patientName: string;
  visitReason?: string;
  createdAt: string;
  status: 'recording' | 'uploading' | 'processing' | 'completed' | 'failed';
  jobName?: string;
  audioKey?: string;
  transcript?: string;
  note?: SoapNote;
  error?: string;
}

export interface SoapNote {
  chiefComplaint: string;
  historyOfPresentIllness: string;
  reviewOfSystems: string;
  physicalExamination: string;
  assessmentAndPlan: string;
  raw?: unknown;
}
