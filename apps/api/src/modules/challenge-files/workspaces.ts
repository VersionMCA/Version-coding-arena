import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { PrismaClient } from '@prisma/client';
import { starterFileId, workspaceRecordSchema, type WorkspaceRecord, type WorkspaceWrite } from '@arena/shared';
import { AppError } from '../../lib/errors';
import type { CompetitionCatalog } from '../challenges/catalog';
import type { WorkspaceService } from './workspace.contract';

type WorkspaceChallenge = Awaited<ReturnType<CompetitionCatalog['workspaceChallenge']>>;

function readRecord(data: unknown) {
  const parsed = workspaceRecordSchema.safeParse(data);
  if (!parsed.success) throw new AppError('INTERNAL_ERROR', 'The stored workspace could not be read. Contact an organizer.');
  return parsed.data;
}

function initialWorkspace(challenge: WorkspaceChallenge) {
  const files = challenge.files.map(f => ({ fileId: starterFileId(f.path), path: f.path, language: f.language,
    content: f.content, readOnly: !f.editable }));
  const activePath = files.find(f => f.path === challenge.entryFile)?.path ?? files[0]?.path ?? null;
  return { revision: randomUUID(), initial: true, workspace: { challengeId: challenge.id, challengeVersion: challenge.version,
    files, openPaths: activePath ? [activePath] : [], activePath, updatedAt: new Date().toISOString() } };
}

function checkPermissions(challenge: WorkspaceChallenge, previous: WorkspaceRecord['workspace'], next: WorkspaceRecord['workspace']) {
  const { canDelete, canRename } = challenge;
  const before = new Map(previous.files.map(f => [f.fileId, f]));
  const after = new Set(next.files.map(f => f.fileId));
  const starters = new Map(challenge.files.map(f => [starterFileId(f.path), f]));
  const forbidden = () => { throw new AppError('FORBIDDEN', 'This change violates the challenge file permissions.'); };
  for (const f of next.files) {
    const prior = before.get(f.fileId);
    const starter = starters.get(f.fileId);
    if (f.fileId.startsWith('starter:') && !starter && !prior) forbidden();
    // Reset may restore organizer-provided files; it must never introduce a new participant file ID.
    if (!prior && !starter) forbidden();
    if (prior && f.path !== prior.path && !canRename) forbidden();
    if (!prior && starter && f.path !== starter.path && !canRename) forbidden();
    if (f.readOnly !== (starter ? !starter.editable : false)) forbidden();
    if (starter && !starter.editable && (f.content !== starter.content || f.path !== starter.path || f.language !== starter.language)) forbidden();
  }
  if (challenge.files.some(f => !f.editable && !after.has(starterFileId(f.path)))) forbidden();
  if (!canDelete && previous.files.some(f => !after.has(f.fileId))) forbidden();
}

export class PrismaWorkspaces implements WorkspaceService {
  constructor(private db: Pick<PrismaClient, 'workspaceSnapshot'>, private catalog: CompetitionCatalog) {}

  async load(participantId: string, challengeId: string): Promise<WorkspaceRecord> {
    const challenge = await this.catalog.workspaceChallenge(challengeId);
    const key = { participantId, challengeId };
    const where = { participantId_challengeId: key };
    const snapshots = this.db.workspaceSnapshot;
    let row = await snapshots.findUnique({ where, select: { data: true } });
    if (!row) {
      // Concurrent first opens must see the same revision and starter files.
      await snapshots.createMany({ data: [{ ...key, data: initialWorkspace(challenge) }], skipDuplicates: true });
      row = await snapshots.findUniqueOrThrow({ where, select: { data: true } });
    }
    return readRecord(row.data);
  }

  async save(participantId: string, challengeId: string, write: WorkspaceWrite) {
    const challenge = await this.catalog.workspaceChallenge(challengeId);
    if (write.workspace.challengeId !== challengeId) throw new AppError('VALIDATION_ERROR', 'Challenge ID does not match the workspace.');
    if (write.workspace.challengeVersion !== challenge.version) throw new AppError('CONFLICT', 'The challenge has changed. Reopen it to review the latest files.');
    const key = { participantId, challengeId };
    const snapshots = this.db.workspaceSnapshot;
    const row = await snapshots.findUnique({ where: { participantId_challengeId: key }, select: { data: true } });
    if (!row) throw new AppError('NOT_FOUND', 'Open the workspace before saving.');
    const previous = readRecord(row.data);
    // A response can be lost after PostgreSQL has committed the write.
    if (previous.revision === write.revision && isDeepStrictEqual(previous.workspace, write.workspace)) return { revision: write.revision };
    const conflict = () => new AppError('CONFLICT', 'Another save reached the server first. Download your edits before loading the server copy.');
    if (previous.revision !== write.base) throw conflict();
    checkPermissions(challenge, previous.workspace, write.workspace);
    const updated = await snapshots.updateMany({ where: { ...key, data: { path: ['revision'], equals: write.base } },
      data: { data: { workspace: write.workspace, revision: write.revision, initial: false } } });
    if (!updated.count) throw conflict();
    return { revision: write.revision };
  }
}
