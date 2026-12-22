// Argument and result shapes of the tools no server lists yet ("unreleased" in tools/index.json).
// The contract leaves them out, so their definitions are built from tools/ here.
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";

import { buildUnreleased, loadContract } from "../../../scripts/lib/contract.mjs";
import { validateSchema, withoutEmptyFields } from "../dist/index.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const definitions = new Map(
  buildUnreleased(loadContract(ROOT)).contract.tools.map((tool) => [tool.definition.name, tool.definition]),
);
const checker = (schema) => (name, value) => {
  const shape = definitions.get(name)[schema];
  const problems = validateSchema(shape, schema === "outputSchema" ? withoutEmptyFields(shape, value) : value);
  return problems.length ? problems : null;
};
const validateToolArguments = checker("inputSchema");
const validateToolResult = checker("outputSchema");

describe("unreleased tools", () => {
  test("watch tools accept their arguments and results, and take change types added later", () => {
    assert.equal(validateToolArguments("get_watch_updates", { limit: 20 }), null);
    assert.equal(
      validateToolArguments("get_watchlist", {
        preview_cost: {
          target_type: "site",
          site: "example.com",
          items: [{ item_kind: "page_check", question: "pricing", frequency: "weekly" }],
        },
      }),
      null,
    );
    assert.equal(
      validateToolArguments("update_watchlist", {
        action: "upsert",
        target_type: "site",
        site: "example.com",
        link_project_ids: ["01950000-0000-7000-8000-000000000001"],
        items: [{ item_kind: "page_check", question: "pricing", frequency: "weekly" }],
      }),
      null,
    );
    assert.ok(
      validateToolArguments("update_watchlist", {
        site: "example.com",
        target_type: "niche",
      }),
    );
    assert.equal(
      validateToolArguments("record_watch_feedback", {
        action: "mute",
        scope: "project",
        project_id: "01950000-0000-7000-8000-000000000001",
        scope_json: { host: "example.com", diff_type: "pricing_promo_detected" },
      }),
      null,
    );
    assert.equal(
      validateToolResult("get_watch_updates", {
        storage: "hosted",
        items: [
          {
            id: "01950000-0000-7000-8000-000000000010",
            diff_source: "site_diffs",
            diff_type: "future_custom_event",
            host: "example.com",
            project_ids: [],
            account_level: true,
            data_month: "2026-12",
            summary: "New forward-compatible event type.",
            created_at: "2026-12-11T00:00:00Z",
          },
        ],
        next_cursor: null,
        versions: { registry: "1.4.0", interface: "1.4.0" },
      }),
      null,
    );
    assert.equal(
      validateToolResult("update_watchlist", {
        storage: "hosted",
        watch_id: "01950000-0000-7000-8000-000000000001",
        target_type: "site",
        site: "example.com",
        watch_status: "active",
        account_pinned: false,
        project_ids: [],
        watch_items: [],
        estimated_monthly_credits: 0,
        notices: [
          {
            code: "PARTIAL_ITEMS_STOPPED",
            message: "Only the unlinked monitoring items were stopped.",
          },
        ],
        versions: { registry: "2.8.0", interface: "2.8.0" },
      }),
      null,
    );
  });

  test("operator tools and operator watches accept their arguments and results", () => {
    assert.equal(validateToolArguments("get_operator_profile", { host: "example.com" }), null);
    assert.equal(validateToolArguments("get_operator_profile", { operator_slug: "acme-labs" }), null);
    assert.equal(
      validateToolResult("get_operator_profile", {
        operator: {
          slug: "acme-labs",
          display_name: "Acme Labs",
          identity_tier: "confirmed",
          identity_evidence_refs: ["https://acme.example/about"],
          entity_kind: "company",
          merged_into_slug: null,
          visible_site_count: 3,
          confirmed_site_count: 2,
          hidden_site_count: 1,
          recent_30d_new_sites: 1,
          combined_monthly_visits: 120000,
          last_scanned_at: "2026-12-14T10:00:00Z",
        },
        linked_sites: [
          {
            host: "example.com",
            slug: "example-com",
            tier: "confirmed",
            link_status: "active",
            is_chained: false,
            chain_path: null,
            first_linked_at: "2026-11-01T00:00:00Z",
            status_changed_at: null,
            latest_monthly_visits: 90000,
            evidence_refs: ["https://example.com/terms"],
          },
        ],
        signals: [
          {
            signal_type: "analytics_id",
            signal_display_masked: "G-XXXX1234",
            global_degree: 3,
            is_shared_infra: false,
            first_seen_at: "2026-11-01T00:00:00Z",
            evidence_refs: ["https://example.com"],
          },
        ],
        private_overlay: {
          last_run_at: "2026-12-14T11:00:00Z",
          candidate_sites: [
            {
              host: "beta.example",
              tier: "likely",
              matched_signals: ["analytics_id"],
              rationale: "Shared tracking tag across two verified pages.",
            },
          ],
        },
        versions: { registry: "2.2.0", interface: "2.2.0" },
      }),
      null,
    );

    assert.equal(validateToolArguments("quote_operator_xray", { host: "example.com" }), null);
    assert.equal(
      validateToolResult("quote_operator_xray", {
        host: "example.com",
        operator_slug: "acme-labs",
        quote_token: "xray_tok_123",
        expires_at: "2026-12-14T12:15:00Z",
        signal_count: 2,
        estimated_credits: 5,
        balance_credits: 50,
        sufficient_credits: true,
        signals_preview: [{ signal_type: "analytics_id", signal_display_masked: "G-XXXX1234" }],
        versions: { registry: "2.2.0", interface: "2.2.0" },
      }),
      null,
    );

    assert.equal(
      validateToolArguments("run_operator_xray", { quote_token: "xray_tok_123", confirm: true }),
      null,
    );
    assert.ok(
      validateToolArguments("run_operator_xray", { quote_token: "xray_tok_123", confirm: false }),
      "confirm must be true",
    );
    assert.equal(
      validateToolResult("run_operator_xray", {
        status: "done",
        host: "example.com",
        operator_slug: "acme-labs",
        run_id: "xray_run_001",
        charged_credits: 5,
        refunded_credits: 0,
        coverage: "full",
        candidate_sites: [
          {
            host: "beta.example",
            tier: "likely",
            matched_signals: ["analytics_id"],
            verified_reachable: true,
            rationale: "Live site shares the same masked analytics identifier.",
          },
        ],
        versions: { registry: "2.2.0", interface: "2.2.0" },
      }),
      null,
    );
    assert.equal(
      validateToolResult("run_operator_xray", {
        status: "done",
        host: "example.com",
        operator_slug: "acme-labs",
        run_id: "xray_run_002",
        charged_credits: 3,
        refunded_credits: 2,
        coverage: "partial",
        candidate_sites: [],
        notices: [
          {
            code: "PARTIAL_FAILURE",
            message: "Part of this request failed or was unavailable without charging credits.",
          },
        ],
        versions: { registry: "2.2.0", interface: "2.2.0" },
      }),
      null,
    );
    assert.equal(
      validateToolResult("run_operator_xray", {
        status: "pending",
        task_id: "task_xray_001",
        retry_after_seconds: 5,
        next: [
          {
            hint: "CHECK_TASK",
            tool: "get_task_result",
            message: "Wait and poll get_task_result.",
            args: { task_id: "task_xray_001" },
          },
        ],
        versions: { registry: "2.2.0", interface: "2.2.0" },
      }),
      null,
    );
    assert.ok(
      validateToolResult("run_operator_xray", {
        status: "done",
        host: "example.com",
        operator_slug: "acme-labs",
        run_id: "xray_run_003",
        charged_credits: 5,
        refunded_credits: 0,
        coverage: "invalid_mode",
        candidate_sites: [],
        versions: { registry: "2.2.0", interface: "2.2.0" },
      }),
      "invalid coverage enum should fail",
    );

    // Operator watchlist arguments & results (including seed:<host> output shape)
    assert.equal(
      validateToolArguments("update_watchlist", {
        action: "upsert",
        target_type: "operator",
        site: "example.com",
        account_pinned: true,
        items: [
          {
            item_kind: "operator_free_monitor",
            question: "operator_free_monitor",
            frequency: "event_driven",
          },
          {
            item_kind: "operator_reverse_lookup",
            question: "operator_reverse_lookup",
            frequency: "monthly",
          },
        ],
      }),
      null,
    );
    assert.equal(
      validateToolArguments("update_watchlist", {
        action: "stop",
        target_type: "operator",
        site: "seed:example.com",
      }),
      null,
    );
    assert.equal(
      validateToolResult("update_watchlist", {
        storage: "hosted",
        watch_id: "01950000-0000-7000-8000-000000000221",
        target_type: "operator",
        site: "seed:example.com",
        watch_status: "active",
        account_pinned: true,
        project_ids: [],
        watch_items: [
          {
            watch_item_id: "01950000-0000-7000-8000-000000000222",
            item_kind: "operator_free_monitor",
            question: "__operator_free_monitor__",
            frequency: "event_driven",
            account_pinned: true,
            project_ids: [],
            monthly_credit_cap: null,
            status: "active",
          },
        ],
        estimated_monthly_credits: 0,
        cooldown_until: null,
        versions: { registry: "2.2.0", interface: "2.2.0" },
      }),
      null,
    );
    assert.equal(
      validateToolResult("get_watchlist", {
        storage: "hosted",
        limits: {
          max_sites: 20,
          active_sites: 2,
          cooldown_sites: 0,
          cooldown_days: 7,
          next_slot_available_at: null,
        },
        operator_slots: {
          max_operators: 5,
          active_operators: 1,
          cooldown_operators: 0,
          cooldown_days: 7,
          next_slot_available_at: null,
        },
        watches: [
          {
            watch_id: "01950000-0000-7000-8000-000000000221",
            target_type: "operator",
            target_key: "seed:example.com",
            account_pinned: true,
            project_ids: [],
            status: "active",
            stopped_at: null,
            cooldown_until: null,
            created_at: "2026-12-14T10:00:00Z",
            updated_at: "2026-12-14T10:00:00Z",
          },
        ],
        watch_items: [
          {
            watch_item_id: "01950000-0000-7000-8000-000000000222",
            watch_id: "01950000-0000-7000-8000-000000000221",
            site: "seed:example.com",
            item_kind: "operator_free_monitor",
            question: "__operator_free_monitor__",
            params_json: null,
            frequency: "event_driven",
            account_pinned: true,
            project_ids: [],
            monthly_credit_cap: null,
            estimated_monthly_credits: 0,
            status: "active",
            paused_reason: null,
            next_run_at: null,
            last_run_at: null,
          },
        ],
        mute_rules: [],
        monthly_usage: { estimated_monthly_credits: 0, spent_this_month_credits: 0 },
        preview_cost: {
          site: "seed:example.com",
          estimated_monthly_credits: 0,
          items: [
            {
              item_kind: "operator_free_monitor",
              question: "__operator_free_monitor__",
              frequency: "event_driven",
              runs_per_month: 0,
              estimated_monthly_credits: 0,
              already_shared: false,
            },
          ],
        },
        versions: { registry: "2.2.0", interface: "2.2.0" },
      }),
      null,
    );

    // get_watch_updates host filter + operator event fields
    assert.equal(validateToolArguments("get_watch_updates", { host: "example.com", limit: 10 }), null);
    assert.equal(
      validateToolResult("get_watch_updates", {
        storage: "hosted",
        items: [
          {
            id: "01950000-0000-7000-8000-000000000220",
            diff_source: "user_watch_diffs",
            diff_type: "operator_new_site_discovered",
            host: "beta.example",
            operator_slug: "acme-labs",
            seed_host: "example.com",
            project_ids: [],
            account_level: true,
            data_month: "2026-12",
            summary: "New site discovered under operator acme-labs.",
            question: null,
            created_at: "2026-12-14T12:00:00Z",
          },
        ],
        next_cursor: null,
        versions: { registry: "2.2.0", interface: "2.2.0" },
      }),
      null,
    );
  });
});
