# RC Shoulder Tap

Search Zulip for Recursers to connect with. Queries the **Welcome**, **Current batches**, and **Checkins** channels for topics matching your search term, returning only conversations active in the last 7 days.

## Setup

1. Install dependencies:
   ```bash
   bun install
   ```

2. Create a `.env` file with your Zulip API key:
   ```bash
   cp .env.example .env
   ```
   Then edit `.env` and fill in your credentials. You can find your API key at **Settings → Your account → API key** in Zulip.

## Usage

```bash
bun index.ts <query>
```

**Examples:**
```bash
bun index.ts "machine learning"
bun index.ts "pair programming"
bun index.ts rust
```

**Sample output:**
```
Searching for "rust" in Zulip (last 7 days)…

=== Welcome ===

Topic: "learning Rust this batch"  (last active: 2h ago, 3 messages)
  [Alice]  "Anyone else working through the Rust book? Happy to pair!"
  [Bob]    "Yes! I'm on chapter 10 — lifetimes are melting my brain."
  [Alice]  "Let's find time this week"

=== Checkins ===

Topic: "rust + wasm project"  (last active: 1d ago, 1 message)
  [Charlie]  "Day 12: got my Rust WASM module talking to the browser…"
```
