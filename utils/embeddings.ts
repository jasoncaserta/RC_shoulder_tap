import ollama from "ollama";

const DEFAULT_EMBED_MODEL = "nomic-embed-text";

export function resolveEmbedModel(model?: string): string {
  return model ?? process.env.OLLAMA_EMBED_MODEL ?? DEFAULT_EMBED_MODEL;
}

export async function embedTexts(texts: string[], model?: string): Promise<number[][]> {
  if (texts.length === 0) return [];
  const response = await ollama.embed({
    model: resolveEmbedModel(model),
    input: texts,
    truncate: true,
  });
  return response.embeddings;
}

export function cosineSimilarity(left: number[], right: number[]): number {
  if (left.length === 0 || right.length === 0 || left.length !== right.length) return 0;

  let dot = 0;
  let leftMagnitude = 0;
  let rightMagnitude = 0;

  for (let i = 0; i < left.length; i += 1) {
    dot += left[i]! * right[i]!;
    leftMagnitude += left[i]! * left[i]!;
    rightMagnitude += right[i]! * right[i]!;
  }

  if (leftMagnitude === 0 || rightMagnitude === 0) return 0;
  return dot / (Math.sqrt(leftMagnitude) * Math.sqrt(rightMagnitude));
}
