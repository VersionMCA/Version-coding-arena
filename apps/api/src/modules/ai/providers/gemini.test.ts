import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MentorInput } from '../ai.contract';
import type * as Documentation from '../tools/documentation-search';
const sdk = vi.hoisted(() => ({ stream: vi.fn(), count: vi.fn(), docs: vi.fn() }));
vi.mock('@google/genai', () => ({ Type: { OBJECT: 'OBJECT', STRING: 'STRING' }, GoogleGenAI: class { models = { generateContentStream: sdk.stream, countTokens: sdk.count }; } }));
vi.mock('../tools/documentation-search', async importOriginal => ({ ...await importOriginal<typeof Documentation>(), searchDocumentation: sdk.docs }));
import { GeminiProvider } from './gemini';
const input: MentorInput = { mode: 'syntax', system: 'Mentor rules', prompt: 'Explain a list.', context: '{}', history: [] };
async function* answer() { yield { text: 'A list stores ordered values.', usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 7 } }; }
describe('official Gemini adapter', () => {
  beforeEach(() => { vi.clearAllMocks(); sdk.count.mockResolvedValue({ totalTokens: 30 }); sdk.stream.mockImplementation(answer); sdk.docs.mockResolvedValue([]); });
  it('streams the SDK with cancellation, bounded output and no unrestricted search', async () => {
    const signal = new AbortController().signal, account = vi.fn();
    const result = await new GeminiProvider('test-key-only', 'configured-model', 300).generate(input, signal, account);
    expect(result.message).toContain('ordered');
    expect(sdk.stream.mock.calls[0]![0]).toMatchObject({ model: 'configured-model', config: { abortSignal: signal, maxOutputTokens: 300 } });
    expect(JSON.stringify(sdk.stream.mock.calls[0]![0].config.tools)).not.toContain('googleSearch');
    expect(account).toHaveBeenCalledWith({ inputTokens: 12, outputTokens: 7, thinkingTokens: 0, known: true });
  });
  it('does not expose any tools to Debug and rejects unauthorized tool calls', async () => {
    sdk.stream.mockImplementation(async function* () { yield { candidates: [{ content: { parts: [{ functionCall: { name: 'getWorkspaceFiles', args: { participantId: 'other' } } }] } }] }; });
    await expect(new GeminiProvider('test', 'model', 300).generate({ ...input, mode: 'debug' }, new AbortController().signal, vi.fn())).rejects.toThrow();
    expect(sdk.stream.mock.calls[0]![0].config.tools).toBeUndefined(); expect(sdk.docs).not.toHaveBeenCalled();
  });
  it('rejects URLs and more than two documentation calls', async () => {
    sdk.stream.mockImplementation(async function* () { yield { candidates: [{ content: { parts: [{ functionCall: { name: 'searchDocumentation', args: { query: 'https://localhost/admin' } } }] } }] }; });
    await expect(new GeminiProvider('test', 'model', 300).generate(input, new AbortController().signal, vi.fn())).rejects.toThrow();
    expect(sdk.docs).not.toHaveBeenCalled();
    sdk.stream.mockImplementation(async function* () { yield { candidates: [{ content: { parts: Array.from({ length: 3 }, () => ({ functionCall: { name: 'searchDocumentation', args: { query: 'python list' } } })) } }] }; });
    await expect(new GeminiProvider('test', 'model', 300).generate(input, new AbortController().signal, vi.fn())).rejects.toThrow();
    expect(sdk.docs).toHaveBeenCalledTimes(2);
  });
  it('preserves function-call parts even when usage is the final streaming chunk', async () => {
    sdk.stream.mockImplementationOnce(async function* () {
      yield { candidates: [{ content: { parts: [{ thoughtSignature: 'signature', functionCall: { name: 'searchDocumentation', args: { query: 'python list' } } }] } }] };
      yield { usageMetadata: { promptTokenCount: 20, candidatesTokenCount: 10 } };
    });
    await new GeminiProvider('test', 'model', 300).generate(input, new AbortController().signal, vi.fn());
    expect(sdk.docs).toHaveBeenCalledTimes(1); expect(sdk.stream).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(sdk.stream.mock.calls[1]![0].contents)).toContain('signature');
  });
  it('limits input tokens and sanitizes credential errors', async () => {
    sdk.count.mockResolvedValueOnce({ totalTokens: 50000 });
    await expect(new GeminiProvider('test', 'model', 300).generate(input, new AbortController().signal, vi.fn())).rejects.toThrow();
    expect(sdk.stream).not.toHaveBeenCalled();
    sdk.count.mockRejectedValueOnce({ status: 401, message: 'PRIVATE PROVIDER DETAIL' });
    await expect(new GeminiProvider('test', 'model', 300).generate(input, new AbortController().signal, vi.fn())).rejects.toMatchObject({ kind: 'credentials', message: 'credentials' });
  });
});
