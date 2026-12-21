import { chatStructured } from "./ollama";
import type { ScoredCandidate } from "./scoring";

export interface Recommendation {
  name: string;
  reason: string;
  score?: number;
  recurseProfileSlug?: string | null;
  zulipTopics?: Array<{ channel: string; topic: string }>;
}

const RECOMMENDATION_SCHEMA = {
  type: "object",
  properties: {
    recommendations: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          reason: { type: "string" },
          score: { type: "number" },
          recurseProfileSlug: { type: ["string", "null"] },
          zulipTopics: {
            type: "array",
            items: {
              type: "object",
              properties: {
                channel: { type: "string" },
                topic: { type: "string" },
              },
              required: ["channel", "topic"],
            },
          },
        },
        required: ["name", "reason"],
      },
    },
  },
  required: ["recommendations"],
} as const;

export async function recommendPerson(args: {
  query: string;
  candidates: ScoredCandidate[];
  model?: string;
}): Promise<Recommendation[]> {
  if (args.candidates.length === 0) return [];

  const prompt = buildPrompt(args.query, args.candidates);

  const response = await chatStructured<{ recommendations: Recommendation[] }>({
    prompt,
    schema: RECOMMENDATION_SCHEMA as unknown as Record<string, unknown>,
    model: args.model,
  });

  return validateRecommendations(response.recommendations ?? [], args.candidates).slice(0, 3);
}

function buildPrompt(query: string, candidates: ScoredCandidate[]): string {
  const candidateBlock = candidates
    .map(({ candidate, scores }) => {
      const topicLines =
        candidate.zulipTopics.length === 0
          ? "    (none)"
          : candidate.zulipTopics
              .map((topic) => `    - ${topic.channel} / ${topic.topic}`)
              .join("\n");
      const messageLines =
        candidate.zulipMessages.length === 0
          ? "    (none)"
          : candidate.zulipMessages
              .slice(0, 3)
              .map((message) => `    - ${message.topic}: ${message.content}`)
              .join("\n");

      return [
        `- name: ${candidate.name}`,
        `  preScore: ${scores.finalScore.toFixed(3)}`,
        `  recurseProfileSlug: ${candidate.recurseProfileSlug ?? "null"}`,
        `  rcBio: ${candidate.rcProfile?.bio || "(none)"}`,
        `  zulipTopics:`,
        topicLines,
        `  zulipMessages:`,
        messageLines,
      ].join("\n");
    })
    .join("\n");

  return [
    `You are helping a Recurse Center participant find the best people to reach out to about a topic they care about.`,
    `The user's query was: "${query}"`,
    ``,
    `Each candidate below already has a deterministic preScore based on lexical overlap, semantic similarity, recency, and source coverage.`,
    `Prefer candidates with support from both RC profile data and recent Zulip activity when the evidence is strong.`,
    `Explain shared-interest fit, not just keyword overlap.`,
    ``,
    `Candidates:`,
    candidateBlock,
    ``,
    `Return the TOP 3 people most worth reaching out to.`,
    `For each person, return:`,
    `- name: exact candidate name from the input`,
    `- reason: one short line (max ~25 words)`,
    `- score: a number from 0 to 1 reflecting confidence`,
    `- recurseProfileSlug: the exact slug from the input, or null`,
    `- zulipTopics: only (channel, topic) pairs that appeared in that candidate's input data`,
    ``,
    `Do NOT invent names, slugs, channels, or topics.`,
    `Return ONLY a JSON object matching the provided schema.`,
  ].join("\n");
}

function validateRecommendations(
  recommendations: Recommendation[],
  candidates: ScoredCandidate[]
): Recommendation[] {
  const candidateByExactName = new Map(
    candidates.map((candidate) => [candidate.candidate.name.toLowerCase(), candidate])
  );
  const candidatesByLooseName = new Map<string, ScoredCandidate[]>();

  for (const candidate of candidates) {
    const looseName = normalizeLooseName(candidate.candidate.name);
    const bucket = candidatesByLooseName.get(looseName) ?? [];
    bucket.push(candidate);
    candidatesByLooseName.set(looseName, bucket);
  }

  const validated: Recommendation[] = [];
  for (const recommendation of recommendations) {
    const source = resolveCandidateByRecommendationName(
      recommendation.name,
      candidateByExactName,
      candidatesByLooseName
    );
    if (!source) continue;

    const allowedTopics = new Set(
      source.candidate.zulipTopics.map((topic) => `${topic.channel}::${topic.topic}`)
    );
    const filteredTopics =
      recommendation.zulipTopics?.filter((topic) =>
        allowedTopics.has(`${topic.channel}::${topic.topic}`)
      ) ?? [];

    const validSlug =
      recommendation.recurseProfileSlug &&
      recommendation.recurseProfileSlug === source.candidate.recurseProfileSlug
        ? recommendation.recurseProfileSlug
        : source.candidate.recurseProfileSlug;

    validated.push({
      name: source.candidate.name,
      reason: recommendation.reason,
      score:
        typeof recommendation.score === "number"
          ? Math.max(0, Math.min(1, recommendation.score))
          : source.scores.finalScore,
      recurseProfileSlug: validSlug,
      zulipTopics: filteredTopics,
    });
  }

  return validated;
}

function resolveCandidateByRecommendationName(
  rawName: string,
  candidateByExactName: Map<string, ScoredCandidate>,
  candidatesByLooseName: Map<string, ScoredCandidate[]>
): ScoredCandidate | undefined {
  const exact = candidateByExactName.get(rawName.toLowerCase());
  if (exact) return exact;

  const looseMatches = candidatesByLooseName.get(normalizeLooseName(rawName)) ?? [];
  if (looseMatches.length === 1) {
    return looseMatches[0];
  }

  return undefined;
}

function normalizeLooseName(name: string): string {
  return name
    .replace(/\([^)]*\)/g, " ")
    .replace(/[@,]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}
