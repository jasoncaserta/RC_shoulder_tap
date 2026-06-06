import { expect, mock, test } from "bun:test";

mock.module("./ollama", () => ({
  chatStructured: async () => ({
    recommendations: [
      {
        name: "Jane Doe",
        reason: "Strong Rust overlap",
        score: 0.91,
        recurseProfileSlug: "jane-doe",
        zulipTopics: [{ channel: "Checkins", topic: "rust" }],
      },
      {
        name: "Invented Person",
        reason: "Should be filtered",
        score: 0.99,
        recurseProfileSlug: "fake",
        zulipTopics: [{ channel: "Fake", topic: "nope" }],
      },
    ],
  }),
}));

const { recommendPerson } = await import("./recommend-person");

test("recommendPerson filters invented names and preserves valid evidence only", async () => {
  const recommendations = await recommendPerson({
    query: "rust compiler",
    candidates: [
      {
        candidate: {
          name: "Jane Doe",
          normalizedName: "jane doe",
          recurseProfileSlug: "jane-doe",
          rcProfile: { id: 1, slug: "jane-doe", bio: "Rust tooling" },
          zulipMessages: [
            {
              sender: "Jane Doe",
              channel: "Checkins",
              topic: "rust",
              content: "Compiler work",
              timestamp: 1_780_660_800,
            },
          ],
          zulipTopics: [{ channel: "Checkins", topic: "rust" }],
          evidenceText: "Rust tooling\nMessages: Compiler work",
        },
        scores: {
          semanticScore: 0.8,
          rcMatchScore: 0.8,
          zulipMatchScore: 0.8,
          activityScore: 0.5,
          sourceCoverageScore: 1,
          finalScore: 0.82,
        },
      },
    ],
  });

  expect(recommendations).toHaveLength(1);
  expect(recommendations[0]?.name).toBe("Jane Doe");
  expect(recommendations[0]?.zulipTopics).toEqual([{ channel: "Checkins", topic: "rust" }]);
});
