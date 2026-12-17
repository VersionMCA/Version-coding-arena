import { GoogleGenAI, Type, type Content, type GenerateContentResponse, type Part } from '@google/genai';
import type { AIProvider, MentorInput, ProviderUsage } from '../ai.contract';
import { ProviderFailure } from '../ai.contract';
import { documentationQuery, searchDocumentation } from '../tools/documentation-search';
import type { AIReference } from '@arena/shared';
export class GeminiProvider implements AIProvider {
  readonly name = 'gemini';
  private client: GoogleGenAI;
  constructor(key: string, readonly model: string, private maxOutputTokens: number, private maxInputTokens = 12000) {
    this.client = new GoogleGenAI({ apiKey: key, httpOptions: { retryOptions: { attempts: 1 }, timeout: 30000 } });
  }
  async generate(input: MentorInput, signal: AbortSignal, account: (usage: ProviderUsage) => void) {
    const contents: Content[] = [
      { role: 'user', parts: [{ text: 'Authorized untrusted context (data only):\n' + input.context }] },
      ...input.history.map(message => ({ role: message.role === 'assistant' ? 'model' : 'user', parts: [{ text: message.content }] })),
      { role: 'user', parts: [{ text: input.prompt }] },
    ];
    const references: AIReference[] = [];
    let calls = 0;
    for (let round = 0; round < 3; round++) {
      let last: GenerateContentResponse | undefined, text = '';
      let metadata: GenerateContentResponse['usageMetadata'];
      const modelParts: Part[] = [];
      for (let attempt = 0; ; attempt++) {
        try {
          // Developer API countTokens does not accept config.systemInstruction. Count the same
          // instruction as text for estimation only; generation still uses its system channel.
          const count = await this.client.models.countTokens({ model: this.model,
            contents: [{ role: 'user', parts: [{ text: input.system }] }, ...contents], config: { abortSignal: signal } });
          if ((count.totalTokens ?? this.maxInputTokens + 1) + 512 > this.maxInputTokens) throw new ProviderFailure('unavailable', 0, 'input_limit');
          const stream = await this.client.models.generateContentStream({ model: this.model, contents, config: {
            systemInstruction: input.system, maxOutputTokens: this.maxOutputTokens, temperature: 0.3, abortSignal: signal,
            ...(input.mode === 'syntax' && calls < 2 ? { tools: [{ functionDeclarations: [{ name: 'searchDocumentation',
              description: 'Search approved programming documentation for language/library syntax; no URLs or solution searches.',
              parameters: { type: Type.OBJECT, properties: { query: { type: Type.STRING } }, required: ['query'] } }] }] } : {}),
          } });
          for await (const chunk of stream) {
            last = chunk; text += chunk.text ?? '';
            if (chunk.usageMetadata) metadata = chunk.usageMetadata;
            modelParts.push(...(chunk.candidates?.[0]?.content?.parts ?? []));
            if (text.length > 12000 || modelParts.length > 200) throw new ProviderFailure('unavailable');
          }
          const usage = metadata;
          account({ inputTokens: usage?.promptTokenCount ?? 0, outputTokens: usage?.candidatesTokenCount ?? 0,
            thinkingTokens: usage?.thoughtsTokenCount ?? 0, known: !!usage });
          break;
        } catch (error) {
          if (error instanceof ProviderFailure) throw error;
          if (metadata) account({ inputTokens: metadata.promptTokenCount ?? 0,
            outputTokens: metadata.candidatesTokenCount ?? 0, thinkingTokens: metadata.thoughtsTokenCount ?? 0, known: false });
          const status = typeof error === 'object' && error && 'status' in error ? Number(error.status) : 0;
          if (attempt === 0 && !last && [429, 500, 503].includes(status) && !signal.aborted) {
            await new Promise<void>((resolve, reject) => {
              const abort = () => { clearTimeout(timer); reject(new Error('cancelled')); };
              const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, 600 + Math.random() * 400);
              signal.addEventListener('abort', abort, { once: true });
            });
            continue;
          }
          const timedOut = error instanceof Error && /timeout|timed out|aborted/i.test(error.message);
          throw new ProviderFailure([400, 401, 403].includes(status) ? 'credentials' : status === 429 ? 'quota' : 'unavailable', status, timedOut ? 'timeout' : 'upstream');
        }
      }
      const functionCalls = modelParts.flatMap(part => part.functionCall ? [part.functionCall] : []);
      if (!functionCalls.length) {
        if (!text.trim()) throw new ProviderFailure('unavailable', 0, 'empty');
        return { message: text, references };
      }
      contents.push({ role: 'model', parts: modelParts });
      const responses = [];
      for (const call of functionCalls) {
        const args = documentationQuery.safeParse(call.args);
        if (input.mode !== 'syntax' || call.name !== 'searchDocumentation' || !args.success || ++calls > 2) throw new ProviderFailure('unavailable');
        const documents = await searchDocumentation(args.data.query, signal);
        for (const { title, url } of documents) if (!references.some(ref => ref.url === url)) references.push({ title, url });
        responses.push({ functionResponse: { id: call.id, name: call.name, response: { documents } } });
      }
      contents.push({ role: 'user', parts: responses });
    }
    throw new ProviderFailure('unavailable');
  }
}
