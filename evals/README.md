# Evals

Thirty-four requests to try this plugin on with `claude plugin eval`: three for each of the ten skills, and four that none of the skills should take. Each case checks that Claude opens the right skill and takes the right first steps, such as naming a price and waiting for a yes.

The files in `mocks/` stand in for the Quiet Winners server, so a run reads no live data and spends no credits. It does call a model on your Claude account. Every site in the cases is made up.

The command only finds cases inside the folder of the plugin, and everyone who installs the plugin gets that whole folder. So the cases live here, and a run puts the two together in a temporary folder. Run the suite from the root of the repository, once for each model you care about (Claude Code 2.1.269 or later, signed in):

```bash
suite=$(mktemp -d)
cp -R plugin/. evals "$suite"
claude plugin eval "$suite" --model sonnet --judge-model haiku --runs 1 --ablation none --no-publish --max-cost-usd 3 --output-dir evals/results
```

- `--runs 1` is a first look. Leave it out before you trust a change: each case then runs three times.
- `--ablation none` skips the runs without the plugin, which have no server to answer from.
- `--no-publish` keeps the report on your machine, and `--max-cost-usd` stops the suite once its estimate reaches that amount.
- `--output-dir` keeps the results in this repository, in a folder git ignores.
- Add `--case 'teardown-*'` to run part of the suite.

`npm run build` writes `mocks/quietwinners/_tools.json` from the contract. `npm run check` fails when a mock no longer looks like what its tool returns, or a grader names a tool that is not mocked.
