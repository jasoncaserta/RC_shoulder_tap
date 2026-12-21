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

test("recommendPerson accepts a shortened unique Zulip display name", async () => {
  mock.module("./ollama", () => ({
    chatStructured: async () => ({
      recommendations: [
        {
          name: "TP Wong",
          reason: "Worked on strudel recently",
          score: 0.88,
          recurseProfileSlug: null,
          zulipTopics: [],
        },
      ],
    }),
  }));

  const { recommendPerson: recommendWithSuffix } = await import("./recommend-person");
  const recommendations = await recommendWithSuffix({
    query: "strudel",
    candidates: [
      {
        candidate: {
          name: "TP Wong (he) (SP2'26)",
          normalizedName: "tp wong (he) (sp2'26)",
          recurseProfileSlug: null,
          rcProfile: undefined,
          zulipMessages: [
            {
              sender: "TP Wong (he) (SP2'26)",
              channel: "checkins",
              topic: "TP Wong",
              content: "working on strudel",
              timestamp: 1_780_660_800,
            },
          ],
          zulipTopics: [{ channel: "checkins", topic: "TP Wong" }],
          evidenceText: "working on strudel",
        },
        scores: {
          semanticScore: 0,
          rcMatchScore: 0,
          zulipMatchScore: 1,
          activityScore: 1,
          sourceCoverageScore: 0.5,
          finalScore: 0.65,
        },
      },
    ],
  });

  expect(recommendations).toHaveLength(1);
  expect(recommendations[0]?.name).toBe("TP Wong (he) (SP2'26)");
});
