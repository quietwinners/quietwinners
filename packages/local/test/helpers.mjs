// Shared by the tests of the self-hosted server.

/**
 * Records "nothing found" for every question of a plan its agent has not answered, as a researcher who
 * looked everywhere would: a report is only saved once no question is skipped.
 */
export async function answerOpenQuestions(runtime, planId) {
  const plan = await runtime.siteResearch.findPlanById(planId);
  const answered = new Set(
    (await runtime.siteResearch.getFindings(plan.host)).filter((f) => f.state === "valid").map((f) => f.question),
  );
  for (const [question, level] of Object.entries(plan.scope.required)) {
    const kind = runtime.registry.questions.get(question)?.kind;
    if (!["research", "hands-on", "host-judgment"].includes(kind) || answered.has(question)) continue;
    await runtime.siteResearch.writeFinding(plan.host, {
      layer: "private",
      findingId: `open-${question.replace(".", "-")}`,
      question,
      param: null,
      level,
      status: "not_found",
      state: "valid",
      claimType: null,
      value: null,
      statement: `${question}: nothing found.`,
      subItems: null,
      extra: null,
      evidenceNos: [],
      source: "host",
      planId,
      assignmentId: null,
      asOf: new Date().toISOString().slice(0, 10),
      registryVersion: runtime.registry.version,
    });
  }
}
