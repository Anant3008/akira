import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { maxBrowserFrames, maxBrowserVideoBytes, maxBrowserVideoMs } from './media.js';

export const idSchema = z.uuid();
const phaseSchema = z.enum([
  'CREATED', 'EXPLORING', 'PLANNED', 'RECORDING', 'VERIFYING', 'EDITING', 'RENDERING', 'COMPLETED',
]);

export const nextPhaseSchema = phaseSchema.exclude(['CREATED']);
const transitions: Record<z.infer<typeof phaseSchema>, readonly z.infer<typeof nextPhaseSchema>[]> = {
  CREATED: ['EXPLORING'],
  EXPLORING: ['PLANNED'],
  PLANNED: ['RECORDING'],
  RECORDING: ['VERIFYING'],
  VERIFYING: ['EDITING', 'RECORDING'],
  EDITING: [],
  RENDERING: [],
  COMPLETED: [],
};

const sessionRowSchema = z.object({
  id: idSchema,
  workflow: z.string().nullable(),
  phase: phaseSchema,
  createdAt: z.number().int(),
  deadlineAt: z.number().int(),
  cancelledAt: z.number().int().nullable(),
  storyboardId: idSchema.nullable(),
  verificationId: idSchema.nullable(),
  compositionId: idSchema.nullable(),
  recordingAttempt: z.number().int().nonnegative(),
});

export const sessionSchema = sessionRowSchema.extend({
  status: z.enum(['active', 'completed', 'cancelled', 'timed_out']),
});

type Session = z.infer<typeof sessionSchema>;
type NextPhase = z.infer<typeof nextPhaseSchema>;

export const artifactSchema = z.object({
  id: idSchema,
  label: z.string().trim().min(1).max(100),
  data: z.record(z.string(), z.json()),
  source: z.enum(['storyboard', 'capture', 'verification', 'composition', 'repository', 'exploration', 'audio']).optional(),
});

type Artifact = z.infer<typeof artifactSchema>;
const maxArtifactBytes = 256 * 1024;
const databaseLockTimeoutMs = 5_000;

function sessionFromRow(row: unknown, now: number): Session {
  const session = sessionRowSchema.parse(row);
  if (session.cancelledAt !== null) return { ...session, status: 'cancelled' };
  if (session.phase === 'COMPLETED') return { ...session, status: 'completed' };
  return { ...session, status: now >= session.deadlineAt ? 'timed_out' : 'active' };
}

export class SessionStore {
  private readonly db: DatabaseSync;

  constructor(private readonly directory: string) {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(join(directory, 'sessions.sqlite'), { timeout: databaseLockTimeoutMs });
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS capture_operations (
        sessionId TEXT NOT NULL, operationKey TEXT NOT NULL, kind TEXT NOT NULL, action TEXT NOT NULL,
        storyboardId TEXT NOT NULL, recordingAttempt INTEGER NOT NULL, artifactId TEXT,
        PRIMARY KEY(sessionId, operationKey)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS render_leases (
        sessionId TEXT PRIMARY KEY, compositionId TEXT NOT NULL, owner TEXT NOT NULL, expiresAt INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        workflow TEXT,
        phase TEXT NOT NULL,
        createdAt INTEGER NOT NULL,
        deadlineAt INTEGER NOT NULL,
        cancelledAt INTEGER
      ) STRICT;
    `);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const columns = this.db.prepare('PRAGMA table_info(sessions)').all().map((column) => column.name);
      if (!columns.includes('storyboardId')) this.db.exec('ALTER TABLE sessions ADD COLUMN storyboardId TEXT');
      if (!columns.includes('verificationId')) this.db.exec('ALTER TABLE sessions ADD COLUMN verificationId TEXT');
      if (!columns.includes('compositionId')) this.db.exec('ALTER TABLE sessions ADD COLUMN compositionId TEXT');
      if (!columns.includes('recordingAttempt')) {
        this.db.exec('ALTER TABLE sessions ADD COLUMN recordingAttempt INTEGER NOT NULL DEFAULT 0');
      }
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      this.db.close();
      throw error;
    }
  }

  create(workflow: string | undefined, timeoutSeconds: number): Session {
    const createdAt = Date.now();
    const row = {
      id: randomUUID(), workflow: workflow ?? null, phase: 'CREATED', createdAt,
      deadlineAt: createdAt + timeoutSeconds * 1000, cancelledAt: null,
    };
    this.db.prepare(`
      INSERT INTO sessions (id, workflow, phase, createdAt, deadlineAt, cancelledAt)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(row.id, row.workflow, row.phase, row.createdAt, row.deadlineAt, row.cancelledAt);
    return this.get(row.id, createdAt);
  }

  get(id: string, now = Date.now()): Session {
    const row = this.db.prepare('SELECT * FROM sessions WHERE id = ?').get(id);
    if (!row) throw new Error('Production session not found.');
    return sessionFromRow(row, now);
  }

  recent(): Session[] {
    const now = Date.now();
    return this.db.prepare('SELECT * FROM sessions ORDER BY createdAt DESC, rowid DESC LIMIT 20')
      .all().map((row) => sessionFromRow(row, now));
  }

  advance(id: string, phase: NextPhase, artifactId?: string): Session {
    return this.withActiveSession(id, (session, now) => {
      const replanLegacy = phase === 'EXPLORING' && !session.storyboardId &&
        ['PLANNED', 'RECORDING', 'VERIFYING'].includes(session.phase);
      const replanProject = phase === 'EXPLORING' && session.workflow === null && session.phase === 'VERIFYING';
      if (phase === 'RENDERING' || phase === 'COMPLETED') throw new Error('Use akira_render_demo to render and complete a session.');
      if (!replanLegacy && !replanProject && !transitions[session.phase].includes(phase)) {
        throw new Error(`Cannot move a session from ${session.phase} to ${phase}.`);
      }
      let { storyboardId, verificationId, recordingAttempt } = session;
      if (replanProject) {
        storyboardId = null;
        verificationId = null;
      }
      if (phase === 'PLANNED') {
        if (!artifactId || this.readArtifact(id, artifactId).source !== 'storyboard') {
          throw new Error('Entering PLANNED requires a submitted storyboard artifact from this session.');
        }
        storyboardId = artifactId;
      }
      if (phase === 'RECORDING') {
        if (!storyboardId) throw new Error('Return to EXPLORING and submit a storyboard before recording.');
        recordingAttempt += 1;
      }
      if (phase === 'EDITING') {
        if (!artifactId) throw new Error('Entering EDITING requires a verification report.');
        const { source, data } = this.readArtifact(id, artifactId);
        if (source !== 'verification' || data.storyboardId !== storyboardId || data.recordingAttempt !== recordingAttempt ||
            (data.outcome !== 'complete' && data.outcome !== 'partial')) {
          throw new Error('Use a complete or partial verification report for the current recording attempt.');
        }
        verificationId = artifactId;
      }
      this.db.prepare(`UPDATE sessions SET phase = ?, storyboardId = ?, verificationId = ?, recordingAttempt = ? WHERE id = ?`)
        .run(phase, storyboardId, verificationId, recordingAttempt, id);
      return this.get(id, now);
    });
  }

  cancel(id: string): Session {
    return this.withActiveSession(id, (_session, now) => {
      this.db.prepare('UPDATE sessions SET cancelledAt = ? WHERE id = ?').run(now, id);
      return this.get(id, now);
    });
  }

  beginRender(id: string, compositionId: string): Session {
    const saved = this.get(id);
    if (saved.status === 'completed' && saved.compositionId === compositionId) return saved;

    return this.withActiveSession(id, (session, now) => {
      const { source, data } = this.readArtifact(id, compositionId);
      if (source !== 'composition' || data.storyboardId !== session.storyboardId ||
          data.verificationId !== session.verificationId) {
        throw new Error('Use a composition created for this session and its selected verification report.');
      }
      if (session.phase === 'RENDERING' && session.compositionId === compositionId) return session;
      if (session.phase !== 'EDITING' && !(session.phase === 'RENDERING' && !session.compositionId)) {
        throw new Error('Rendering requires EDITING or a retry of the same composition.');
      }
      this.db.prepare("UPDATE sessions SET phase = 'RENDERING', compositionId = ? WHERE id = ?").run(compositionId, id);
      return this.get(id, now);
    });
  }

  claimCapture(id: string, operationKey: string, kind: string, action: string): string | null {
    return this.withActiveSession(id, session => {
      if (session.phase !== 'RECORDING' || !session.storyboardId) throw new Error('Capture requires RECORDING with a storyboard.');
      const previous = this.db.prepare('SELECT * FROM capture_operations WHERE sessionId = ? AND operationKey = ?').get(id, operationKey);
      if (previous) {
        if (previous.kind !== kind || previous.action !== action || previous.storyboardId !== session.storyboardId || previous.recordingAttempt !== session.recordingAttempt) {
          throw new Error('Operation key belongs to a different capture or recording attempt. Use a new key only for an intentional new execution.');
        }
        if (typeof previous.artifactId === 'string') return previous.artifactId;
        for (const artifactId of this.artifactIds(id)) {
          const artifact = this.readArtifact(id, artifactId);
          if (artifact.source === 'capture' && artifact.data.operationKey === operationKey && artifact.data.recordingAttempt === session.recordingAttempt && artifact.data.storyboardId === session.storyboardId && artifact.data.kind === kind && artifact.data.action === action) {
            this.db.prepare('UPDATE capture_operations SET artifactId = ? WHERE sessionId = ? AND operationKey = ?').run(artifactId, id, operationKey);
            return artifactId;
          }
        }
        throw new Error('Capture outcome is unknown or still in progress. Do not repeat it automatically. Inspect the target system and recovery state before intentionally using a new operationKey.');
      }
      this.db.prepare('INSERT INTO capture_operations VALUES (?, ?, ?, ?, ?, ?, NULL)')
        .run(id, operationKey, kind, action, session.storyboardId, session.recordingAttempt);
      return null;
    });
  }

  resume(id: string, timeoutSeconds: number): Session {
    if (!Number.isInteger(timeoutSeconds) || timeoutSeconds < 1 || timeoutSeconds > 86_400) throw new Error('Invalid recovery timeout.');
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const session = this.get(id);
      if (session.status !== 'timed_out') throw new Error('Only a timed-out session can be resumed.');
      this.db.prepare('UPDATE sessions SET deadlineAt = ? WHERE id = ?').run(Date.now() + timeoutSeconds * 1000, id);
      this.db.exec('COMMIT');
      return this.get(id);
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }

  renderRecovery(id: string) {
    const session = this.get(id);
    const lease = this.db.prepare('SELECT compositionId, expiresAt FROM render_leases WHERE sessionId = ?').get(id);
    return { compositionId: session.compositionId, leaseExpiresAt: lease ? Number(lease.expiresAt) : null,
      checkpointAvailable: Boolean(session.compositionId && existsSync(this.readyRenderPath(id, session.compositionId))),
      exportAvailable: Boolean(session.compositionId && existsSync(this.exportPath(id, session.compositionId))) };
  }

  captureOperations(id: string) {
    this.get(id);
    return this.db.prepare('SELECT operationKey, kind, action, storyboardId, recordingAttempt, artifactId FROM capture_operations WHERE sessionId = ? ORDER BY rowid').all(id);
  }

  claimRender(id: string, compositionId: string): string {
    return this.withActiveSession(id, (session, now) => {
      if (session.phase !== 'RENDERING' || session.compositionId !== compositionId) throw new Error('Composition is not rendering.');
      const lease = this.db.prepare('SELECT expiresAt FROM render_leases WHERE sessionId = ?').get(id);
      if (lease && Number(lease.expiresAt) > now) throw new Error('Render is already owned by another worker. Retry after its lease expires.');
      const owner = randomUUID();
      this.db.prepare('INSERT OR REPLACE INTO render_leases VALUES (?, ?, ?, ?)').run(id, compositionId, owner, now + 30_000);
      return owner;
    });
  }

  renewRender(id: string, owner: string) {
    this.withActiveSession(id, (_session, now) => {
      const result = this.db.prepare('UPDATE render_leases SET expiresAt = ? WHERE sessionId = ? AND owner = ? AND expiresAt > ?')
        .run(now + 30_000, id, owner, now);
      if (result.changes !== 1) throw new Error('Render ownership was lost.');
    });
  }

  releaseRender(id: string, owner: string) {
    this.db.prepare('DELETE FROM render_leases WHERE sessionId = ? AND owner = ?').run(id, owner);
  }

  private checkRenderOwner(id: string, compositionId: string, owner: string) {
    const lease = this.db.prepare('SELECT * FROM render_leases WHERE sessionId = ?').get(id);
    if (!lease || lease.owner !== owner || lease.compositionId !== compositionId || Number(lease.expiresAt) <= Date.now()) throw new Error('Render ownership was lost.');
  }

  readyRenderPath(id: string, compositionId: string): string {
    return join(this.directory, 'exports', idSchema.parse(id), `.ready-${idSchema.parse(compositionId)}`);
  }

  checkpointRender(id: string, compositionId: string, owner: string, stagingPath: string) {
    return this.withActiveSession(id, session => {
      if (session.phase !== 'RENDERING' || session.compositionId !== compositionId) throw new Error('Composition is no longer rendering.');
      this.checkRenderOwner(id, compositionId, owner);
      const ready = this.readyRenderPath(id, compositionId);
      mkdirSync(join(this.directory, 'exports', idSchema.parse(id)), {recursive:true,mode:0o700});
      renameSync(stagingPath, ready);
      return ready;
    });
  }

  exportPath(id: string, compositionId: string): string {
    return join(this.directory, 'exports', idSchema.parse(id), idSchema.parse(compositionId));
  }

  finishRender(id: string, compositionId: string, stagingPath?: string, owner?: string): string {
    const exportPath = this.exportPath(id, compositionId);
    const saved = this.get(id);
    if (saved.status === 'completed' && saved.compositionId === compositionId && existsSync(exportPath)) return exportPath;

    return this.withActiveSession(id, (session) => {
      if (session.phase !== 'RENDERING' || session.compositionId !== compositionId) {
        throw new Error('This composition is no longer rendering.');
      }
      if (owner) this.checkRenderOwner(id, compositionId, owner);
      if (!existsSync(exportPath)) {
        if (!stagingPath) throw new Error('The finished export is missing. Retry the render.');
        renameSync(stagingPath, exportPath);
      }
      this.db.prepare("UPDATE sessions SET phase = 'COMPLETED' WHERE id = ?").run(id);
      return exportPath;
    });
  }

  artifactIds(sessionId: string): string[] {
    const directory = this.artifactDirectory(sessionId);
    if (!existsSync(directory)) return [];
    return readdirSync(directory, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
      .map((entry) => entry.name.slice(0, -'.json'.length))
      .filter((id) => idSchema.safeParse(id).success)
      .sort();
  }

  saveArtifact(sessionId: string, label: string, data: Artifact['data'], options: {
    phase?: NextPhase; source?: Artifact['source']; recordingAttempt?: number; recording?: Buffer; operationKey?: string;
  } = {}): string {
    const id = randomUUID();
    const body = JSON.stringify({ id, label, data, source: options.source });
    if (Buffer.byteLength(body) > maxArtifactBytes) throw new Error('An artifact may be at most 256 KiB.');
    const recording = options.recording;
    if (recording && recording.length > maxBrowserVideoBytes) {
      throw new Error('Browser media exceeds the capture limits.');
    }

    return this.withActiveSession(sessionId, (session) => {
      if (options.phase && session.phase !== options.phase) {
        throw new Error(`Saving this artifact requires the ${options.phase} phase.`);
      }
      if (options.recordingAttempt !== undefined && options.recordingAttempt !== session.recordingAttempt) {
        throw new Error('The recording attempt changed. Run this operation again.');
      }
      const directory = this.artifactDirectory(sessionId);
      mkdirSync(directory, { recursive: true, mode: 0o700 });
      const temporaryPath = join(directory, `${id}.tmp`);
      const media = join(directory, `${id}.media`);
      try {
        if (recording) {
          mkdirSync(media, { mode: 0o700 });
          writeFileSync(join(media, 'screen.webm'), recording, {
            flag: 'wx', mode: 0o600, flush: true,
          });
        }
        writeFileSync(temporaryPath, body, { mode: 0o600, flag: 'wx', flush: true });
        renameSync(temporaryPath, join(directory, `${id}.json`));
      } catch (error) {
        if (recording) rmSync(media, { recursive: true, force: true });
        throw error;
      } finally {
        rmSync(temporaryPath, { force: true });
      }
      if (options.operationKey) {
        const changed = this.db.prepare('UPDATE capture_operations SET artifactId = ? WHERE sessionId = ? AND operationKey = ? AND artifactId IS NULL AND recordingAttempt = ?')
          .run(id, sessionId, options.operationKey, session.recordingAttempt);
        if (changed.changes !== 1) throw new Error('Capture operation is no longer pending.');
      }
      return id;
    });
  }

  saveAudio(sessionId: string, label: string, bytes: Buffer): string {
    if (bytes.length > maxBrowserVideoBytes || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') {
      throw new Error('Audio must be a WAV file within 64 MiB.');
    }
    const id = this.saveArtifact(sessionId, label, { format: 'wav', bytes: bytes.length }, { phase: 'EDITING', source: 'audio' });
    const media = join(this.artifactDirectory(sessionId), `${id}.media`);
    mkdirSync(media, { mode: 0o700 });
    writeFileSync(join(media, 'audio.wav'), bytes, { flag: 'wx', mode: 0o600 });
    return id;
  }

  readAudio(sessionId: string, artifactId: string): Buffer {
    const artifact = this.readArtifact(sessionId, artifactId);
    if (artifact.source !== 'audio') throw new Error('Use an imported audio artifact.');
    return readFileSync(join(this.artifactDirectory(sessionId), `${artifact.id}.media`, 'audio.wav'));
  }

  readCaptureVideo(sessionId: string, artifactId: string): Buffer {
    const artifact = this.readArtifact(sessionId, artifactId);
    if (artifact.source !== 'capture' || artifact.data.kind !== 'browser' ||
        !z.number().int().min(1).max(maxBrowserVideoMs).safeParse(artifact.data.recordingMs).success) {
      throw new Error('Browser video is outside the capture artifact.');
    }
    return readFileSync(join(this.artifactDirectory(sessionId), `${artifact.id}.media`, 'screen.webm'));
  }

  readCaptureImage(sessionId: string, artifactId: string, index: number): Buffer {
    const artifact = this.readArtifact(sessionId, artifactId);
    const count = z.number().int().min(1).max(maxBrowserFrames).parse(artifact.data.frameCount);
    if (artifact.source !== 'capture' || artifact.data.kind !== 'browser' || !Number.isInteger(index) || index < 0 || index >= count) {
      throw new Error('Browser frame is outside the capture artifact.');
    }
    return readFileSync(join(this.artifactDirectory(sessionId), `${artifact.id}.media`, `${index}.png`));
  }

  readArtifact(sessionId: string, id: string): Artifact {
    this.get(sessionId);
    const path = join(this.artifactDirectory(sessionId), `${idSchema.parse(id)}.json`);
    if (!existsSync(path)) throw new Error('Artifact not found in this production session.');
    const artifact = artifactSchema.parse(JSON.parse(readFileSync(path, 'utf8')));
    if (artifact.id !== id) throw new Error('The artifact ID does not match its file.');
    return artifact;
  }

  private artifactDirectory(sessionId: string): string {
    return join(this.directory, 'artifacts', idSchema.parse(sessionId));
  }

  private withActiveSession<T>(id: string, change: (session: Session, now: number) => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const now = Date.now();
      const session = this.get(id, now);
      if (session.status !== 'active') throw new Error(`Production session is ${session.status}.`);
      const result = change(session, now);
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
}
