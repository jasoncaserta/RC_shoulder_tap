export interface RcProfile {
  id: number;
  name: string;
  slug: string;
  bio_rendered?: string | null;
  before_rc_rendered?: string | null;
  during_rc_rendered?: string | null;
}

export interface RcSearchResponse {
  profiles: RcProfile[];
}

export async function getRecurseData(
  searchTerm: string,
  rcApiKey: string
): Promise<RcSearchResponse> {
  const recurseApiUrl = new URL("https://www.recurse.com/api/v1/profiles");
  recurseApiUrl.searchParams.set("scope", "current");
  recurseApiUrl.searchParams.set("limit", "10");
  recurseApiUrl.searchParams.set("query", searchTerm);

  const response = await fetch(recurseApiUrl.href, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${rcApiKey}`,
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`RC API error ${response.status}: ${await response.text()}`);
  }

  return (await response.json()) as RcSearchResponse;
}
