import { expect, test } from "bun:test";
import { parseCliConfig } from "./cli-config";

test("parseCliConfig parses new matcher flags", () => {
  process.env.RC_API_KEY = "test-key";

  const config = parseCliConfig([
    "--recurse",
    "--embed-model",
    "nomic-embed-text",
    "--lookback-days",
    "45",
    "--channels",
    "Checkins,👋 welcome!",
    "--top-candidates",
    "12",
    "rust",
    "compiler",
  ]);

  expect(config.query).toBe("rust compiler");
  expect(config.lookbackDays).toBe(45);
  expect(config.topCandidates).toBe(12);
  expect(config.channels).toEqual(["Checkins", "👋 welcome!"]);
  expect(config.embedModel).toBe("nomic-embed-text");
});
