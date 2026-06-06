import { expect, test } from "bun:test";
import {
  buildCandidates,
  dedupeRcProfiles,
  dedupeZulipResults,
  normalizeName,
} from "./candidates";
import type { RcProfile } from "./rc-api";
import type { TopicResult } from "./zulip-api";

const trimConfig = {
  rcBioMaxChars: 500,
  zulipMessageMaxChars: 200,
  zulipMessageMaxCount: 20,
};

test("normalizeName collapses casing and whitespace", () => {
  expect(normalizeName("  Jane   Doe ")).toBe("jane doe");
});

test("buildCandidates merges RC and Zulip evidence for the same person", () => {
  const rcProfiles: RcProfile[] = [
    {
      id: 1,
      name: "Jane Doe",
      slug: "jane-doe",
      bio_rendered: "Rust tooling and compilers",
    },
  ];
  const zulipResults: TopicResult[] = [
    {
      channel: "🧑‍💻 current batches",
      topic: "rust tooling",
      lastActivity: new Date("2026-06-05T12:00:00Z"),
      messages: [
        {
          id: 11,
          sender_full_name: "Jane Doe",
          timestamp: 1_780_660_800,
          content: "Would love to pair on parser internals",
        },
      ],
    },
  ];

  const candidates = buildCandidates({ rcProfiles, zulipResults, trimConfig });
  expect(candidates).toHaveLength(1);
  expect(candidates[0]?.recurseProfileSlug).toBe("jane-doe");
  expect(candidates[0]?.zulipTopics).toHaveLength(1);
  expect(candidates[0]?.evidenceText).toContain("Rust tooling and compilers");
});

test("dedupe helpers collapse repeated RC profiles and Zulip messages", () => {
  const rcProfiles: RcProfile[] = [
    { id: 1, name: "Jane Doe", slug: "jane-doe" },
    { id: 1, name: "Jane Doe", slug: "jane-doe" },
  ];
  const zulipResults: TopicResult[] = [
    {
      channel: "Checkins",
      topic: "rust",
      lastActivity: new Date("2026-06-05T12:00:00Z"),
      messages: [
        {
          id: 11,
          sender_full_name: "Jane Doe",
          timestamp: 1_780_660_800,
          content: "compiler work",
        },
      ],
    },
    {
      channel: "Checkins",
      topic: "rust",
      lastActivity: new Date("2026-06-05T12:00:00Z"),
      messages: [
        {
          id: 11,
          sender_full_name: "Jane Doe",
          timestamp: 1_780_660_800,
          content: "compiler work",
        },
      ],
    },
  ];

  expect(dedupeRcProfiles(rcProfiles)).toHaveLength(1);
  const dedupedTopics = dedupeZulipResults(zulipResults);
  expect(dedupedTopics).toHaveLength(1);
  expect(dedupedTopics[0]?.messages).toHaveLength(1);
});
