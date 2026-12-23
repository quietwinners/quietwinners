// A homepage says which accounts a site has, not how many people follow them. The self-hosted
// server once reported every account with 0 followers.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { LocalDataFetcher } from "../dist/sources/freeSources.js";

const HOMEPAGE = `<html><body>
  <a href="https://x.com/acme">X</a>
  <a href="https://www.instagram.com/acme/">Instagram</a>
  <a href="https://www.linkedin.com/company/acme">LinkedIn</a>
</body></html>`;

describe("company accounts on a self-hosted server", () => {
  it("are listed without a follower count nobody read", async () => {
    const fetcher = new LocalDataFetcher({
      fetchOptions: {
        dnsLookup: async () => [{ address: "93.184.216.34", family: 4 }],
        fetchImpl: async () =>
          new Response(HOMEPAGE, { status: 200, headers: { "content-type": "text/html" } }),
      },
    });
    const { items } = await fetcher.collectAuto({ host: "acme.example", domain: "acme.example" }, [
      "social.company_accounts",
    ]);
    const answer = items.find((item) => item.question === "social.company_accounts");
    assert.equal(answer.status, "ok");
    assert.deepEqual(answer.value, [
      { platform: "x", url: "https://x.com/acme" },
      { platform: "instagram", url: "https://www.instagram.com/acme/" },
      { platform: "linkedin", url: "https://www.linkedin.com/company/acme" },
    ]);
  });
});
