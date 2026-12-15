# Hands-On Test (`hands_on`)

**Every evidence `quote` must keep the exact original language of the source page; never translate quotes.** Write finding statements and sub-item answers in English by default, and follow the shared recording and acceptance rules in [worker-brief.md](worker-brief.md).

This unit covers two `@deep`-only browser-testing questions: `hands_on.core_flow` and `hands_on.barriers`. Plans (`full`, `how-long-to-build`, `how-it-converts`) schedule both at `@deep` when the host agent has browser access (`host.browser: true`). **If the host has no browser (`host.browser: false`), `plan_teardown` excludes both questions automatically and marks them not tested; skip this file entirely.** Read prerequisites (`audience.job`, `product.core`) via `get_site_research` (`detail: "findings"`, filtering with `units`) first. Act in your browser as one primary target user attempting one core workflow end to end to reach a first usable result. Record your walkthrough as structured text using `evidence[].kind: "observation"` (with `url` and `steps` describing actions taken, pages visited, and what appeared on screen). **Do not upload local host screenshots**: for *public* pages that merit an image in the final report, submit the page URL with `screenshot: true` so the server captures it; post-login observations are stored without server page re-verification and labeled as host hands-on observations. **Account rules**: never use another person's account, and avoid throwaway/burner emails (discouraged); signing up and signing in normally with your own account is **not** a barrier.

## hands_on.core_flow

- **What to answer**: Choose one main target user role and typical task, run that core flow in a browser, record the exact steps taken, URLs visited, and what was observed, and report whether a first usable result was achieved (`@deep` only). `value` is `text`. Deep `sub_items`:
  - `role_task`: the target user role and task chosen, and why.
  - `steps`: concrete steps taken, URLs visited, and what appeared on screen (including onboarding, free quotas, and paywall triggers).
  - `first_result`: whether a first usable result was reached (and what the output looked like, or exactly where it stopped).
- **How to research**:
  1. Read `audience.job` and `product.core` (required prerequisites) via `get_site_research` (`detail: "findings"`) first.
  2. Pick **one** primary target persona and their most typical core task. Treat this persona explicitly as a research hypothesis; never present your test as real customer feedback.
  3. Prepare realistic, representative test input (clean synthetic data, never private user data) and define upfront what counts as a "first usable result" (for example, downloading a formatted PDF invoice, generating a runnable export, or publishing a working preview).
  4. Run **one** core flow by default. If the first attempt fails because of a fixable test mistake on your side (wrong input format, task scoped too broadly), fix the input and retry once.
  5. While walking the flow, note exact signup/onboarding friction, free-tier quotas, and the precise click where any paywall or upgrade modal appears; these observations also support `pricing.free_boundary`, `product.core`, and `conversion.path`.
  6. Submit the walkthrough via `record_findings` using an evidence entry with `kind: "observation"`, `url` (`http://` or `https://`, main entry or final public page URL), and `steps` (up to 12 concise step strings, max 300 chars each). Set `screenshot: true` only on public pages you want the server to capture; each new screenshot costs credits.
- **Required sources**: `browser_test`.
- **Status**:
  - `supported` (`claim_type: "verified"`): the core flow completed and produced (or clearly failed to produce due to product behavior) a first usable result.
  - `not_found` (with `search_scope: { "source_types": ["browser_test"] }`): blocked before reaching a result by an external access barrier (phone check, forced payment, invite wall, etc.); state every exact stop point in `statement` and record the barrier in `hands_on.barriers`; this counts as a complete answer.
  - `uncertain` (`derivation`): partial result achieved but output quality or completeness could not be verified without real production data.
- **Pitfalls**:
  - **One run is not retention or reliability proof**: a single successful walkthrough demonstrates usability for one synthetic task, not long-term retention or broad success rate.
  - **Access barriers are not product defects**: hitting forced payment or phone verification simply documents an onboarding gate; do not call the site broken.
  - **Record paywall coordinates clearly**: exact free limits and paywall triggers observed here save duplicate work across `pricing` and `conversion`.
  - **Account rules**: signing up and signing in normally with your own account is not a barrier (post-login steps are stored as host hands-on observations). Never use someone else's account, and avoid burner emails (discouraged); stop honestly and log the gate in `hands_on.barriers` only when a real barrier blocks progress.
- **Example (illustrative; `obs_flow_1` is a temporary `ref` submitted in the same `record_findings` call; later calls must cite the server-assigned `e<N>` ID)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["obs_flow_1"]`, `value: "As a solo freelance designer creating a 2-line client invoice, reached a clean live preview in 90 seconds with no signup; watermarked PNG downloaded free while clicking 'Export clean PDF' opened the $12/mo Pro modal."`, `sub_items: [{ "id": "role_task", "answer": "Solo freelance designer billing a $1,200 project (chosen from audience.job); usable result = downloadable client invoice.", "evidence": ["obs_flow_1"] }, { "id": "steps", "answer": "Opened example.com/templates/designer -> filled client/line items (no signup) -> downloaded watermarked PNG -> clicked PDF export -> saw $12/mo Pro modal.", "evidence": ["obs_flow_1"] }, { "id": "first_result", "answer": "Reached downloadable watermarked PNG free in ~90s; clean client-ready PDF requires $12/mo Pro upgrade.", "evidence": ["obs_flow_1"] }]`, `statement: "Hands-on run as a freelance designer produced a free watermarked PNG in 90s and surfaced the $12/mo paywall on clean PDF export."`
- **Acceptance**: `@deep` only; `evidence` must use `kind: "observation"` with `steps`; requires `role_task`, `steps`, and `first_result`.

## hands_on.barriers

- **What to answer**: Real access barriers encountered during `hands_on.core_flow`, with the exact barrier category and where each occurred (`@deep` only). `value` is a `list` of `{ barrier, where }`, where `barrier` is one of:
  - `phone_verification`: SMS or phone number verification required;
  - `third_party_sign_in_only`: only third-party SSO/OAuth sign-in allowed with no standard email path;
  - `invite_only`: waitlist or invite code required;
  - `forced_payment`: credit card or payment required upfront before trying the core flow;
  - `real_material_needed`: requires real private assets/credentials/hardware/live bank or ad accounts that synthetic input cannot satisfy;
  - `other`: any other concrete access gate (explain specifically in `where` and `statement`).
  - Deep `sub_items`: `barriers` (each real barrier met and the exact page or step where it blocked progress, or confirmation that none occurred).
- **How to research**: Derive directly from `hands_on.core_flow` (required prerequisite, read via `get_site_research` with `detail: "findings"` if recorded earlier, or submitted alongside `hands_on.core_flow` in the same `record_findings` call). Log every concrete barrier that prevented trying or completing the core flow, naming the exact URL or UI step in `where`.
- **Required sources**: `browser_test`.
- **Status**:
  - `supported` (`claim_type: "verified"`), **barriers encountered**: one or more real barriers blocked part or all of the core flow; list each in `value` with its exact enum and `where`, citing the observation evidence.
  - `supported` (`claim_type: "verified"`), **no barriers encountered**: the core flow reached a first usable result with zero access barriers; record `value: []` (empty list, never a placeholder `{ barrier: "other" }` item), cite the observation evidence from `hands_on.core_flow`, and state in `sub_items` (`barriers`) and `statement` that no access barriers prevented reaching the first usable result.
  - (When `host.browser: false`, `plan_teardown` excludes `hands_on` automatically and marks it not tested, so do not submit `not_applicable` for a normal barrier-free run.)
- **Pitfalls**:
  - **Be specific**: always classify the concrete barrier type (`forced_payment`, `phone_verification`, etc.) and exact step (`where`); never write vague notes like "could not open" or "tool unavailable".
  - **Ordinary login and optional Pro upgrades are not barriers**: signing up normally with your own account does not count as a barrier, and an upgrade paywall on an optional Pro export is not `forced_payment` when the free flow already delivered a first usable result; use `forced_payment` only when payment or card entry is required before trying the core flow or obtaining any usable output.
- **Example A (illustrative, real barrier on a separate site; cites permanent `e34` from a follow-up call)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e34"]`, `value: [{ "barrier": "forced_payment", "where": "https://cardgate.example/app/new (entering the editor requires adding a credit card for a $19/month plan before creating or previewing any output)" }]`, `sub_items: [{ "id": "barriers", "answer": "Entering the editor on cardgate.example requires upfront credit card entry (forced_payment) before any core-flow preview.", "evidence": ["e34"] }]`, `statement: "cardgate.example hits a forced_payment barrier before the editor opens, requiring a credit card upfront."`
- **Example B (illustrative, zero barriers on `example.com` matching `hands_on.core_flow`; `obs_flow_1` is a temporary `ref` in the same `record_findings` call)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["obs_flow_1"]`, `value: []`, `sub_items: [{ "id": "barriers", "answer": "No access barriers prevented reaching a free watermarked PNG result; the $12/mo PDF export modal is an optional upgrade, not a core-flow gate.", "evidence": ["obs_flow_1"] }]`, `statement: "No access barriers blocked the core hands-on flow on example.com."`
- **Acceptance**: `@deep` only; `barrier` must match one of the 6 enum values (or `value: []` with `status: "supported"` when no barriers occurred); requires `barriers` in `sub_items`.
