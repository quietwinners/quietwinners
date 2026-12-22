// The example calls in tools/text/*.md, and what a server would say to each one as it is written.
import {
  checkFinding,
  checkLengths,
  checkQueryItems,
  confirmPlanProblems,
  defaultRegistry,
  figureShapeProblems,
  isPostRef,
  normalizeScope,
  queryKind,
  saveCallProblems,
  textProblems,
  validateToolArguments,
} from '../../packages/core/dist/index.js';

const SECTIONS = ['Description', 'Local description'];
const reg = defaultRegistry();

/** Every example call of a tool, in order: one JSON object per line of a ```json block. */
export function toolExamples(sections) {
  const examples = [];
  for (const section of SECTIONS) {
    const body = sections.get(section)?.body ?? '';
    const lines = [...body.matchAll(/```json\n([\s\S]*?)```/g)].flatMap((m) => m[1].split('\n').filter((line) => line.trim()));
    lines.forEach((line, i) => examples.push({ section, number: i + 1, line }));
  }
  return examples;
}

const field = ({ path, problem }) => (path ? `${path}: ${problem}` : problem);

function recordProblems(args) {
  // Evidence ids and post numbers stand for what earlier calls returned; a temporary ref has to be in the call
  const own = new Map((args.evidence ?? []).map((e) => [e.ref, e.kind]));
  const evidence = (ref) => {
    if (own.has(ref)) return { found: true, kind: own.get(ref) };
    return /^e[1-9]\d*$/.test(ref) || isPostRef(ref) ? { found: true, kind: 'quote' } : { found: false };
  };
  return (args.findings ?? []).flatMap((finding, index) => {
    const question = reg.questions.get(finding.question);
    if (!question) return [`findings[${index}].question: "${finding.question}" is not in the registry`];
    const verdict = checkFinding(question, finding, { index, rejectionLimitReached: false, evidence, candidateIds: null, postsSearched: true });
    return verdict.accepted ? [] : verdict.problems.map(field);
  });
}

function draftProblems(args) {
  // Any evidence id stands for one that exists
  const known = { has: () => true };
  return [
    ...saveCallProblems(args),
    ...figureShapeProblems(args.figures ?? []),
    ...textProblems(args, known),
    ...checkLengths(args, args.language ?? 'en').hard,
  ].map(field);
}

function directQueryProblems(args, section) {
  const problems = args.questions.flatMap((id) => {
    if (reg.questions.get(id)?.kind !== 'data') return [`questions: "${id}" is not a data question`];
    return args.params || queryKind(reg, id) === 'on_demand' ? checkQueryItems(reg, id, [args.params ?? {}]).map(field) : [];
  });
  // The cloud version turns a call without a cap down; a self-hosted server answers it with a quote
  if (section === 'Description' && args.max_credits === undefined) problems.push('max_credits: required by the cloud version');
  return problems;
}

/** Rules a tool applies on top of its schema. The tools left out have none, or only ones that need stored data. */
const RULES = {
  plan_teardown: (args) => {
    const scope = normalizeScope(reg, { mode: args.mode, focus: args.focus, forceRefreshQuestions: args.force_refresh_questions });
    return scope.ok ? [] : scope.problems.map(field);
  },
  confirm_teardown_plan: (args) => confirmPlanProblems(args).map(field),
  query_data_source: (args) => checkQueryItems(reg, args.question, args.items).map(field),
  query_site_data: directQueryProblems,
  record_findings: recordProblems,
  save_teardown_report: draftProblems,
};

/** What is wrong with the examples of one tool; empty when a server would take each of them. */
export function exampleProblems(tool, sections) {
  return toolExamples(sections).flatMap(({ section, number, line }) => {
    const where = `tools/text/${tool}.md ${section}: example ${number}`;
    let args;
    try {
      args = JSON.parse(line);
    } catch {
      return [`${where}: not a JSON object on one line`];
    }
    const problems = validateToolArguments(tool, args)?.map(field) ?? RULES[tool]?.(args, section) ?? [];
    return problems.map((problem) => `${where}: ${problem}`);
  });
}
