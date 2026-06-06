import { expect, test } from "bun:test";
import { scoreCandidates } from "./scoring";
import type { PersonCandidate } from "./candidates";

const candidates: PersonCandidate[] = [
  {
    name: "Jane Doe",
    normalizedName: "jane doe",
    recurseProfileSlug: "jane-doe",
    rcProfile: { id: 1, slug: "jane-doe", bio: "Rust compiler tooling and parsers" },
    zulipMessages: [
      {
        sender: "Jane Doe",
        channel: "Checkins",
        topic: "rust",
        content: "Compiler work and parser internals",
        timestamp: 1_780_660_800,
      },
    ],
    zulipTopics: [{ channel: "Checkins", topic: "rust" }],
    evidenceText: "Rust compiler tooling and parsers. Compiler work and parser internals.",
  },
  {
    name: "Sam Smith",
    normalizedName: "sam smith",
    recurseProfileSlug: "sam-smith",
    rcProfile: { id: 2, slug: "sam-smith", bio: "Creative coding and music" },
    zulipMessages: [],
    zulipTopics: [],
    evidenceText: "Creative coding and music.",
  },
];

test("scoreCandidates prefers semantically and lexically aligned candidates", async () => {
  const scored = await scoreCandidates({
    query: "rust compiler",
    expandedQueries: ["parsers"],
    candidates,
    embedder: async () => [
      [1, 0],
      [0.95, 0.05],
      [0.1, 0.9],
    ],
    now: new Date("2026-06-06T12:00:00Z").getTime(),
  });

  expect(scored[0]?.candidate.name).toBe("Jane Doe");
  expect(scored[0]!.scores.finalScore).toBeGreaterThan(scored[1]!.scores.finalScore);
});

test("scoreCandidates falls back to lexical-only scoring when embeddings fail", async () => {
  const scored = await scoreCandidates({
    query: "rust compiler",
    expandedQueries: [],
    candidates,
    embedder: async () => {
      throw new Error("missing embedding model");
    },
    now: new Date("2026-06-06T12:00:00Z").getTime(),
  });

  expect(scored[0]?.candidate.name).toBe("Jane Doe");
  expect(scored[0]!.scores.semanticScore).toBe(0);
});
