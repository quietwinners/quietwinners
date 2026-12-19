# Operator profiles and Deep X-Ray

Use `get_operator_profile`, `quote_operator_xray`, and `run_operator_xray` to see who runs a site, inspect linked sites and masked identifiers, and run approved deep reverse lookups. All three are cloud-only and need a connected Quiet Winners account (`SERVICE_UNAVAILABLE` with `CONNECT_ACCOUNT` offline).

## 1. Inspect an operator profile (`get_operator_profile`)

- Read-only, zero credits. Pass `operator_slug` or `host` (if both are given, `operator_slug` wins).
- **Tier visibility**: without a paid membership, only `confirmed` links and identities appear. Non-confirmed tiers (`likely`, `possible`) and `private_overlay` require a paid membership.
- **What it returns**:
  - `operator`: `slug`, `display_name`, `identity_tier` (`confirmed`, `likely`, `possible`, or `anonymous`), `identity_evidence_refs`, `entity_kind` (`person`, `company`, or `unknown`), `merged_into_slug`, site counts (`visible_site_count`, `confirmed_site_count`, `hidden_site_count`, `recent_30d_new_sites`), `combined_monthly_visits`, and `last_scanned_at`.
  - `linked_sites`: each site's `host`, `tier`, `link_status` (`active`, `offline`, or `detached`), `is_chained` and `chain_path`, dates, `latest_monthly_visits`, and `evidence_refs`.
  - `signals`: masked technical signals (`signal_type`, `signal_display_masked`, `global_degree`, `is_shared_infra`, `first_seen_at`, `evidence_refs`).
  - `private_overlay`: candidate sites saved privately to your account from earlier Deep X-Ray runs.
- **On `OPERATOR_NOT_FOUND`**: no operator profile exists for that site yet, or too few linked sites are visible on your tier. Paid members can call `quote_operator_xray` with `host` to look for related sites. Do not suggest `plan_teardown` as a way to create an operator profile.
- **From teardown research**: when `get_site_research` includes `related_brief.operator_clue`, call `get_operator_profile` for full details and verify original URLs before citing.

## 2. Quote before spending (`quote_operator_xray`)

- Read-only, zero credits; requires a Pro or Max membership (`MEMBERSHIP_REQUIRED`).
- Pass `host` or `operator_slug`. The server collects reusable identifiers (fetching the live site if needed) and checks whether a deep lookup can run now, returning `signal_count`, masked `signals_preview`, `estimated_credits`, `balance_credits`, `sufficient_credits`, and a short-lived `quote_token` (`expires_at`).
- On `XRAY_NO_SIGNALS_FOUND`, `XRAY_NO_SOURCES_AVAILABLE`, `SITE_UNREACHABLE`, `OPERATOR_NOT_FOUND`, or `MEMBERSHIP_REQUIRED`, nothing is charged; explain why plainly.

## 3. Ask the user, then run (`run_operator_xray`)

- **Main agent only; spends credits; requires Pro or Max (`MEMBERSHIP_REQUIRED`).**
- Share the exact `estimated_credits`, `balance_credits`, and `signals_preview` in plain words and wait for explicit approval before calling `run_operator_xray` with `quote_token` and `confirm` `true`.
- If `sufficient_credits` is `false`, tell the user their balance is short and share `top_up_url` and `plans_url` (`ADD_CREDITS`).
- **Slow tool and polling**: returns `status` `done` (`run_id`, `charged_credits`, `refunded_credits`, `coverage` `full` or `partial`, verified `candidate_sites`) or `status` `pending` (`task_id`, `retry_after_seconds`). On `pending`, wait at least `retry_after_seconds` and call `get_task_result` instead of calling again.
- **Idempotent replay**: repeating `run_operator_xray` with the same `quote_token` returns the completed result with `CACHED_RESULT` (or the active `pending` task) without charging twice.
- **Partial results and refunds**: when `coverage` is `partial` (`PARTIAL_FAILURE`), credits for any part that could not run return automatically in `refunded_credits`.
- **Expired or changed quotes**: on `XRAY_TOKEN_EXPIRED` or `QUOTE_CHANGED`, nothing is charged; call `quote_operator_xray` again, share the new quote, and reconfirm.
- **Never run unattended**: never call `run_operator_xray` in scheduled or automated tasks (`INSUFFICIENT_SCOPE`, `PAT_DAILY_LIMIT_REACHED`).
- Candidate discoveries stay saved in your account's `private_overlay`, readable via `get_operator_profile`.

## 4. Ongoing operator monitoring

To watch an operator over time for new sites, traffic shifts, or status changes, use `get_watchlist` and `update_watchlist` with `target_type` `operator` (`operator_free_monitor` or `operator_reverse_lookup`). See [watches.md](watches.md) for slot limits, `seed:<host>` keys, and update feed rules.

## 5. Attribution standards and `SITE_RESTRICTED`

- **State confidence clearly**: present non-confirmed identities (`likely`, `possible`, `anonymous`), non-confirmed `linked_sites` and `candidate_sites`, chained attributions (`is_chained` / `chain_path`), and inferred status changes (`operator_site_status_changed`) as Quiet Winners' assessment alongside their evidence (`evidence_refs`, `matched_signals`, or `rationale`). Never present `likely` or `possible` links or inferred ownership shifts as confirmed fact.
- **Respect `SITE_RESTRICTED`**: if any tool returns `SITE_RESTRICTED` (outside covered categories or owner opt-out), tell the user why and stop immediately. Never use web search, WHOIS lookups, DNS queries, or other means to figure out who runs the site or locate related sites.
