import type { PersonCandidate } from "./candidates";
import { cosineSimilarity, embedTexts } from "./embeddings";

export interface CandidateScores {
  semanticScore: number;
  rcMatchScore: number;
  zulipMatchScore: number;
  activityScore: number;
  sourceCoverageScore: number;
  finalScore: number;
}

export interface ScoredCandidate {
  candidate: PersonCandidate;
  scores: CandidateScores;
}

export interface ScoreCandidatesArgs {
  query: string;
  expandedQueries: string[];
  candidates: PersonCandidate[];
  embedModel?: string;
  embedder?: (texts: string[], model?: string) => Promise<number[][]>;
  now?: number;
}

interface ScoreWeights {
  semanticScore: number;
  zulipMatchScore: number;
  rcMatchScore: number;
  sourceCoverageScore: number;
  activityScore: number;
}

const FULL_WEIGHTS = {
  semanticScore: 0.5,
  zulipMatchScore: 0.2,
  rcMatchScore: 0.15,
  sourceCoverageScore: 0.1,
  activityScore: 0.05,
} as const;

const FALLBACK_WEIGHTS = {
  semanticScore: 0,
  zulipMatchScore: 0.4,
  rcMatchScore: 0.3,
  sourceCoverageScore: 0.2,
  activityScore: 0.1,
} as const;

export async function scoreCandidates(args: ScoreCandidatesArgs): Promise<ScoredCandidate[]> {
  const tokens = tokenize([args.query, ...args.expandedQueries].join(" "));
  let semanticScores = new Array(args.candidates.length).fill(0);
  let weights: ScoreWeights = FULL_WEIGHTS;

  try {
    const embeddings = await (args.embedder ?? embedTexts)(
      [args.query, ...args.candidates.map((candidate) => candidate.evidenceText)],
      args.embedModel
    );
    const queryEmbedding = embeddings[0];
    if (!queryEmbedding) {
      throw new Error("Missing query embedding");
    }
    semanticScores = args.candidates.map((_, index) => {
      const candidateEmbedding = embeddings[index + 1];
      return candidateEmbedding ? cosineSimilarity(queryEmbedding, candidateEmbedding) : 0;
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`⚠ Couldn't generate embeddings from Ollama: ${message}`);
    console.error("  Falling back to lexical-only scoring.");
    weights = FALLBACK_WEIGHTS;
  }

  const now = args.now ?? Date.now();
  return args.candidates
    .map((candidate, index) => {
      const rcText = candidate.rcProfile?.bio ?? "";
      const zulipText = [
        ...candidate.zulipTopics.map((topic) => `${topic.channel} ${topic.topic}`),
        ...candidate.zulipMessages.map((message) => message.content),
      ].join(" ");

      const scores: CandidateScores = {
        semanticScore: clamp(semanticScores[index] ?? 0),
        rcMatchScore: lexicalOverlap(tokens, tokenize(rcText)),
        zulipMatchScore: lexicalOverlap(tokens, tokenize(zulipText)),
        activityScore: computeActivityScore(candidate, now),
        sourceCoverageScore: computeSourceCoverage(candidate),
        finalScore: 0,
      };

      scores.finalScore = clamp(
        scores.semanticScore * weights.semanticScore +
          scores.zulipMatchScore * weights.zulipMatchScore +
          scores.rcMatchScore * weights.rcMatchScore +
          scores.sourceCoverageScore * weights.sourceCoverageScore +
          scores.activityScore * weights.activityScore
      );

      return { candidate, scores };
    })
    .sort((left, right) => right.scores.finalScore - left.scores.finalScore);
}

function tokenize(input: string): string[] {
  return input
    .toLowerCase()
    .split(/[^a-z0-9]+/i)
    .map((token) => token.trim())
    .filter((token) => token.length >= 2);
}

function lexicalOverlap(queryTokens: string[], candidateTokens: string[]): number {
  if (queryTokens.length === 0 || candidateTokens.length === 0) return 0;
  const candidateSet = new Set(candidateTokens);
  let matches = 0;
  for (const token of new Set(queryTokens)) {
    if (candidateSet.has(token)) {
      matches += 1;
    }
  }
  return matches / new Set(queryTokens).size;
}

function computeSourceCoverage(candidate: PersonCandidate): number {
  const hasRc = Boolean(candidate.rcProfile?.bio);
  const hasZulip = candidate.zulipMessages.length > 0 || candidate.zulipTopics.length > 0;
  if (hasRc && hasZulip) return 1;
  if (hasRc || hasZulip) return 0.5;
  return 0;
}

function computeActivityScore(candidate: PersonCandidate, now: number): number {
  if (candidate.zulipMessages.length === 0) return 0;
  const latestTimestamp = candidate.zulipMessages[0]?.timestamp;
  const latestAgeDays =
    typeof latestTimestamp === "number" ? (now - latestTimestamp * 1000) / 86_400_000 : 30;
  const recencyScore = clamp(1 - latestAgeDays / 30);
  const volumeScore = clamp(candidate.zulipMessages.length / 5);
  return clamp(recencyScore * 0.7 + volumeScore * 0.3);
}

function clamp(value: number): number {
  if (Number.isNaN(value) || !Number.isFinite(value)) return 0;
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}
