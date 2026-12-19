# Hands-On Test (`hands_on`)

**Every evidence `quote` must keep the exact original language of the source page; never translate quotes.** Write finding statements and sub-item answers in English by default, and follow the shared recording rules in [worker-brief.md](worker-brief.md).

This unit covers two `@deep`-only browser tests: `hands_on.core_flow` and `hands_on.barriers`. Plans (`full`, `how-long-to-build`, `how-it-converts`) schedule both at `@deep` when the host has browser access (`host.browser: true`). **If the host has no browser (`host.browser: false`), `plan_teardown` drops both automatically and marks them not tested; skip this file.** Read prerequisites (`audience.job`, `product.core`) via `get_site_research` (`detail: "findings"`, filtered by `units`) first. Walk through one core task in your browser as a primary user to reach a first usable output. Record the walkthrough as structured text using `evidence[].kind: "observation"` (with `url` and `steps` describing actions, pages visited, and what appeared on screen). **Never upload local screenshots**: for public pages worth showing in the report, submit the URL with `screenshot: true` so the server captures it; post-login observations are saved without server re-verification and labeled as host observations. **Account rules**: never use another person's account, and avoid burner emails; signing up normally with your own account is **not** a barrier.

## hands_on.core_flow

- **What to answer**: Pick one main target user role and typical task, run that core flow in a browser, log the exact steps, URLs, and screen output, and say whether a first usable output was reached (`@deep` only). `value` is `text`. Deep `sub_items`:
  - `role_task`: the user role and task chosen, and why.
  - `steps`: steps taken, URLs visited, and what appeared on screen (including onboarding, free quotas, and paywall moments).
  - `first_result`: whether a first usable output was reached (what it looked like, or exactly where it stopped).
- **How to research**:
  1. Read `audience.job` and `product.core` (required prerequisites) via `get_site_research` (`detail: "findings"`) first.
  2. Pick **one** primary user role and its most common core task. Treat that role explicitly as a test hypothesis, never as real customer feedback.
  3. Prepare realistic synthetic test input (never private user data) and decide upfront what counts as a first usable result (for instance, downloading a formatted PDF label, generating a clean export, or publishing a working preview).
  4. Run **one** core flow by default. If the first try fails from a fixable input mistake on your side, fix the input and try once more.
  5. Note exact signup friction, free limits, and the exact click where a paywall or upgrade modal shows up; these notes also support `pricing.free_boundary`, `product.core`, and `conversion.path`.
  6. Submit the walkthrough via `record_findings` with `kind: "observation"`, `url` (`http://` or `https://`, entry or final public URL), and `steps` (up to 12 concise steps, max 300 chars each). Set `screenshot: true` only on public pages you want the server to capture (each new capture costs credits).
- **Required sources**: `browser_test`.
- **Status**:
  - `supported` (`claim_type: "verified"`): the core flow ran to completion and produced (or clearly failed to produce due to product behavior) a first usable result.
  - `not_found` (`search_scope: { "source_types": ["browser_test"] }`): blocked before reaching a result by an external access barrier (phone check, upfront payment, invite wall, etc.); state the exact stop point in `statement` and record the barrier in `hands_on.barriers`; this counts as a complete answer.
  - `uncertain` (`derivation`): partial result reached, but output quality or completeness could not be checked without real production data.
- **Pitfalls**:
  - **One run is not retention or reliability proof**: a single synthetic test checks usability once, not long-term retention or broad reliability.
  - **Access barriers are not bugs**: hitting upfront payment or phone verification documents a signup requirement, not a broken site.
  - **Log paywall details clearly**: exact free caps and upgrade triggers save repeat work across `pricing` and `conversion`.
  - **Account rules**: normal signup with your own account is not a barrier (post-login steps save as host observations). Never use someone else's account, and avoid burner emails; stop honestly and log the barrier in `hands_on.barriers` only when a real barrier blocks progress.
- **Example (illustrative; `obs_flow_1` is a temporary `ref` in the same `record_findings` call; later calls cite the server-assigned `e<N>` ID)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["obs_flow_1"]`, `value: "As a home baker pasting a 6-ingredient cookie recipe, reached a clean live label preview in 75 seconds with no signup; watermarked PNG downloaded free while clicking 'Download print PDF' opened the $19/mo Pro modal."`, `sub_items: [{ "id": "role_task", "answer": "Home baker formatting a cookie box label (from audience.job); usable result = downloadable nutrition label.", "evidence": ["obs_flow_1"] }, { "id": "steps", "answer": "Opened example.com/labels/bakery -> pasted 6 ingredients (no signup) -> downloaded watermarked PNG -> clicked print PDF -> saw $19/mo Pro modal.", "evidence": ["obs_flow_1"] }, { "id": "first_result", "answer": "Reached downloadable watermarked PNG free in ~75s; print-ready PDF needs $19/mo Pro.", "evidence": ["obs_flow_1"] }]`, `statement: "Hands-on run as a home baker produced a free watermarked PNG in 75s and hit the $19/mo paywall on print PDF export."`
- **Acceptance**: `@deep` only; `evidence` must use `kind: "observation"` with `steps`; requires `role_task`, `steps`, and `first_result`.

## hands_on.barriers

- **What to answer**: Real access barriers hit during `hands_on.core_flow`, with the barrier type and where each appeared (`@deep` only). `value` is a `list` of `{ barrier, where }`, where `barrier` is one of:
  - `phone_verification`: SMS or phone verification required;
  - `third_party_sign_in_only`: only third-party SSO/OAuth sign-in allowed with no email path;
  - `invite_only`: waitlist or invite code required;
  - `forced_payment`: credit card or payment required upfront before trying the core flow;
  - `real_material_needed`: needs real private assets, credentials, hardware, or live bank/ad accounts that synthetic input cannot satisfy;
  - `other`: any other concrete access barrier (explain specifically in `where` and `statement`).
  - Deep `sub_items`: `barriers` (each real barrier hit and the exact URL or step where it blocked progress, or confirmation that none occurred).
- **How to research**: Pull directly from `hands_on.core_flow` (required prerequisite, read via `get_site_research` with `detail: "findings"` if recorded earlier, or submitted alongside `hands_on.core_flow` in the same call). Log every barrier that stopped trying or finishing the core flow, naming the exact URL or UI step in `where`.
- **Required sources**: `browser_test`.
- **Status**:
  - `supported` (`claim_type: "verified"`), **barriers hit**: one or more real barriers blocked part or all of the core flow; list each in `value` with its exact enum and `where`, citing the observation evidence.
  - `supported` (`claim_type: "verified"`), **no barriers hit**: the core flow reached a first usable result with zero access barriers; record `value: []` (empty list, never a placeholder `{ barrier: "other" }` item), cite the observation evidence from `hands_on.core_flow`, and state in `sub_items` (`barriers`) and `statement` that no access barrier blocked the first usable result.
  - (When `host.browser: false`, `plan_teardown` excludes `hands_on` automatically and marks it not tested, so never submit `not_applicable` for a normal barrier-free run.)
- **Pitfalls**:
  - **Be concrete**: pick the exact barrier type (`forced_payment`, `phone_verification`, etc.) and exact step (`where`); skip vague lines like "could not open".
  - **Normal login and optional Pro upgrades are not barriers**: signing up normally with your own account is not a barrier, and an upgrade modal on an optional Pro export is not `forced_payment` when the free flow already delivered a first usable result; use `forced_payment` only when payment or card entry is required before trying the core flow or getting any usable output.
- **Example A (illustrative, real barrier on a separate site; cites permanent `e34` from a follow-up call)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e34"]`, `value: [{ "barrier": "forced_payment", "where": "https://cardwall.example/app/new (opening the editor requires adding a card for a $19/month plan before creating or previewing any output)" }]`, `sub_items: [{ "id": "barriers", "answer": "Opening the editor on cardwall.example requires upfront card entry (forced_payment) before any core-flow preview.", "evidence": ["e34"] }]`, `statement: "cardwall.example hits a forced_payment barrier before the editor opens, requiring a credit card upfront."`
- **Example B (illustrative, zero barriers on `example.com` matching `hands_on.core_flow`; `obs_flow_1` is a temporary `ref` in the same call)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["obs_flow_1"]`, `value: []`, `sub_items: [{ "id": "barriers", "answer": "No access barriers stopped reaching a free watermarked PNG; the $19/mo PDF modal is an optional upgrade, not a core-flow blocker.", "evidence": ["obs_flow_1"] }]`, `statement: "No access barriers blocked the core hands-on flow on example.com."`
- **Acceptance**: `@deep` only; `barrier` must match one of the 6 enum values (or `value: []` with `status: "supported"` when no barriers occurred); requires `barriers` in `sub_items`.
