import type { TrimConfig } from "./cli-config";
import type { RcProfile } from "./rc-api";
import type { TopicResult } from "./zulip-api";
import { stripMarkdown } from "./zulip-search";

export interface CandidateTrimConfig extends TrimConfig {}

export interface CandidateRcProfile {
  id: number;
  slug: string;
  bio: string;
}

export interface CandidateZulipMessage {
  sender: string;
  channel: string;
  topic: string;
  content: string;
  timestamp?: number;
}

export interface CandidateZulipTopic {
  channel: string;
  topic: string;
}

export interface PersonCandidate {
  name: string;
  normalizedName: string;
  recurseProfileSlug?: string | null;
  rcProfile?: CandidateRcProfile;
  zulipMessages: CandidateZulipMessage[];
  zulipTopics: CandidateZulipTopic[];
  evidenceText: string;
}

const MAX_EVIDENCE_SNIPPETS = 5;

export function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

export function dedupeRcProfiles(profiles: RcProfile[]): RcProfile[] {
  const byKey = new Map<string, RcProfile>();
  for (const profile of profiles) {
    const key = profile.slug || `${profile.id}:${normalizeName(profile.name)}`;
    if (!byKey.has(key)) {
      byKey.set(key, profile);
    }
  }
  return [...byKey.values()];
}

export function dedupeZulipResults(results: TopicResult[]): TopicResult[] {
  const byTopic = new Map<string, TopicResult>();

  for (const result of results) {
    const key = `${result.channel}::${result.topic}`;
    const existing = byTopic.get(key);
    if (!existing) {
      byTopic.set(key, {
        channel: result.channel,
        topic: result.topic,
        lastActivity: result.lastActivity,
        messages: [...result.messages],
      });
      continue;
    }

    const messageById = new Map(existing.messages.map((message) => [message.id, message]));
    for (const message of result.messages) {
      messageById.set(message.id, message);
    }
    const messages = [...messageById.values()].sort((a, b) => a.timestamp - b.timestamp);
    byTopic.set(key, {
      channel: result.channel,
      topic: result.topic,
      lastActivity:
        existing.lastActivity.getTime() > result.lastActivity.getTime()
          ? existing.lastActivity
          : result.lastActivity,
      messages,
    });
  }

  return [...byTopic.values()].sort((a, b) => b.lastActivity.getTime() - a.lastActivity.getTime());
}

export function buildCandidates(args: {
  rcProfiles: RcProfile[];
  zulipResults: TopicResult[];
  trimConfig: CandidateTrimConfig;
}): PersonCandidate[] {
  const byName = new Map<string, PersonCandidate>();

  for (const profile of args.rcProfiles) {
    const normalizedName = normalizeName(profile.name);
    const candidate = byName.get(normalizedName) ?? createEmptyCandidate(profile.name, normalizedName);
    const bio = buildRcBio(profile, args.trimConfig.rcBioMaxChars);
    candidate.recurseProfileSlug = profile.slug;
    candidate.rcProfile = {
      id: profile.id,
      slug: profile.slug,
      bio,
    };
    byName.set(normalizedName, candidate);
  }

  for (const result of args.zulipResults) {
    for (const message of result.messages) {
      const normalizedName = normalizeName(message.sender_full_name);
      const candidate =
        byName.get(normalizedName) ??
        createEmptyCandidate(message.sender_full_name, normalizedName);

      if (!candidate.zulipTopics.some((topic) => topic.channel === result.channel && topic.topic === result.topic)) {
        candidate.zulipTopics.push({ channel: result.channel, topic: result.topic });
      }

      if (!candidate.zulipMessages.some((entry) => entry.channel === result.channel && entry.topic === result.topic && entry.content === message.content && entry.timestamp === message.timestamp)) {
        candidate.zulipMessages.push({
          sender: message.sender_full_name,
          channel: result.channel,
          topic: result.topic,
          content: stripMarkdown(message.content).slice(0, args.trimConfig.zulipMessageMaxChars),
          timestamp: message.timestamp,
        });
      }

      byName.set(normalizedName, candidate);
    }
  }

  const candidates = [...byName.values()];
  for (const candidate of candidates) {
    candidate.zulipMessages.sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0));
    candidate.evidenceText = buildEvidenceText(candidate, args.trimConfig.zulipMessageMaxCount);
  }

  return candidates.filter((candidate) => candidate.evidenceText.length > 0);
}

function createEmptyCandidate(name: string, normalizedName: string): PersonCandidate {
  return {
    name,
    normalizedName,
    recurseProfileSlug: null,
    rcProfile: undefined,
    zulipMessages: [],
    zulipTopics: [],
    evidenceText: "",
  };
}

function buildRcBio(profile: RcProfile, maxChars: number): string {
  const rawBio = [profile.bio_rendered, profile.before_rc_rendered, profile.during_rc_rendered]
    .filter((value): value is string => typeof value === "string" && value.length > 0)
    .join(" ");
  return stripMarkdown(rawBio).slice(0, maxChars);
}

function buildEvidenceText(candidate: PersonCandidate, maxMessages: number): string {
  const parts: string[] = [];
  if (candidate.rcProfile?.bio) {
    parts.push(candidate.rcProfile.bio);
  }

  const distinctTopics = [...new Set(candidate.zulipTopics.map((topic) => `${topic.channel}: ${topic.topic}`))];
  if (distinctTopics.length > 0) {
    parts.push(`Topics: ${distinctTopics.join(" | ")}`);
  }

  const snippets: string[] = [];
  for (const message of candidate.zulipMessages) {
    const snippet = `${message.topic}: ${message.content}`;
    if (!snippets.includes(snippet)) {
      snippets.push(snippet);
    }
    if (snippets.length >= Math.min(MAX_EVIDENCE_SNIPPETS, maxMessages)) break;
  }
  if (snippets.length > 0) {
    parts.push(`Messages: ${snippets.join(" | ")}`);
  }

  return parts.join("\n");
}
