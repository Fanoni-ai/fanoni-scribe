/* Audio synthesizer for simulation scenarios (issue #57 §4a).
 *
 * macOS (default) uses `say` to render each dialogue line as 16 kHz mono
 * PCM WAV with a distinct voice per speaker; Linux falls back to
 * `espeak-ng` + `sox` (same output format). Clips are then concatenated
 * in-process (no ffmpeg dependency — all clips share the exact format,
 * so concat = header + joined data).
 *
 *   node e2e/sim/synth.mjs e2e/sim/scenarios/<id>.scenario.mjs [outDir]
 *
 * Output: <outDir>/<id>.wav (default /tmp/scribe-sim). Prints the path.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

/* Voice mapping. `say` and `espeak-ng` use disjoint voice names, so each
 * platform keeps its own. The two voices per speaker MUST sound different
 * — diarized scenarios depend on acoustic separation. */
const VOICES = process.platform === 'darwin'
  ? { doctor: 'Samantha', patient: 'Fred', narrator: 'Samantha' }
  : { doctor: 'en-us+f3', patient: 'en-us+m3', narrator: 'en-us+f3' };
const FORMAT = 'LEI16@16000';   // 16-bit little-endian PCM, 16 kHz (mono is say's default)

function renderClip(voice, text, outPath) {
  if (process.platform === 'darwin') {
    execFileSync('say', ['-v', voice, '-o', outPath, `--data-format=${FORMAT}`, text]);
    return;
  }
  // Linux path: espeak-ng → AIFF, sox → 16 kHz/16-bit/mono PCM WAV.
  const tmp = `${outPath}.aiff`;
  execFileSync('espeak-ng', ['-v', voice, '-w', tmp, '--', text]);
  execFileSync('sox', [tmp, '-c', '1', '-r', '16000', '-b', '16', '-e', 'signed-integer', outPath]);
  rmSync(tmp, { force: true });
}

export async function synthesize(scenarioPath, outDir = '/tmp/scribe-sim') {
  const { default: scenario } = await import(resolve(scenarioPath));
  mkdirSync(outDir, { recursive: true });
  const clipsDir = join(outDir, `${scenario.id}-clips`);
  mkdirSync(clipsDir, { recursive: true });

  const lines = scenario.mode === 'dictate'
    ? [{ speaker: 'narrator', text: scenario.dictation }]
    : scenario.dialogue;

  const clipPaths = lines.map((line, i) => {
    const p = join(clipsDir, `${String(i).padStart(3, '0')}.wav`);
    renderClip(VOICES[line.speaker] ?? VOICES.narrator, line.text, p);
    return p;
  });

  const outPath = join(outDir, `${scenario.id}.wav`);
  writeFileSync(outPath, concatWavs(clipPaths));
  rmSync(clipsDir, { recursive: true, force: true });
  return outPath;
}

/* Concatenate same-format PCM WAVs: keep the first file's fmt chunk,
 * join all `data` chunk payloads, rewrite the two RIFF size fields. */
function concatWavs(paths) {
  const first = readFileSync(paths[0]);
  const { headerEnd } = findDataChunk(first);
  const header = first.subarray(0, headerEnd);     // through 'data' + size field
  const payloads = paths.map((p) => {
    const buf = readFileSync(p);
    const { dataStart, dataLen } = findDataChunk(buf);
    return buf.subarray(dataStart, dataStart + dataLen);
  });
  const data = Buffer.concat(payloads);
  const out = Buffer.concat([header, data]);
  out.writeUInt32LE(out.length - 8, 4);            // RIFF chunk size
  out.writeUInt32LE(data.length, headerEnd - 4);   // data chunk size
  return out;
}

function findDataChunk(buf) {
  // Walk RIFF chunks from offset 12 until the 'data' chunk.
  let off = 12;
  for (;;) {
    if (off + 8 > buf.length) throw new Error('no data chunk found — not a PCM WAV?');
    const id = buf.toString('ascii', off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    if (id === 'data') return { headerEnd: off + 8, dataStart: off + 8, dataLen: size };
    off += 8 + size + (size % 2);                  // chunks are word-aligned
  }
}

// CLI entry
if (import.meta.url === `file://${process.argv[1]}`) {
  const [scenarioPath, outDir] = process.argv.slice(2);
  if (!scenarioPath) { console.error('usage: node e2e/sim/synth.mjs <scenario.mjs> [outDir]'); process.exit(2); }
  const p = await synthesize(scenarioPath, outDir);
  console.log(p);
}
