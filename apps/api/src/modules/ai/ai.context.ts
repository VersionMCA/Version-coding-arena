import type { AIRequest } from '@arena/shared';
import type { CompetitionCatalog } from '../challenges/catalog';
import type { ExecutionService } from '../execution/execution.contract';
import { validateChallengeFiles } from '../challenge-files/validateFiles';
import { AppError } from '../../lib/errors';
import { COMMON_INSTRUCTION, MODE_INSTRUCTIONS, prohibitedRequest } from './ai.prompts';
import type { MentorInput } from './ai.contract';

export class AIContext {
  constructor(private catalog: CompetitionCatalog, private executions?: ExecutionService) {}
  async scope(challengeId: string, mode: AIRequest['mode']) {
    const event = await this.catalog.event();
    const challenge = await this.catalog.detail(challengeId); // This service selects public cases only.
    return { event, challenge, scope: mode === 'syntax' ? `language:${challenge.runtime.language}:${challenge.runtime.label}` : challenge.id };
  }
  async build(participantId: string, request: AIRequest) {
    const { event, challenge, scope } = await this.scope(request.challengeId, request.mode);
    const labels = [challenge.runtime.label];
    const data: Record<string, unknown> = { language: challenge.runtime.label };
    if (request.mode !== 'syntax') {
      data.problem = { title: challenge.title, description: challenge.description.slice(0, 12000),
        requirements: challenge.requirements, instructions: challenge.instructions,
        examples: challenge.samples.slice(0, 5).map(sample => ({ input: sample.input.slice(0, 1000), output: sample.expectedOutput.slice(0, 1000) })) };
      labels.push('Problem', 'Public examples');
    }
    if (!['syntax', 'explain'].includes(request.mode) && request.context.length) {
      validateChallengeFiles(challenge, request.context);
      if (request.activePath && !request.context.some(file => file.path === request.activePath)) throw new AppError('VALIDATION_ERROR', 'Active file is not in this workspace.');
      const files = [...request.context].sort((a,b) => Number(b.path === request.activePath) - Number(a.path === request.activePath) || a.path.localeCompare(b.path));
      let remaining = 24000;
      data.files = files.flatMap(file => {
        if (remaining <= 0) return [];
        const content = file.content.slice(0, remaining);
        remaining -= content.length;
        labels.push(file.path + (content.length < file.content.length ? ' (truncated)' : ''));
        return [{ path: file.path, language: challenge.files.find(item => item.path === file.path)?.language ?? challenge.runtime.language, content }];
      });
      data.activeFile = request.activePath;
    }
    if (request.executionId && this.executions && ['debug', 'optimize'].includes(request.mode)) {
      const result = await this.executions.getResult(participantId, request.executionId);
      if ('id' in result) {
        if (result.challengeId !== challenge.id || result.source !== 'live') throw new AppError('FORBIDDEN', 'This execution does not belong to this challenge.');
        data.sampleRun = { mode: result.mode, status: result.status, finishedAt: result.finishedAt, durationMs: result.durationMs,
          measurements: 'Wall-clock job and case durations include sandbox setup and may include compilation; these are not CPU-only program timings. The run may precede current edits.',
          compileOutput: result.compileOutput.slice(0, 3000), stderr: result.stderr.slice(0, 2000), stdout: result.stdout.slice(0, 2000),
          tests: result.tests.filter(test => test.isPublic).slice(0, 10).map(test => ({ name: test.name, status: test.status,
            durationMs: test.durationMs, input: test.input?.slice(0, 1000), expectedOutput: test.expectedOutput?.slice(0, 1000), actualOutput: test.actualOutput?.slice(0, 1000) })) };
        labels.push(result.mode === 'compile' ? 'Latest compilation (may precede edits)' : 'Latest public run (may precede edits)');
      }
    }
    const input: MentorInput = { mode: request.mode, system: COMMON_INSTRUCTION + '\nMode: ' + request.mode + '\n' + MODE_INSTRUCTIONS[request.mode],
      context: JSON.stringify(data), prompt: request.prompt, history: [] };
    return { input, eventId: event.id, scope, labels,
      refused: prohibitedRequest(request.prompt, challenge.description + '\n' + challenge.requirements.join('\n'), request.mode === 'syntax') };
  }
}
