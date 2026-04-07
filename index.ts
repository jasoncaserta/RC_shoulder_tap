import { searchTopics, type TopicResult } from "./zulip";

const query = process.argv.slice(2).join(" ").trim();

if (!query) {
  console.error("Usage: bun index.ts <search query>");
  console.error("Example: bun index.ts machine learning");
  process.exit(1);
}

function formatRelativeTime(date: Date): string {
  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.floor(diffMs / 60_000);

  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  return `${Math.floor(diffHours / 24)}d ago`;
}

function stripMarkdown(text: string): string {
  return text
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/`(.*?)`/g, "$1")
    .replace(/\[(.*?)\]\(.*?\)/g, "$1")
    .replace(/^#+\s+/gm, "")
    .replace(/\n+/g, " ")
    .trim();
}

function printResults(results: TopicResult[]): void {
  if (results.length === 0) {
    console.log(`No results found for "${query}" in the last 7 days.`);
    return;
  }

  const byChannel = new Map<string, TopicResult[]>();
  for (const r of results) {
    const bucket = byChannel.get(r.channel) ?? [];
    bucket.push(r);
    byChannel.set(r.channel, bucket);
  }

  for (const [channel, topics] of byChannel) {
    console.log(`\n=== ${channel} ===`);

    for (const { topic, lastActivity, messages } of topics) {
      const relTime = formatRelativeTime(lastActivity);
      console.log(`\nTopic: "${topic}"  (last active: ${relTime}, ${messages.length} message${messages.length === 1 ? "" : "s"})`);

      for (const msg of messages) {
        const name = msg.sender_full_name;
        const text = stripMarkdown(msg.content).slice(0, 120);
        const ellipsis = msg.content.length > 120 ? "…" : "";
        console.log(`  [${name}]  "${text}${ellipsis}"`);
      }
    }
  }

  console.log();
}

console.log(`Searching for "${query}" in Zulip (last 7 days)…`);

searchTopics(query)
  .then(printResults)
  .catch((err) => {
    console.error("Error:", err.message);
    process.exit(1);
  });
