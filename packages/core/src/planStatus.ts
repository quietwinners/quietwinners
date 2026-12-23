// Teardown plan status state machine.

export const PLAN_STATUSES = [
  "collecting",
  "active",
  "awaiting_budget",
  "completed",
  "cancelled",
  "interrupted",
  "not_accepted",
  "replaced",
] as const;

export type PlanStatus = (typeof PLAN_STATUSES)[number];

export const OPEN_PLAN_STATUSES = ["collecting", "active", "awaiting_budget"] as const;
export type OpenPlanStatus = (typeof OPEN_PLAN_STATUSES)[number];

export function isOpenPlanStatus(status: string): status is OpenPlanStatus {
  return (OPEN_PLAN_STATUSES as readonly string[]).includes(status);
}

export type PlanEvent =
  | { type: "admission_rejected" }
  | { type: "collection_finished" }
  | { type: "cap_reached" }
  | { type: "cap_raised"; collectionDone: boolean }
  | { type: "cancel" }
  | { type: "complete" }
  | { type: "interrupt" }
  | { type: "replace" };

export type PlanEventType = PlanEvent["type"];

export const PLAN_EVENT_TYPES: readonly PlanEventType[] = [
  "admission_rejected",
  "collection_finished",
  "cap_reached",
  "cap_raised",
  "cancel",
  "complete",
  "interrupt",
  "replace",
];

export type PlanTransition =
  | { ok: true; status: PlanStatus }
  | { ok: false; reason: "closed" | "invalid" };

type Table = Record<OpenPlanStatus, Partial<Record<PlanEventType, (e: PlanEvent) => PlanStatus>>>;

const TABLE: Table = {
  collecting: {
    admission_rejected: () => "not_accepted",
    collection_finished: () => "active",
    cap_reached: () => "awaiting_budget",
    cancel: () => "cancelled",
    interrupt: () => "interrupted",
    replace: () => "replaced",
  },
  active: {
    cap_reached: () => "awaiting_budget",
    cancel: () => "cancelled",
    complete: () => "completed",
    interrupt: () => "interrupted",
    replace: () => "replaced",
  },
  awaiting_budget: {
    admission_rejected: () => "not_accepted",
    collection_finished: () => "awaiting_budget",
    cap_reached: () => "awaiting_budget",
    cap_raised: (e) => (e.type === "cap_raised" && e.collectionDone ? "active" : "collecting"),
    cancel: () => "cancelled",
    complete: () => "completed",
    interrupt: () => "interrupted",
    replace: () => "replaced",
  },
};

export function nextPlanStatus(status: PlanStatus, event: PlanEvent): PlanTransition {
  if (!isOpenPlanStatus(status)) return { ok: false, reason: "closed" };
  const step = TABLE[status][event.type];
  return step ? { ok: true, status: step(event) } : { ok: false, reason: "invalid" };
}
