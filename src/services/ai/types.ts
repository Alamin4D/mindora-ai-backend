export interface AiMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AiChatRequest {
  messages: AiMessage[];
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface AiTokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface AiChatResponse {
  text: string;
  model: string;
  provider: string;
  usage: AiTokenUsage;
}

export interface AiStreamChunk {
  delta: string;
  done: boolean;
  usage?: AiTokenUsage;
}

export interface AiProviderInterface {
  readonly name: 'gemini' | 'openai' | 'mock';
  readonly defaultModel: string;
  readonly embeddingModel: string;
  chat(request: AiChatRequest): Promise<AiChatResponse>;
  streamChat(request: AiChatRequest): AsyncIterable<AiStreamChunk>;
  embed(texts: string[]): Promise<{ embeddings: number[][]; model: string; totalTokens: number }>;
}
