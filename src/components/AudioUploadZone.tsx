/* Drag-and-drop / click-to-pick audio file zone.
 *
 * Used by RecordingPage when the user picks Source=Upload instead of
 * Source=Record. Hands the chosen file off to the same upload+transcribe
 * pipeline the live recorder uses.
 *
 * Accepted MIME types: audio/* + video/mp4 (per-spec MP4 audio is valid
 * even though the container is video/*; the existing /api/visits/:id/audio
 * endpoint accepts whatever multer is handed).
 *
 * Limits enforced client-side BEFORE upload starts so we don't waste
 * bandwidth on rejected files. Server limit is env.MAX_AUDIO_MB (200MB
 * default); we use the same number here.
 */
import { useRef, useState } from 'react';

const MAX_MB = 200;
const ACCEPT = '.mp3,.wav,.m4a,.mp4,.webm,audio/*,video/mp4';

export interface AudioUploadZoneProps {
  /** Called with the picked file. Parent runs the upload + status UI. */
  onFile: (file: File) => void;
  /** Visually + interaction-wise disabled while the parent uploads. */
  disabled?: boolean;
  /** Optional class to apply to the root for layout overrides. */
  className?: string;
}

export function AudioUploadZone({ onFile, disabled, className }: AudioUploadZoneProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function validate(f: File): string | null {
    if (f.size === 0)               return 'That file is empty.';
    if (f.size > MAX_MB * 1024 * 1024) return `File is ${(f.size / 1024 / 1024).toFixed(0)} MB — limit is ${MAX_MB} MB.`;
    // mime sniffing: rough check. The server is authoritative.
    if (!/^(audio|video)\//.test(f.type) && !/\.(mp3|wav|m4a|mp4|webm)$/i.test(f.name)) {
      return 'Unsupported file type. Use MP3, WAV, M4A, MP4, or WebM.';
    }
    return null;
  }

  function pickedOne(files: FileList | File[] | null) {
    setError(null);
    if (!files || files.length === 0) return;
    const f = files[0];
    const err = validate(f);
    if (err) { setError(err); return; }
    onFile(f);
  }

  return (
    <div className={className} style={{ width: '100%' }}>
      <button
        type="button"
        onClick={() => !disabled && fileRef.current?.click()}
        onDragOver={(e) => { if (disabled) return; e.preventDefault(); setIsDragging(true); }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          if (disabled) return;
          e.preventDefault();
          setIsDragging(false);
          pickedOne(e.dataTransfer.files);
        }}
        disabled={disabled}
        data-testid="audio-upload-zone"
        style={{
          width: '100%',
          padding: '40px 20px',
          border: `2px dashed ${isDragging ? 'var(--blue-600)' : 'var(--border)'}`,
          borderRadius: 14,
          background: isDragging ? 'var(--blue-50, #eef4ff)' : 'var(--surface)',
          display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12,
          color: 'var(--fg)',
          cursor: disabled ? 'not-allowed' : 'pointer',
          opacity: disabled ? 0.6 : 1,
          fontFamily: 'inherit',
          textAlign: 'center',
          transition: 'border-color 100ms ease, background 100ms ease',
        }}
      >
        <div style={{
          width: 52, height: 52, borderRadius: 12,
          background: 'var(--surface-2, #f0f2f5)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }} aria-hidden>
          {/* upload-cloud glyph */}
          <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--fg-3)' }}>
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="17 8 12 3 7 8" />
            <line x1="12" y1="3" x2="12" y2="15" />
          </svg>
        </div>
        <div style={{ fontSize: 15, fontWeight: 500 }}>
          {isDragging ? 'Drop the audio file here' : 'Drag an audio file here'}
        </div>
        <div style={{ fontSize: 13, color: 'var(--fg-3)' }}>
          or <span style={{ color: 'var(--blue-600)', fontWeight: 500 }}>click to choose</span>
        </div>
        <div style={{ fontSize: 11, color: 'var(--fg-4, #9ca3af)' }}>
          MP3 · WAV · M4A · MP4 · WebM · up to {MAX_MB} MB
        </div>
      </button>

      <input
        ref={fileRef}
        type="file"
        accept={ACCEPT}
        style={{ display: 'none' }}
        onChange={(e) => pickedOne(e.target.files)}
        data-testid="audio-upload-input"
      />

      {error && (
        <div
          role="alert"
          data-testid="audio-upload-error"
          style={{
            marginTop: 10, padding: '8px 12px', borderRadius: 8,
            background: 'var(--err-soft)', color: 'var(--err)', fontSize: 13,
          }}
        >{error}</div>
      )}
    </div>
  );
}
