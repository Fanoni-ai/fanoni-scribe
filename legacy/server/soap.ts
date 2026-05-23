import { Router } from 'express';
import Anthropic from '@anthropic-ai/sdk';
import { ComprehendMedicalClient, DetectEntitiesV2Command } from '@aws-sdk/client-comprehendmedical';
import { SOAP_SYSTEM_PROMPT } from './prompts.js';

export const soapRouter = Router();

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY ?? '' });
const comprehend = new ComprehendMedicalClient({
  region: process.env.AWS_REGION ?? 'us-east-1',
  credentials: process.env.AWS_ACCESS_KEY_ID ? {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? '',
  } : undefined,
});

soapRouter.post('/soap', async (req, res) => {
  const { transcript, patientName, visitReason } = req.body as {
    transcript: string;
    patientName?: string;
    visitReason?: string;
  };

  if (!transcript?.trim()) {
    res.status(400).json({ error: 'transcript is required' });
    return;
  }

  const userMsg = [
    patientName ? `Patient: ${patientName}` : '',
    visitReason ? `Visit reason: ${visitReason}` : '',
    '',
    'Transcript:',
    transcript,
  ].filter(Boolean).join('\n');

  try {
    const [claudeRes, comprehendRes] = await Promise.allSettled([
      anthropic.messages.create({
        model: 'claude-sonnet-4-6',
        max_tokens: 2048,
        system: SOAP_SYSTEM_PROMPT,
        messages: [{ role: 'user', content: userMsg }],
      }),
      comprehend.send(new DetectEntitiesV2Command({
        Text: transcript.slice(0, 10_000),
      })),
    ]);

    // Parse SOAP JSON from Claude
    let soap = { hpi: '', exam: '', assessment: '', plan: '' };
    if (claudeRes.status === 'fulfilled') {
      const raw = claudeRes.value.content[0].type === 'text' ? claudeRes.value.content[0].text : '';
      try {
        const jsonStart = raw.indexOf('{');
        const jsonEnd = raw.lastIndexOf('}');
        if (jsonStart !== -1 && jsonEnd !== -1) {
          soap = JSON.parse(raw.slice(jsonStart, jsonEnd + 1));
        }
      } catch {
        soap.hpi = raw;
      }
    }

    // Parse Comprehend Medical entities
    const medications: object[] = [];
    const diagnoses: object[] = [];
    const procedures: object[] = [];
    if (comprehendRes.status === 'fulfilled') {
      for (const e of comprehendRes.value.Entities ?? []) {
        const entity = {
          text: e.Text,
          score: e.Score,
          attributes: e.Attributes?.map(a => ({ type: a.Type, text: a.Text, score: a.Score })),
        };
        if (e.Category === 'MEDICATION') medications.push(entity);
        else if (e.Category === 'MEDICAL_CONDITION') diagnoses.push(entity);
        else if (e.Category === 'TEST_TREATMENT_PROCEDURE') procedures.push(entity);
      }
    }

    res.json({ soap, medications, diagnoses, procedures });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});
