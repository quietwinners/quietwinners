// Tests for scripts/check-examples.mjs. Each test writes a fictional sample teardown for example.com
// into a temporary copy of the repository, changes one thing and runs the check there.
// Run with: node --test scripts/test/*.test.mjs
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
// These tests also run inside git hooks (the pre-commit hook runs npm run check). A hook exports
// GIT_DIR, GIT_INDEX_FILE and friends; child processes get them removed so nothing they run can act
// on the repository being committed.
const ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

function copy() {
  const dir = mkdtempSync(join(tmpdir(), 'examples-test-'));
  made.push(dir);
  for (const part of ['scripts', 'contract', 'registry', 'packages/core/dist/lengthLimits.js']) cpSync(join(ROOT, part), join(dir, part), { recursive: true });
  cpSync(join(ROOT, 'package.json'), join(dir, 'package.json'));
  return dir;
}
const run = (dir) => {
  const r = spawnSync(process.execPath, [join(dir, 'scripts', 'check-examples.mjs')], { cwd: dir, encoding: 'utf8', env: ENV });
  return { status: r.status, out: `${r.stdout}\n${r.stderr}` };
};

const sample = () => ({
  draft: {
    language: 'en',
    one_pager: {
      headline: 'A simple invoicing tool makes money from small teams',
      intro: 'Example.com lets freelancers fill in an invoice and send it as a PDF. It is free for three clients and costs $12 a month after that [e1].',
      how_it_grew: 'Freelancers find it when they search for invoice templates, and search still brings most of its visits [e1].',
      what_it_earns: 'Paid plans start at $12 a month, as the pricing page shows [e1].',
      build_your_own: 'One person with an AI coding assistant could ship a first paid version in a few weeks [e2]. The main risk is that most visits depend on search rankings [e1].',
    },
    chapters: [
      {
        key: 'demand',
        title: 'Users and revenue',
        subtitle: 'Paid plans start at twelve dollars',
        sections: [
          {
            heading: 'Prices are public',
            body: 'Example.com lists its plans on the pricing page [e1].\n\n[fig:plans]\n\nUsers praise the editor [e2].\n\n[fig:voices]',
            takeaway: 'Pricing is simple [e1].',
          },
        ],
      },
    ],
    figures: [
      { id: 'plans', chapter: 'demand', kind: 'table', title: 'Plans and prices', columns: ['Plan', 'Price'], rows: [{ label: 'Pro', cells: [{ text: 'Pro' }, { ref: 'f:pricing-plans' }] }] },
      { id: 'voices', chapter: 'demand', kind: 'quotes', title: 'What users say', refs: ['e2'] },
    ],
  },
  evidence: [
    { id: 'e1', kind: 'quote', url: 'https://example.com/pricing', quote: 'Pro: $12 per month' },
    { id: 'e2', kind: 'quote', url: 'https://example.com/reviews', quote: 'The editor is fast and clear.' },
  ],
  findings: [
    {
      finding_id: 'pricing-plans',
      question: 'pricing.plans',
      level: 'quick',
      status: 'supported',
      claim_type: 'verified',
      value: [{ plan: 'Pro', price: 12, currency: 'USD', period: 'month' }],
      statement: 'Example.com charges $12 a month for its Pro plan.',
      evidence: ['e1'],
    },
  ],
});

function write(dir, s) {
  const folder = join(dir, 'examples', 'sample');
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'draft.json'), JSON.stringify(s.draft, null, 2));
  writeFileSync(join(folder, 'evidence.json'), JSON.stringify(s.evidence, null, 2));
  if (s.findings) writeFileSync(join(folder, 'findings.json'), JSON.stringify(s.findings, null, 2));
}
const checked = (mutate) => {
  const dir = copy();
  const s = sample();
  mutate?.(s);
  write(dir, s);
  return run(dir);
};
const section = (s) => s.draft.chapters[0].sections[0];
// Adds a figure to the draft and places it in the first section.
const withFigure = (s, figure) => {
  s.draft.figures.push(figure);
  section(s).body += `\n\n[fig:${figure.id}]`;
};
// Adds a calc figure (visits a month divided by team size).
const withCalc = (s, change) => {
  const calc = {
    id: 'per-person',
    chapter: 'demand',
    kind: 'calc',
    title: 'Visits for each person on the team',
    rows: [
      { label: 'Visits a month', cells: [{ ref: 'b:traffic.visits' }] },
      { label: 'People on the team', cells: [{ ref: 'b:team_data.headcount' }] },
    ],
    ops: ['/'],
    result: { label: 'Visits a month for each person', unit: 'number' },
  };
  change?.(calc);
  withFigure(s, calc);
};
// Adds a metric card figure whose one cell can be changed.
const withKpis = (s, cell) => withFigure(s, { id: 'size', chapter: 'demand', kind: 'kpis', title: 'A small site', rows: [{ label: 'Visits a month', cells: [cell] }] });

test('the check is skipped while there are no examples', () => {
  const r = run(copy());
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /skipped: no examples yet/);
});

test('long text the official reports use still passes', () => {
  const r = checked((s) => {
    s.draft.chapters[0].subtitle = 'S'.repeat(90);
    section(s).takeaway = `${'T'.repeat(390)} [e1]`;
    s.draft.figures[0].rows[0].label = 'L'.repeat(80);
    s.draft.figures[0].rows[0].cells[0].text = 'C'.repeat(200);
  });
  assert.equal(r.status, 0, r.out);
});

test('a valid sample passes', () => {
  const r = checked();
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /Example check passed: 1 example/);
});

test('a calc figure passes with two to four rows and one op fewer', () => {
  for (const extra of [0, 1, 2]) {
    const r = checked((s) => withCalc(s, (c) => {
      for (let i = 0; i < extra; i += 1) {
        c.rows.push({ label: `Factor ${i + 1}`, cells: [{ ref: 'b:traffic.visits' }] });
        c.ops.push('*');
      }
    }));
    assert.equal(r.status, 0, `${extra + 2} rows: ${r.out}`);
  }
});

test('a calc figure passes with a constant beside a number from site research', () => {
  const r = checked((s) => withCalc(s, (c) => {
    c.rows = [
      { label: 'Visits a month', cells: [{ ref: 'b:traffic.visits' }] },
      { label: 'Months in a year', cells: [{ value: 12 }] },
    ];
    c.ops = ['*'];
    c.result = { label: 'Visits a year', unit: 'number' };
  }));
  assert.equal(r.status, 0, r.out);
});

test('number figures pass with findings and data questions, and table cells still take quotes', () => {
  for (const [name, mutate] of [
    ['a metric from a data question', (s) => withKpis(s, { ref: 'b:traffic.visits' })],
    ['a metric from a finding', (s) => withKpis(s, { ref: 'f:pricing-plans' })],
    ['a quote in a table cell', (s) => { s.draft.figures[0].rows[0].cells[0] = { ref: 'e1' }; }],
  ]) {
    const r = checked(mutate);
    assert.equal(r.status, 0, `${name}: ${r.out}`);
  }
});

test('a sub-item not found passes when the finding lists every required source', () => {
  const r = checked((s) => {
    s.findings.push({
      finding_id: 'pricing-terms',
      question: 'pricing.terms',
      level: 'deep',
      status: 'supported',
      claim_type: 'verified',
      value: 'Refunds within 14 days; monthly renewal.',
      statement: 'The terms promise refunds within 14 days.',
      evidence: ['e1'],
      sub_items: [
        { id: 'refund', answer: 'Refunds within 14 days.', evidence: ['e1'] },
        { id: 'trial', answer: 'No free trial.', evidence: ['e1'] },
        { id: 'renewal', answer: 'Renews every month.', evidence: ['e1'] },
        { id: 'practice', status: 'not_found', answer: 'No user reports about refunds were found.' },
      ],
      search_scope: { source_types: ['pricing_page', 'community', 'review_sites'], queries: ['example.com refund'] },
    });
  });
  assert.equal(r.status, 0, r.out);
});

for (const [name, mutate, pattern] of [
  ['a citation of evidence that does not exist', (s) => { section(s).body += ' More [e9].'; }, /cites e9, which is not in evidence\.json/],
  ['evidence ids in the headline', (s) => { s.draft.one_pager.headline += ' [e1]'; }, /one_pager\.headline carries no evidence ids/],
  ['a figure in the one-page conclusion', (s) => { s.draft.one_pager.intro += ' [fig:plans]'; }, /one_pager\.intro cannot show figures/],
  ['a one-page conclusion over 260 words', (s) => { s.draft.one_pager.build_your_own = `${'word '.repeat(260)}[e1]`; }, /one_pager has \d+ words, over the limit of 260/],
  ['a chapter subtitle over 90 characters', (s) => { s.draft.chapters[0].subtitle = 'S'.repeat(91); }, /subtitle is longer than 90 characters/],
  ['a section heading over 60 characters', (s) => { section(s).heading = 'H'.repeat(61); }, /heading is longer than 60 characters/],
  ['a figure placed twice', (s) => { section(s).body += '\n\n[fig:plans]'; }, /\(plans\): placed 2 times/],
  ['a figure that is never placed', (s) => { section(s).body = section(s).body.replace('\n\n[fig:voices]', ''); }, /\(voices\): not placed/],
  ['a calc figure without ops', (s) => withCalc(s, (c) => { delete c.ops; }), /\(per-person\): "ops" goes with kind calc, and only with it/],
  ['ops on a figure that is not calc', (s) => { s.draft.figures[0].ops = ['+']; }, /\(plans\): "ops" goes with kind calc, and only with it/],
  ['a calc figure with an empty ops list', (s) => withCalc(s, (c) => { c.ops = []; }), /ops: fewer than 1 item$/m],
  ['a calc figure with four ops', (s) => withCalc(s, (c) => {
    for (let i = 0; i < 3; i += 1) {
      c.rows.push({ label: `Factor ${i + 1}`, cells: [{ ref: 'b:traffic.visits' }] });
      c.ops.push('*');
    }
  }), /ops: more than 3 items/],
  ['a calc figure with as many rows as ops', (s) => withCalc(s, (c) => { c.ops.push('+'); }), /needs one more row than ops; it has 2 rows and 2 ops/],
  ['a calc row with a text cell', (s) => withCalc(s, (c) => { c.rows[1].cells = [{ text: 'Team' }]; }), /rows\[1\] has a text cell; a calc figure shows numbers/],
  ['a calc row with two cells', (s) => withCalc(s, (c) => { c.rows[0].cells.push({ ref: 'b:traffic.visits' }); }), /rows\[0\] of a calc figure must hold exactly one cell$/m],
  ['a calc figure without a result', (s) => withCalc(s, (c) => { delete c.result; }), /\(per-person\): "result" goes with kind calc, and only with it/],
  ['a result on a figure that is not calc', (s) => { s.draft.figures[0].result = { label: 'Price', unit: 'currency_amount' }; }, /\(plans\): "result" goes with kind calc, and only with it/],
  ['a calc result in a unit reports do not use', (s) => withCalc(s, (c) => { c.result.unit = 'weeks'; }), /result\.unit: must be one of/],
  ['a calc result without a label', (s) => withCalc(s, (c) => { delete c.result.label; }), /result: missing "label"/],
  ['a constant of zero', (s) => withCalc(s, (c) => { c.rows[1].cells = [{ value: 0 }]; }), /rows\[1\] holds a constant of 0; constants must be above 0/],
  ['a negative constant', (s) => withCalc(s, (c) => { c.rows[1].cells = [{ value: -12 }]; }), /value: below 0/],
  ['a calc figure made only of constants', (s) => withCalc(s, (c) => { c.rows = [{ label: 'Days', cells: [{ value: 7 }] }, { label: 'Weeks', cells: [{ value: 52 }] }]; }), /needs at least one row that cites a finding \(f:\) or a data question \(b:\)/],
  ['a constant outside a calc figure', (s) => { s.draft.figures[0].rows[0].cells[1] = { value: 12 }; }, /\(plans\): rows\[0\] holds a constant; only calc figures take "value"/],
  ['evidence as a number', (s) => withKpis(s, { ref: 'e1' }), /\(size\): rows\[0\] cites e1, but evidence holds quotes and images, not numbers/],
  ['evidence in a calc figure', (s) => withCalc(s, (c) => { c.rows[1].cells = [{ ref: 'e1' }]; }), /\(per-person\): rows\[1\] cites e1, but evidence holds quotes and images/],
  ['text in a number figure', (s) => withKpis(s, { text: 'Many' }), /\(size\): rows\[0\] has a text cell; a kpis figure shows numbers/],
  ['a cell with both a ref and a constant', (s) => withCalc(s, (c) => { c.rows[1].cells = [{ ref: 'b:team_data.headcount', value: 3 }]; }), /allows at most 1 field\(s\)/],
  ['a figure placed in another chapter', (s) => {
    section(s).body = section(s).body.replace('\n\n[fig:plans]', '');
    s.draft.chapters.push({ key: 'growth', title: 'Growth', sections: [{ heading: 'Search leads', body: 'Search brings visits [e1].\n\n[fig:plans]' }] });
  }, /\(plans\): placed in chapter "growth", but belongs to "demand"/],
  ['a pointer to a figure the draft does not have', (s) => { section(s).body += ' See [fig:missing].'; }, /points to figure "missing"/],
  ['a finding id that no finding has', (s) => { s.draft.figures[0].rows[0].cells[1].ref = 'f:other'; }, /f:other is not in findings\.json/],
  ['a data reference to a research question', (s) => { s.draft.figures[0].rows[0].cells[1].ref = 'b:pricing.plans'; }, /b:pricing\.plans does not name a data question/],
  ['a data reference to a field the answer does not have', (s) => { s.draft.figures[0].rows[0].cells[1].ref = 'b:search.overview.rank'; }, /search\.overview has no field rank/],
  ['plan fields in the draft', (s) => { s.draft.plan_id = 'plan_1'; }, /unknown field "plan_id"/],
  ['a value that does not fit the answer format', (s) => { s.findings[0].value[0].period = 'week'; }, /value\[0\]\.period: must be one of/],
  ['a supported finding without a value', (s) => { delete s.findings[0].value; }, /a supported finding needs "value"/],
  ['a not-found finding without a search scope', (s) => {
    Object.assign(s.findings[0], { status: 'not_found' });
    delete s.findings[0].value;
    delete s.findings[0].claim_type;
  }, /needs "search_scope"/],
  ['a not-found sub-item whose search scope leaves out a required source', (s) => {
    s.findings.push({
      finding_id: 'pricing-terms', question: 'pricing.terms', level: 'deep', status: 'supported', claim_type: 'verified',
      value: 'Refunds within 14 days.', statement: 'The terms promise refunds within 14 days.', evidence: ['e1'],
      sub_items: [
        { id: 'refund', answer: 'Refunds within 14 days.', evidence: ['e1'] },
        { id: 'trial', answer: 'No free trial.', evidence: ['e1'] },
        { id: 'renewal', answer: 'Renews every month.', evidence: ['e1'] },
        { id: 'practice', status: 'not_found', answer: 'No user reports were found.' },
      ],
      search_scope: { source_types: ['pricing_page'], queries: ['example.com refund'] },
    });
  }, /search_scope leaves out the required source community/],
]) {
  test(`the check rejects ${name}`, () => {
    const r = checked(mutate);
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, pattern);
  });
}
