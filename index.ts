import { getRecurseData, type RcProfile } from "./utils/rc-api";
import {
  buildCandidates,
  dedupeRcProfiles,
  dedupeZulipResults,
  type CandidateTrimConfig,
} from "./utils/candidates";
import { parseCliConfig } from "./utils/cli-config";
import {
  gatherZulipResults,
  printTopicResults,
  stripMarkdown,
} from "./utils/zulip-search";
import type { TopicResult } from "./utils/zulip-api";
import { recommendPerson, type Recommendation } from "./utils/recommend-person";
import { scoreCandidates } from "./utils/scoring";
import { suggestKeywords } from "./utils/suggest-keywords";

const config = parseCliConfig(process.argv.slice(2));

const pickedKeywords = config.suggestionsEnabled
  ? await gatherKeywordSuggestions(config.query, config.model)
  : [];

const effectiveQueries = [config.query, ...pickedKeywords];

const allRcProfiles: RcProfile[] = [];
const allZulipResults: TopicResult[] = [];

for (const effectiveQuery of effectiveQueries) {
  if (effectiveQueries.length > 1) {
    console.log(`\n─── Results for "${effectiveQuery}" ───`);
  }

  if (config.runRecurse) {
    const data = await getRecurseData(effectiveQuery, config.apiKey);
    const profiles = Array.isArray(data.profiles) ? data.profiles : [];
    console.log(`Recurse Center profiles: ${profiles.length} match(es)`);
    allRcProfiles.push(...profiles);
  }

  if (config.runZulip) {
    const zulipResults = await gatherZulipResults(effectiveQuery, {
      channels: config.channels,
      lookbackDays: config.lookbackDays,
    });
    printTopicResults(effectiveQuery, zulipResults);
    allZulipResults.push(...zulipResults);
  }
}

const rcProfiles = dedupeRcProfiles(allRcProfiles);
const zulipResults = dedupeZulipResults(allZulipResults);
const candidates = buildCandidates({
  rcProfiles,
  zulipResults,
  trimConfig: config.trimConfig,
});

if (candidates.length === 0) {
  console.log("\nNo results to recommend from.");
  process.exit(0);
}

const scoredCandidates = await scoreCandidates({
  query: config.query,
  expandedQueries: pickedKeywords,
  candidates,
  embedModel: config.embedModel,
});

const topCandidates = scoredCandidates.slice(0, config.topCandidates);

await runRecommendation(
  config.query,
  topCandidates,
  config.model,
  rcProfiles,
  zulipResults
);

async function gatherKeywordSuggestions(
  query: string,
  model: string | undefined
): Promise<string[]> {
  let suggestions: string[];
  try {
    suggestions = await suggestKeywords(query, model);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`⚠ Couldn't get keyword suggestions from Ollama: ${message}`);
    console.error(`  (Pass --no-suggest to skip this step.)`);
    return [];
  }

  if (suggestions.length === 0) return [];

  console.log(`\nSuggested related keywords for "${query}":`);
  suggestions.forEach((kw, i) => {
    console.log(`  ${i + 1}) ${kw}`);
  });

  const answer =
    prompt('\nPick one or more to also search (e.g. "1,3", "all", or press Enter to skip):') ?? "";
  return parseSelection(answer, suggestions);
}

function parseSelection(input: string, suggestions: string[]): string[] {
  const trimmedInput = input.trim();
  if (trimmedInput === "") return [];
  if (trimmedInput.toLowerCase() === "all") return [...suggestions];

  const parts = trimmedInput.split(",").map((p) => p.trim()).filter((p) => p.length > 0);
  const looksNumeric = parts.every((p) => /^\d+$/.test(p));
  if (!looksNumeric) {
    console.error(`⚠ Couldn't parse "${trimmedInput}". Skipping suggestions.`);
    return [];
  }

  const picked: string[] = [];
  for (const part of parts) {
    const idx = Number(part) - 1;
    if (idx < 0 || idx >= suggestions.length) {
      console.error(`⚠ Ignoring out-of-range index: ${part}`);
      continue;
    }
    picked.push(suggestions[idx]!);
  }
  return [...new Set(picked)];
}

async function runRecommendation(
  query: string,
  topCandidates: Awaited<ReturnType<typeof scoreCandidates>>,
  model: string | undefined,
  knownRcProfiles: RcProfile[],
  knownZulipResults: TopicResult[]
): Promise<void> {
  let recommendations: Recommendation[];
  try {
    recommendations = await recommendPerson({
      query,
      candidates: topCandidates,
      model,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`⚠ Couldn't generate recommendations: ${message}`);
    return;
  }

  if (recommendations.length === 0) {
    console.log("\nNo recommendations.");
    return;
  }

  console.log(`\n─── Top recommendations for "${query}" ───\n`);
  recommendations.forEach((rec, i) => {
    const scoreLabel =
      typeof rec.score === "number" ? ` [score ${(rec.score * 100).toFixed(0)}]` : "";
    console.log(`${i + 1}. ${rec.name}${scoreLabel} — ${rec.reason}`);
    const profileUrl = buildRecurseProfileUrl(rec.recurseProfileSlug, knownRcProfiles);
    if (profileUrl) console.log(`   Profile: ${profileUrl}`);
    for (const t of rec.zulipTopics ?? []) {
      const topicUrl = buildZulipTopicUrl(t.channel, t.topic, knownZulipResults);
      if (topicUrl) console.log(`   Zulip:   ${topicUrl}`);
    }
    console.log();
  });
}

function buildRecurseProfileUrl(
  slug: string | null | undefined,
  knownProfiles: RcProfile[]
): string | null {
  if (!slug) return null;
  const found = knownProfiles.some((p) => p.slug === slug);
  if (!found) return null;
  return `https://www.recurse.com/directory/${slug}`;
}

function buildZulipTopicUrl(
  channel: string,
  topic: string,
  knownResults: TopicResult[]
): string | null {
  const found = knownResults.some((r) => r.channel === channel && r.topic === topic);
  if (!found) return null;
  const encChannel = encodeURIComponent(channel);
  const encTopic = encodeURIComponent(topic);
  return `https://recurse.zulipchat.com/#narrow/channel/${encChannel}/topic/${encTopic}`;
}

export function trimBioFields(profile: RcProfile, maxChars: number): string {
  const rawBio = [profile.bio_rendered, profile.before_rc_rendered, profile.during_rc_rendered]
    .filter((value): value is string => typeof value === "string" && value.length > 0)
    .join(" ");
  return stripMarkdown(rawBio).slice(0, maxChars);
}

export type { CandidateTrimConfig };
