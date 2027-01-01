// Single playbook page in three layers: an overview band that answers "is this for me", the body
// (how to do it, or the evidence when the entry corrects a belief, plus who disagrees and the
// user's own project notes), and a closing part with related playbooks and sources.
// Fields that only help an AI assistant or a list filter (budget and cadence, history) stay hidden;
// draft notes stand in for the body only until it is written.

import {
  inReadingOrder,
  ownResearchRefs,
  type PlaybookAtAGlance,
  type PlaybookClaimVerdictRecord,
  type PlaybookComparisonTable,
  type PlaybookConditions,
  type PlaybookContent,
  type PlaybookExampleArtifact,
  type PlaybookFirstTest,
  type PlaybookFlowStep,
  type PlaybookObjection,
  type PlaybookPersonalRun,
  type PlaybookProofItem,
  type PlaybookSource,
  type PlaybookStep,
  type StoredPlaybookMyNotes,
} from "@quietwinners/core/browser";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import { type ReactNode, useMemo } from "react";

import { RendererLink, sanitizeRendererHref, useRendererContext } from "../../i18n.js";
import { displayUrl, iconHost } from "../../urls.js";
import type {
  PlaybookCardViewProps,
  PlaybookSummaryData,
  PlaybookTagData,
} from "../../workspaceTypes.js";
import { CiteScope } from "../CiteScope.js";
import type { MarginSourceEntry } from "../MarginCitations.js";
import {
  asTextList,
  asTrimmedText,
  hostFromUrl,
  type PlaybookCiteContextValue,
  PlaybookCitedBlock,
  PlaybookCitedText,
  plainPlaybookText,
  resolveEnumLabel,
} from "./PlaybookCitedText.js";
import {
  ComparisonTable,
  EvidenceList,
  type FactItem,
  FactGrid,
  FlowStrip,
  type Formatters,
  hasComparisonRows,
  MyNoteCard,
  ObjectionList,
  type PlaybookDisplayRun,
  ProjectMark,
  record,
  records,
  RelatedPlaybooks,
  RunLog,
  SourceList,
  StepList,
  type StepNoteAttachment,
  TagPills,
} from "./PlaybookDetailParts.js";
import { PlaybookStatsPanel } from "./PlaybookStatsPanel.js";
import { joinClasses, WorkspaceMarkdown } from "./WorkspacePrimitives.js";

export function PlaybookDetailBody({
  playbook,
  detail,
  tags,
  statsScale,
  backHref,
  backLabel,
  railTopSlot,
  hideTopLine,
  headingLevel = 1,
  relatedHref,
  relatedPlaybook,
  lockedRelated,
  relatedNoteSlot,
  onInspect,
  headerActionsSlot,
  statusSelectorSlot,
  actionBridgeSlot,
  accessNoticeSlot,
  sidebarExtraSlot,
  updatedAt,
  myRunsActionSlot,
  isPrivate,
  myNotes: myNotesProp,
  formatters,
  className,
}: Omit<PlaybookCardViewProps, "mode" | "items" | "layout" | "formatters" | "statsScale"> & {
  playbook: PlaybookSummaryData;
  tags: readonly PlaybookTagData[];
  statsScale: "ratio" | "percent";
  formatters: Formatters;
}) {
  const { t, messages } = useRendererContext();
  const content = record<PlaybookContent>(detail?.content);

  const proof = useMemo(() => records<PlaybookProofItem>(content?.proof), [content]);
  // Our own research has no page to open: the report on the site stands in for a source that names it.
  const sources = useMemo(() => {
    const listed = records<PlaybookSource>(content?.sources);
    const own = ownResearchRefs({ proof, sources: listed });
    return listed.filter((source) => !own.has(source.ref));
  }, [content, proof]);
  const caseReports = detail?.caseReports ?? [];
  const reports = [...new Map(caseReports.map((report) => [report.path, report])).values()];
  const cite = useMemo<PlaybookCiteContextValue>(() => {
    const entries = new Map<string, MarginSourceEntry>();
    const sourceRecords = new Map<string, PlaybookSource>();
    sources.forEach((src, idx) => {
      const refKey = asTrimmedText(src.ref).toUpperCase();
      if (!refKey || entries.has(refKey)) return;
      sourceRecords.set(refKey, src);
      const publishedAt = asTrimmedText(src.published_at);
      const url = sanitizeRendererHref(asTrimmedText(src.url) || null, true);
      const title = asTrimmedText(src.title);
      const author = asTrimmedText(src.author);
      const publisher = asTrimmedText(src.publisher);
      // A source without a title of its own goes by who published it, with its address below.
      const name = title || publisher || iconHost(url) || refKey;
      entries.set(refKey, {
        no: idx + 1,
        refKey,
        ids: [refKey],
        title: name,
        url,
        host: hostFromUrl(url),
        meta: [
          // The logo already says where it was published.
          ...(title ? [author || publisher] : [displayUrl(url), author].filter((bit) => bit !== name)),
          url ? "" : asTrimmedText(src.locator),
          publishedAt ? formatters.formatDate(publishedAt) : "",
        ].filter(Boolean),
        excerpts: [],
        footerDate: publishedAt ? formatters.formatDate(publishedAt) : null,
      });
    });
    return {
      entries,
      sources: sourceRecords,
    };
  }, [sources, formatters]);

  const cited = (text: unknown, scopeKey: string) => (
    <PlaybookCitedText text={asTrimmedText(text)} cite={cite} scopeKey={scopeKey} />
  );
  const paragraph = (text: string, scopeKey: string) => (
    <PlaybookCitedBlock as="p" key={scopeKey} className="qw-pb-text">
      {cited(text, scopeKey)}
    </PlaybookCitedBlock>
  );

  const TitleTag = headingLevel === 2 ? "h2" : "h1";
  const SectionTag = headingLevel === 2 ? "h3" : "h2";
  const StepTag = headingLevel === 2 ? "h4" : "h3";
  /** One step is a way to do it, not a list of steps. */
  const howToHeading = (count: number) =>
    t(count === 1 ? "workspace.playbooks.secHowToOne" : "workspace.playbooks.secHowTo");
  const section = (kind: string, heading: string, children: ReactNode) => (
    <section className="qw-pb-section" data-section-kind={kind}>
      <SectionTag className="qw-pb-h2">{heading}</SectionTag>
      <div className="qw-pb-section-body">{children}</div>
    </section>
  );

  const isClaim = asTrimmedText(content?.entry_kind ?? playbook.entryKind) === "claim_check";
  const status = asTrimmedText(content?.knowledge_status ?? playbook.knowledgeStatus);
  const conditions =
    record<PlaybookConditions>(content?.conditions) ??
    record<PlaybookConditions>(playbook.conditions);
  const glance =
    record<PlaybookAtAGlance>(content?.at_a_glance) ??
    record<PlaybookAtAGlance>(playbook.atAGlance);
  const claim = record<PlaybookClaimVerdictRecord>(content?.claim_verdict);
  // A bare verdict word reads as a judgment on the playbook itself, so pair the belief with the facts.
  const claimLabel =
    claim?.verdict === "contradicted" ? "workspace.playbooks.facts.myth" : "workspace.playbooks.facts.claim";

  const fact = (key: string, label: string, text: string): FactItem | null =>
    text ? { key, label: t(label), value: cited(text, `fact-${key}`) } : null;
  const horizon = asTrimmedText(conditions?.time_to_results);
  // How far it is proven, and the entry's own sentence on where that comes from: never one that would fit
  // any entry of its status. A superseded playbook says so in its own banner.
  const statusName =
    status === "superseded" ? undefined : messages[`workspace.playbooks.knowledgeStatus.${status}`];
  const basis = asTrimmedText(content?.basis ?? playbook.basis);
  const evidenceFact: FactItem | null = statusName
    ? {
        key: "evidence",
        label: t("workspace.playbooks.facts.evidence"),
        value: (
          <>
            <strong className="qw-pb-proof" data-proof={status}>
              {statusName}
            </strong>
            {basis ? <> {cited(basis, "fact-evidence")}</> : null}
          </>
        ),
      }
    : null;
  const overviewFacts = isClaim
    ? [
        fact("claim", claimLabel, asTrimmedText(claim?.statement)),
        fact("reality", "workspace.playbooks.facts.reality", asTrimmedText(claim?.reasoning)),
      ]
    : [
        fact("best-for", "workspace.playbooks.atAGlance.bestFor", asTrimmedText(glance?.best_for)),
        fact("skip-if", "workspace.playbooks.atAGlance.skipIf", asTrimmedText(glance?.skip_if)),
      ];
  const timeFact = isClaim
    ? null
    : fact(
        "time",
        "workspace.playbooks.facts.time",
        resolveEnumLabel(messages, t, "workspace.playbooks.timeRange", horizon),
      );
  // Most tactics are within reach of one person, so only the ones that are not say what they take.
  const [largeTeam, highBudget] = [conditions?.team_size === "large_team", conditions?.budget === "high_budget"];
  const needsFact =
    !isClaim && (largeTeam || highBudget)
      ? fact(
          "requirements",
          "workspace.playbooks.facts.requirements",
          t(`workspace.playbooks.facts.needs${largeTeam && highBudget ? "Both" : largeTeam ? "Team" : "Budget"}`),
        )
      : null;
  const examples = detail?.examples ?? [];
  const table = record<PlaybookComparisonTable>(content?.comparison_table);
  const stats = playbook.latestStats ?? null;
  const reasons = asTextList(content?.why_it_works);
  const flow = records<PlaybookFlowStep>(content?.flow).filter((step) => asTrimmedText(step.label));
  const objections = records<PlaybookObjection>(content?.objections).filter((item) => asTrimmedText(item.says));
  // On a tactic the table compares options; on a claim check it is part of the evidence.
  // Nobody has done an idea, so it has no cases and no time to results: who suggested it is next to the status.
  const isIdea = !isClaim && status === "idea";
  const cases = isIdea ? [] : proof;
  const hasEvidence = Boolean(cases.length || examples.length || stats || (isClaim && table));
  const tableHeading =
    plainPlaybookText(asTrimmedText(table?.caption)) || t("workspace.playbooks.secComparison");
  // A claim check changes a belief; it has nothing to carry out.
  const steps = isClaim ? [] : records<PlaybookStep>(content?.how_to?.steps);
  const prerequisites = asTrimmedText(content?.how_to?.prerequisites);
  const note = reasons.length > 0 || claim ? "" : asTrimmedText(content?.notes);
  const exceptions = asTrimmedText(claim?.exceptions);

  // Separate user-owned personal notes into step-attached notes, playbook-level/orphaned notes,
  // project-specific first tests, and personal run logs.
  const rawMyNotes = records<StoredPlaybookMyNotes>(myNotesProp ?? detail?.myNotes);
  const resolveMyNoteLabel = (entry: StoredPlaybookMyNotes): string => {
    const projectName = asTrimmedText(entry.project_name);
    if (entry.project_deleted) {
      return projectName
        ? t("workspace.playbooks.myNotes.deletedProjectNamed", { project: projectName })
        : t("workspace.playbooks.myNotes.deletedProject");
    }
    if (projectName) {
      return t("workspace.playbooks.myNotes.forProject", { project: projectName });
    }
    const projectId = asTrimmedText(entry.project_id);
    if (projectId) {
      return t("workspace.playbooks.myNotes.forProject", { project: projectId });
    }
    return t("workspace.playbooks.myNotes.general");
  };
  const resolveRunProjectLabel = (entry: StoredPlaybookMyNotes): string => {
    const projectName = asTrimmedText(entry.project_name);
    if (entry.project_deleted) {
      return projectName
        ? t("workspace.playbooks.myNotes.deletedProjectNamed", { project: projectName })
        : t("workspace.playbooks.myNotes.deletedProject");
    }
    return projectName || asTrimmedText(entry.project_id);
  };

  const renderedStepIds = new Set(
    steps.map((s) => asTrimmedText(s.id)).filter(Boolean),
  );
  const stepNotesByStepId = new Map<string, StepNoteAttachment[]>();
  const playbookLevelNotes: StepNoteAttachment[] = [];
  const firstTestEntries: Array<{
    key: string;
    projectId: string | null;
    projectName: string | null;
    projectDomain: string | null;
    projectDeleted: boolean;
    label: string | null;
    experiment: string;
    facts: FactItem[];
  }> = [];
  const myNoteRuns: PlaybookDisplayRun[] = [];

  rawMyNotes.forEach((entry, nIdx) => {
    const projectLabel = resolveMyNoteLabel(entry);
    const projectId = asTrimmedText(entry.project_id) || null;
    const projectName = asTrimmedText(entry.project_name) || null;
    const projectDomain = asTrimmedText(entry.project_domain) || null;
    const projectDeleted = Boolean(entry.project_deleted);
    for (const rawSn of records<StoredPlaybookMyNotes["step_notes"][number]>(entry.step_notes)) {
      const noteText = asTrimmedText(rawSn.note);
      const snExamples = records<PlaybookExampleArtifact>(rawSn.examples);
      if (!noteText && snExamples.length === 0) continue;
      const attachment: StepNoteAttachment = {
        projectId,
        projectName,
        projectDomain,
        projectDeleted,
        label: projectLabel,
        note: noteText,
        examples: snExamples,
      };
      const sid = asTrimmedText(rawSn.step_id);
      if (sid && renderedStepIds.has(sid)) {
        const list = stepNotesByStepId.get(sid);
        if (list) list.push(attachment);
        else stepNotesByStepId.set(sid, [attachment]);
      } else {
        playbookLevelNotes.push(attachment);
      }
    }

    const ft = record<PlaybookFirstTest>(entry.first_test);
    if (ft) {
      const experiment = asTrimmedText(ft.experiment);
      const ftFacts = [
        fact(`pass-note-${nIdx}`, "workspace.playbooks.firstTest.passSignal", asTrimmedText(ft.pass_signal)),
        fact(`stop-note-${nIdx}`, "workspace.playbooks.firstTest.killCriteria", asTrimmedText(ft.kill_criteria)),
      ].filter((item): item is FactItem => item !== null);
      if (experiment || ftFacts.length > 0) {
        firstTestEntries.push({
          key: `my-ft-${projectId ?? "general"}-${nIdx}`,
          projectId,
          projectName,
          projectDomain,
          projectDeleted,
          label: projectId || projectDeleted ? projectLabel : null,
          experiment,
          facts: ftFacts,
        });
      }
    }

    const runProject = resolveRunProjectLabel(entry);
    for (const run of records<PlaybookPersonalRun>(entry.runs)) {
      const summary = asTrimmedText(run.summary);
      const date = asTrimmedText(run.date);
      if (!summary && !date) continue;
      myNoteRuns.push({
        date,
        ...(runProject
          ? {
              project: runProject,
              projectDomain,
              projectDeleted,
            }
          : {}),
        outcome: run.outcome,
        summary,
        ...(asTrimmedText(run.source_note) ? { sourceNote: asTrimmedText(run.source_note) } : {}),
      });
    }
  });

  const runs: PlaybookDisplayRun[] = myNoteRuns;
  const superseded = record<NonNullable<PlaybookContent["superseded"]>>(content?.superseded);
  const relatedItem = (id: string) => {
    const data = id ? relatedPlaybook?.(id) : null;
    const href = id && relatedHref ? sanitizeRendererHref(relatedHref(id), false) : null;
    return data && asTrimmedText(data.title) && href ? { ...data, id, href } : null;
  };
  const replacement = relatedItem(asTrimmedText(superseded?.by));
  const openRelated = inReadingOrder(records<PlaybookContent["related"][number]>(content?.related)).flatMap((item) => {
    const resolved = relatedItem(asTrimmedText(item.id));
    return resolved
      ? [{ ...resolved, relation: item.relation, why: plainPlaybookText(asTrimmedText(item.why)) }]
      : [];
  });
  const openRelatedIds = new Set(openRelated.map((item) => item.id));
  const lockedRelatedItems = (lockedRelated ?? []).flatMap((item) => {
    const id = asTrimmedText(item.id);
    const title = asTrimmedText(item.title);
    const href = sanitizeRendererHref(item.href, false);
    if (!id || !title || !href || openRelatedIds.has(id)) return [];
    return [{ id, title, href, locked: true as const }];
  });
  const related = [...openRelated, ...lockedRelatedItems];
  const facts = [...overviewFacts, needsFact, isIdea ? null : timeFact, evidenceFact].filter(
    (item): item is FactItem => item !== null,
  );

  const evidence = hasEvidence ? (
    <>
      {stats ? (
        <PlaybookStatsPanel stats={stats} statsScale={statsScale} editorial formatters={formatters} />
      ) : null}
      <EvidenceList
        proof={cases}
        caseReports={caseReports}
        examples={examples}
        cite={cite}
        slug={playbook.slug}
        onInspect={onInspect}
        formatters={formatters}
      />
      {isClaim ? <ComparisonTable table={table} cite={cite} /> : null}
    </>
  ) : null;

  const flat = {
    mechanism: content ? "" : asTrimmedText(detail?.mechanismMd),
    prerequisites: content ? [] : asTextList(detail?.prerequisites),
    steps: content ? [] : (detail?.steps ?? []),
    boundaries: content ? [] : asTextList(detail?.boundaries),
    risks: content ? "" : asTrimmedText(detail?.risksMd),
    body: content ? "" : asTrimmedText(detail?.bodyMarkdown),
  };
  const hasFlatParts = Boolean(
    flat.mechanism || flat.prerequisites.length || flat.steps.length || flat.boundaries.length || flat.risks,
  );
  const flatNumbered = flat.steps.length > 1;
  const FlatListTag = flatNumbered ? "ol" : "div";
  const FlatItemTag = flatNumbered ? "li" : "div";

  const safeBackHref = sanitizeRendererHref(backHref, false);
  const showTopBar = Boolean(!hideTopLine && (railTopSlot || safeBackHref || headerActionsSlot));
  const lead = plainPlaybookText(asTrimmedText(playbook.summary));
  const updated = asTrimmedText(updatedAt) || asTrimmedText(playbook.updatedAt);
  const risingSites = playbook.risingSitesCount ?? 0;
  const customTags = asTextList(playbook.customTags);
  const hasMarks = Boolean(playbook.isSample || risingSites > 0 || tags.length || customTags.length);
  const hasInlineSlots = Boolean(
    actionBridgeSlot || statusSelectorSlot || (hideTopLine && headerActionsSlot),
  );

  return (
    <div className={joinClasses("qw-ui qw-playbook qw-playbook--detail", className)}>
      <CiteScope as="div" className="qw-pb-cite-scope">
        {/* The main category goes on the whole page, so a host that colors categories can color the page by it */}
        <article
          className="qw-pb-article"
          data-entry-kind={isClaim ? "claim_check" : "tactic"}
          data-tag-group={tags[0]?.groupId ?? undefined}
        >
          {showTopBar ? (
            <div className="qw-pb-top-line">
              <div className="qw-pb-top-left">
                {railTopSlot ??
                  (safeBackHref ? (
                    <RendererLink href={safeBackHref} className="qw-pb-back-link">
                      <ArrowLeft size={14} aria-hidden="true" />
                      <span>{backLabel || t("workspace.playbooks.back")}</span>
                    </RendererLink>
                  ) : null)}
              </div>
              {headerActionsSlot ? (
                <div className="qw-pb-top-actions" data-slot="header-actions">
                  {headerActionsSlot}
                </div>
              ) : null}
            </div>
          ) : null}

          <header className="qw-pb-overview">
            <TitleTag className="qw-pb-detail-title">{playbook.title}</TitleTag>
            {hasMarks || updated || hasInlineSlots ? (
              <div className="qw-pb-meta-line">
                {hasMarks ? (
                  <div className="qw-pb-meta-left">
                    {playbook.isSample ? (
                      <span className="qw-pb-sample-badge" data-sample="true">
                        {t("workspace.playbooks.freeSample")}
                      </span>
                    ) : null}
                    {risingSites > 0 ? (
                      <span className="qw-pb-rising-badge" data-rising-sites={risingSites}>
                        {t("workspace.playbooks.risingSites", { count: risingSites })}
                      </span>
                    ) : null}
                    <TagPills tags={tags} customTags={customTags} />
                  </div>
                ) : null}
                {updated ? (
                  <span className="qw-pb-ver-meta">
                    {t("workspace.playbooks.updatedOn", { date: formatters.formatDate(updated) })}
                  </span>
                ) : null}
                {hasInlineSlots ? (
                  <div className="qw-pb-inline-slots">
                    {actionBridgeSlot}
                    {statusSelectorSlot}
                    {hideTopLine ? headerActionsSlot : null}
                  </div>
                ) : null}
              </div>
            ) : null}
            {lead ? <p className="qw-pb-lead">{lead}</p> : null}
          </header>

          {status === "superseded" ? (
            <div className="qw-pb-banner" role="status" data-banner-kind="superseded">
              <ShieldAlert size={16} aria-hidden="true" />
              <div>
                <strong>{t("workspace.playbooks.supersededTitle")}</strong>
                {asTrimmedText(superseded?.reason)
                  ? paragraph(asTrimmedText(superseded?.reason), "superseded")
                  : null}
                {replacement ? (
                  <RendererLink href={replacement.href} className="qw-pb-link">
                    {replacement.title}
                  </RendererLink>
                ) : null}
              </div>
            </div>
          ) : null}

          <FactGrid
            items={facts}
            kind={isClaim ? "claim" : "at-a-glance"}
            rows
            className="qw-pb-glance"
          />

          {accessNoticeSlot ? <div className="qw-access-notice">{accessNoticeSlot}</div> : null}
          {sidebarExtraSlot ? (
            <div className="qw-pb-extra-slot" data-slot="sidebar-extra">
              {sidebarExtraSlot}
            </div>
          ) : null}

          {runs.length > 0 || (isPrivate && myRunsActionSlot)
            ? section(
                "my-runs",
                t("workspace.playbooks.myRuns.heading"),
                <RunLog runs={runs} actionSlot={myRunsActionSlot} cite={cite} formatters={formatters} />,
              )
            : null}

          {note
            ? section(
                "note",
                t("workspace.playbooks.notesHeading"),
                <div className="qw-pb-prose">
                  <WorkspaceMarkdown text={note} />
                </div>,
              )
            : null}

          {isClaim ? (
            evidence
              ? section("claim-evidence", t("workspace.playbooks.secClaimEvidence"), evidence)
              : null
          ) : (
            <>
              {reasons.length > 0 || flow.length >= 2
                ? section(
                    "why",
                    t("workspace.playbooks.secWhy"),
                    <>
                      {reasons.map((text, idx) => paragraph(text, `why-${idx}`))}
                      <FlowStrip steps={flow} cite={cite} />
                    </>,
                  )
                : null}
              {content && evidence
                ? section("examples", t("workspace.playbooks.secExamples"), evidence)
                : null}
              {hasComparisonRows(table)
                ? section(
                    "comparison",
                    tableHeading,
                    <ComparisonTable table={table} cite={cite} hideCaption />,
                  )
                : null}
            </>
          )}

          {objections.length > 0
            ? section(
                "objections",
                t("workspace.playbooks.secObjections"),
                <ObjectionList objections={objections} cite={cite} />,
              )
            : null}

          {steps.length > 0
            ? section(
                "how-to",
                howToHeading(steps.length),
                <>
                  {prerequisites ? (
                    <p className="qw-pb-text qw-pb-need" data-subsection="prerequisites">
                      <strong>{t("workspace.playbooks.howTo.prerequisites")}</strong>
                      {cited(prerequisites, "need")}
                    </p>
                  ) : null}
                  <StepList
                    steps={steps}
                    cite={cite}
                    HeadingTag={StepTag}
                    stepNotesByStepId={stepNotesByStepId}
                  />
                </>,
              )
            : null}

          {playbookLevelNotes.length > 0
            ? section(
                "my-notes",
                t("workspace.playbooks.myNotes.heading"),
                <div className="qw-pb-my-notes-list">
                  {playbookLevelNotes.map((noteItem, idx) => (
                    <MyNoteCard
                      key={`pb-note-${noteItem.projectId ?? "general"}-${idx}`}
                      item={noteItem}
                      scopeKey={`pb-note-${idx}`}
                      cite={cite}
                      placement="playbook"
                    />
                  ))}
                </div>,
              )
            : null}

          {firstTestEntries.length > 0
            ? section(
                "first-test",
                t("workspace.playbooks.firstTest.heading"),
                <div className="qw-pb-first-tests">
                  {firstTestEntries.map((entry) => (
                    <div key={entry.key} className="qw-pb-first-test-item">
                      {entry.label ? (
                        <p className="qw-pb-my-note-label qw-pb-first-test-project">
                          {entry.projectId && !entry.projectDeleted ? (
                            <ProjectMark
                              name={entry.projectName || entry.label}
                              domain={entry.projectDomain}
                            />
                          ) : null}
                          <span>{entry.label}</span>
                        </p>
                      ) : null}
                      {entry.experiment ? paragraph(entry.experiment, `test-${entry.key}`) : null}
                      <FactGrid items={entry.facts} kind="first-test-lines" />
                    </div>
                  ))}
                </div>,
              )
            : null}

          {exceptions
            ? section(
                "exceptions",
                t("workspace.playbooks.secExceptions"),
                paragraph(exceptions, "exceptions"),
              )
            : null}

          {flat.mechanism
            ? section(
                "mechanism",
                t("workspace.playbooks.secWhy"),
                <div className="qw-pb-prose">
                  <WorkspaceMarkdown text={flat.mechanism} />
                </div>,
              )
            : null}
          {!content && evidence ? section("examples", t("workspace.playbooks.secExamples"), evidence) : null}
          {flat.prerequisites.length > 0 || flat.steps.length > 0
            ? section(
                "flat-steps",
                howToHeading(flat.steps.length),
                <>
                  {flat.prerequisites.length > 0 ? (
                    <p className="qw-pb-text qw-pb-need">
                      <strong>{t("workspace.playbooks.howTo.prerequisites")}</strong>
                      {flat.prerequisites.join(t("workspace.playbooks.listSeparator"))}
                    </p>
                  ) : null}
                  <FlatListTag className={joinClasses(flatNumbered && "qw-pb-marked-list", "qw-pb-steps")}>
                    {flat.steps.map((step, idx) => (
                      <FlatItemTag
                        key={`flat-step-${idx}`}
                        className={flatNumbered ? "qw-pb-item-row-marked" : undefined}
                      >
                        {flatNumbered ? (
                          <span className="qw-pb-marker" aria-hidden="true">
                            {idx + 1}
                          </span>
                        ) : null}
                        <div className="qw-pb-item-content">
                          {flatNumbered || asTrimmedText(step.detailMd) ? (
                            <>
                              <StepTag className="qw-pb-step-title">{step.title}</StepTag>
                              <div className="qw-pb-prose">
                                <WorkspaceMarkdown text={step.detailMd} />
                              </div>
                            </>
                          ) : (
                            <p className="qw-pb-text">{step.title}</p>
                          )}
                        </div>
                      </FlatItemTag>
                    ))}
                  </FlatListTag>
                </>,
              )
            : null}
          {flat.boundaries.length > 0 || flat.risks
            ? section(
                "flat-limits",
                t("workspace.playbooks.boundariesHeading"),
                <div className="qw-pb-prose">
                  {flat.boundaries.length > 0 ? (
                    <ul>
                      {flat.boundaries.map((line, idx) => (
                        <li key={`limit-${idx}`}>{line}</li>
                      ))}
                    </ul>
                  ) : null}
                  {flat.risks ? <WorkspaceMarkdown text={flat.risks} /> : null}
                </div>,
              )
            : null}
          {!hasFlatParts && flat.body ? (
            <section className="qw-pb-section" data-section-kind="markdown-fallback">
              <div className="qw-pb-prose">
                <WorkspaceMarkdown text={flat.body} />
              </div>
            </section>
          ) : null}

          {related.length > 0 || relatedNoteSlot || cite.entries.size > 0 || reports.length > 0 ? (
            <footer className="qw-pb-closing">
              {related.length > 0 || relatedNoteSlot
                ? section(
                    "related",
                    t("workspace.playbooks.relatedHeading"),
                    <>
                      {related.length > 0 ? (
                        <RelatedPlaybooks key={playbook.slug} items={related} />
                      ) : null}
                      {relatedNoteSlot}
                    </>,
                  )
                : null}
              {cite.entries.size > 0 || reports.length > 0
                ? section(
                    "sources",
                    t("workspace.playbooks.secSources"),
                    <SourceList
                      entries={[...cite.entries.values()]}
                      reports={reports}
                      formatters={formatters}
                    />,
                  )
                : null}
            </footer>
          ) : null}
        </article>
      </CiteScope>
    </div>
  );
}
