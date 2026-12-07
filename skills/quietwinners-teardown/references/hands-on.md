# Hands-On Test (`hands_on`)

**Every evidence `quote` must keep the exact original language of the source page—never translate quotes.** Write finding statements and sub-item answers in English by default.

This unit covers two browser-testing questions: `hands_on.core_flow` and `hands_on.barriers`. Standard plans (`full`, `how-long-to-build`, `how-it-converts`) schedule both at `@deep` when the host agent has browser access (`host.browser: true`), though the registry schema also permits `@quick` if ever scheduled. **If the host has no browser (`host.browser: false`), `plan_teardown` excludes both questions automatically and marks them not tested—skip this file entirely.** Act in your browser as one primary target user attempting one core workflow end to end to reach a first usable result. Record your walkthrough as structured text using `evidence[].kind: "observation"` (with `url` and `steps` describing actions taken, pages visited, and what appeared on screen). **Do not upload local host screenshots**: for *public* pages that merit an image in the final report, submit the page URL with `screenshot: true` so the server captures it; post-login observations are stored without server page re-verification and labeled as host hands-on observations. **Do not use throwaway/burner emails or another person's account.**

## Shared acceptance rules

- `@quick`: `level: "quick"`, main question answered, at least one evidence ID.
- `@deep`: `level: "deep"`, every registry sub-item ID included in `sub_items`, each with `answer` and at least one `evidence` ID.
- `not_found`: requires `search_scope` (`source_types` covering all required sources, plus `queries` if applicable).
- `not_applicable`: requires `reason` (e.g., no access barriers encountered).
- `uncertain` or `claim_type: "estimated"`: requires `derivation` explaining the reasoning.
- `value`: must match the registry schema (fields, enums); invalid shapes fail with `INVALID_ARGUMENTS`.
- Rejection cap: after 3 rejections for one question in a plan (`QUESTION_REJECTION_LIMIT`), the server only accepts `uncertain` or `not_found`.

## hands_on.core_flow

- **What to answer**: Choose one main target user role and typical task, run that core flow in a browser, record the exact steps taken, URLs visited, and what was observed, and report whether a first usable result was achieved (scheduled at `@deep` in standard plans). `value` is `text`. Deep `sub_items`:
  - `role_task` — the target user role and task chosen, and why.
  - `steps` — concrete steps taken, URLs visited, and what appeared on screen (including onboarding, free quotas, and paywall triggers).
  - `first_result` — whether a first usable result was reached (and what the output looked like, or exactly where it stopped).
- **How to research**:
  1. Read `audience.job` and `product.core` (required prerequisites) from `get_site_dossier` first.
  2. Pick **one** primary target persona and their most typical core task. Treat this persona explicitly as a research hypothesis—never present your test as real customer feedback.
  3. Prepare realistic, representative test input (clean synthetic data, never private user data) and define upfront what counts as a "first usable result" (for example, downloading a formatted PDF invoice, generating a runnable export, or publishing a working preview).
  4. Run **one** core flow by default. If the first attempt fails because of a fixable test mistake on your side (wrong input format, task scoped too broadly), fix the input and retry once.
  5. While walking the flow, note exact signup/onboarding friction, free-tier quotas, and the precise click where any paywall or upgrade modal appears—these observations also support `pricing.free_boundary`, `product.core`, and `conversion.path`.
  6. Submit the walkthrough via `record_findings` using an evidence entry with `kind: "observation"`, `url` (main entry or final public page URL), and `steps` (up to 12 concise step strings, max 300 chars each). Set `screenshot: true` only on public pages you want the server to capture.
- **Required sources**: `browser_test`.
- **Status**:
  - `supported` (`claim_type: "verified"`): the core flow completed and produced (or clearly failed to produce due to product behavior) a first usable result.
  - `not_found` (with `search_scope: { "source_types": ["browser_test"] }`): blocked before reaching a result by an external access barrier (phone check, forced payment, invite wall, etc.)—state every exact stop point in `statement` and record the barrier in `hands_on.barriers`; this counts as a complete answer.
  - `uncertain` (`derivation`): partial result achieved but output quality or completeness could not be verified without real production data.
- **Pitfalls**:
  - **One run is not retention or reliability proof**: a single successful walkthrough demonstrates usability for one synthetic task, not long-term retention or broad success rate.
  - **Access barriers are not product defects**: hitting forced payment or phone verification simply documents an onboarding gate—do not call the site broken.
  - **Record paywall coordinates clearly**: exact free limits and paywall triggers observed here save duplicate work across `pricing` and `conversion`.
  - **Never use burner emails or someone else's account**: stop honestly at an account/verification barrier and log it under `hands_on.barriers`.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["obs_flow_1"]`, `value: "As a solo freelance designer creating a 2-line client invoice, reached a clean live preview in 90 seconds with no signup; clicking 'Export PDF without watermark' triggered the $12/mo Pro modal while watermarked PNG downloaded free."`, `sub_items: [{ "id": "role_task", "answer": "Solo freelance designer billing a $1,200 project (chosen from audience.job); usable result = downloadable client invoice.", "evidence": ["obs_flow_1"] }, { "id": "steps", "answer": "Opened example.com/templates/designer -> filled client/line items (no signup) -> downloaded watermarked PNG -> clicked PDF export -> saw $12/mo Pro modal.", "evidence": ["obs_flow_1"] }, { "id": "first_result", "answer": "Reached watermarked PNG free in ~90s; clean client-ready PDF requires $12/mo Pro upgrade.", "evidence": ["obs_flow_1"] }]`, `statement: "Illustrative: hands-on run as a freelance designer produced a free watermarked PNG in 90s and hit the $12/mo paywall on clean PDF export."`
- **Acceptance**: Shared rules apply; `evidence` must use `kind: "observation"` with `steps`; `@deep` requires `role_task`, `steps`, and `first_result`.

## hands_on.barriers

- **What to answer**: Real access barriers encountered during `hands_on.core_flow`, with the exact barrier category and where each occurred (scheduled at `@deep` in standard plans). `value` is a `list` of `{ barrier, where }`, where `barrier` is one of:
  - `phone_verification` — SMS or phone number verification required;
  - `third_party_sign_in_only` — only third-party SSO/OAuth sign-in allowed with no standard email path;
  - `invite_only` — waitlist or invite code required;
  - `forced_payment` — credit card or payment required upfront before trying the core flow;
  - `real_material_needed` — requires real private assets/credentials/hardware/live bank or ad accounts that synthetic input cannot satisfy;
  - `other` — any other concrete access gate (explain specifically in `where` and `statement`).
  - Deep `sub_items`: `barriers` (each real barrier met and the exact page or step where it blocked progress).
- **How to research**: Derive directly from `hands_on.core_flow` (required prerequisite). Log every concrete barrier encountered during the run, naming the exact URL or UI step in `where`.
- **Required sources**: `browser_test`.
- **Status**:
  - `supported` (`claim_type: "verified"`): one or more barriers blocked part or all of the hands-on test, each classified with an exact enum value and location.
  - `not_applicable` (with `reason: "No access barriers prevented running the core flow in hands_on.core_flow"`): the entire core flow ran to its first usable result with zero access barriers.
- **Pitfalls**:
  - **Be specific**: always classify the concrete barrier type (`forced_payment`, `phone_verification`, etc.) and exact step (`where`)—never write vague notes like "could not open" or "tool unavailable".
  - Do not list an ordinary paywall on an optional Pro export as a blocker if the core free flow completed—unless reaching any first usable result required payment (`forced_payment`).
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["obs_flow_1"]`, `value: [{ "barrier": "forced_payment", "where": "https://example.com/editor — clicking 'Download PDF' requires $12/month card checkout before exporting clean PDF" }]`, `sub_items: [{ "id": "barriers", "answer": "Clean PDF export requires upfront $12/month card checkout (forced_payment) inside the editor; watermarked PNG remained free.", "evidence": ["obs_flow_1"] }]`, `statement: "Illustrative: clean PDF export on example.com hits a forced_payment gate at $12/month inside the editor."`
- **Acceptance**: Shared rules apply; `barrier` must match one of the 6 enum values; `@deep` requires `barriers` (or `status: "not_applicable"` with `reason` when no barriers occurred).
