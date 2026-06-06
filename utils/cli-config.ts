import { parseArgs } from "util";

export interface TrimConfig {
  rcBioMaxChars: number;
  zulipMessageMaxChars: number;
  zulipMessageMaxCount: number;
}

export const TRIM_PRESETS: Record<string, TrimConfig> = {
  small: { rcBioMaxChars: 300, zulipMessageMaxChars: 200, zulipMessageMaxCount: 50 },
  medium: { rcBioMaxChars: 800, zulipMessageMaxChars: 400, zulipMessageMaxCount: 100 },
  large: { rcBioMaxChars: 2000, zulipMessageMaxChars: 800, zulipMessageMaxCount: 200 },
};

export interface CliConfig {
  apiKey: string;
  channels?: string[];
  embedModel?: string;
  lookbackDays: number;
  model?: string;
  query: string;
  runRecurse: boolean;
  runZulip: boolean;
  suggestionsEnabled: boolean;
  topCandidates: number;
  trimConfig: TrimConfig;
}

export function parseCliConfig(argv: string[]): CliConfig {
  const { values, positionals } = parseArgs({
    args: argv,
    options: {
      recurse: { type: "boolean" },
      zulip: { type: "boolean" },
      "no-suggest": { type: "boolean" },
      model: { type: "string" },
      "embed-model": { type: "string" },
      "lookback-days": { type: "string" },
      channels: { type: "string" },
      "top-candidates": { type: "string" },
      context: { type: "string" },
    },
    strict: true,
    allowPositionals: true,
  });

  const query = positionals.join(" ").trim();
  if (!query) {
    printUsage();
    process.exit(1);
  }

  const runRecurse = values.recurse || (!values.recurse && !values.zulip);
  const runZulip = values.zulip || (!values.recurse && !values.zulip);
  const suggestionsEnabled = !values["no-suggest"];
  const apiKey = process.env.RC_API_KEY;
  if (runRecurse && !apiKey) {
    console.error("RC_API_KEY is not set in .env");
    process.exit(1);
  }

  const lookbackDays = parsePositiveInt(values["lookback-days"], 30, "--lookback-days");
  const topCandidates = parsePositiveInt(values["top-candidates"], 20, "--top-candidates");
  const trimConfig = resolveTrimConfig(values.context);
  const channels = parseChannels(values.channels);

  return {
    apiKey: apiKey ?? "",
    channels,
    embedModel: values["embed-model"] ?? process.env.OLLAMA_EMBED_MODEL,
    lookbackDays,
    model: values.model,
    query,
    runRecurse,
    runZulip,
    suggestionsEnabled,
    topCandidates,
    trimConfig,
  };
}

function parsePositiveInt(raw: string | undefined, fallback: number, flag: string): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value <= 0) {
    console.error(`Invalid value for ${flag}: ${raw}`);
    printUsage();
    process.exit(1);
  }
  return value;
}

function parseChannels(raw: string | undefined): string[] | undefined {
  if (!raw) return undefined;
  const channels = raw.split(",").map((value) => value.trim()).filter(Boolean);
  return channels.length > 0 ? channels : undefined;
}

function resolveTrimConfig(contextFlag: string | undefined): TrimConfig {
  const key = contextFlag ?? "small";
  const preset = TRIM_PRESETS[key];
  if (!preset) {
    console.error(`⚠ Unknown --context value "${key}". Use small, medium, or large.`);
    process.exit(1);
  }
  return preset;
}

function printUsage(): void {
  console.error("Usage:");
  console.error(
    "  bun index.ts [--recurse] [--zulip] [--no-suggest] [--model <name>] [--embed-model <name>] [--lookback-days <n>] [--channels <csv>] [--top-candidates <n>] [--context small|medium|large] <search query>"
  );
}
