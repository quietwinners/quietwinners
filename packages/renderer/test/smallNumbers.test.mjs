// Numbers that two decimals cannot hold, such as a price per minute or per token.
import assert from "node:assert/strict";
import test from "node:test";

import { amountText, compactNumber, joinAmount } from "../dist/report/coverModel.js";
import { formatDecimal, formatMoney, fractionDigits } from "../dist/report/lib/format.js";
import { formatShare, purchaseRange, storePrice } from "../dist/report/model.js";
import { channelParts } from "../dist/report/Traffic.js";
import { printed } from "./printed.mjs";

const plain = (text) => text.replace(/\u00a0/g, " ");
const written = (quantity, language = "en", style = "card") =>
  plain(joinAmount(amountText(quantity, language, style)));
const usd = (value, language, extra) =>
  written({ value, unit: "currency_amount", currency: "USD", ...extra }, language);
/** Text of a figure as readers see it, with a bar between its pieces. */
const textOf = (figure) =>
  plain(printed(figure).replace(/<[^>]+>/g, "|").replace(/\u2060/g, "")).replace(/\|+/g, "|");
const item = (label, value, extra) => ({
  label,
  value,
  unit: "currency_amount",
  currency: "USD",
  qualifier: "exact",
  status: "verified",
  source: [],
  ...extra,
});

test("a price below a cent keeps three significant digits in every language", () => {
  const prices = [0.003, 0.0108, 0.02469, 0.1625, 0.0000167];
  for (const [language, expected] of [
    ["en", ["$0.003", "$0.0108", "$0.0247", "$0.163", "$0.0000167"]],
    ["zh-Hans", ["$0.003", "$0.0108", "$0.0247", "$0.163", "$0.0000167"]],
    ["zh-Hant", ["$0.003", "$0.0108", "$0.0247", "$0.163", "$0.0000167"]],
    ["ja", ["$0.003", "$0.0108", "$0.0247", "$0.163", "$0.0000167"]],
    ["ko", ["$0.003", "$0.0108", "$0.0247", "$0.163", "$0.0000167"]],
    ["es", ["0,003 $", "0,0108 $", "0,0247 $", "0,163 $", "0,0000167 $"]],
    ["pt-BR", ["$ 0,003", "$ 0,0108", "$ 0,0247", "$ 0,163", "$ 0,0000167"]],
  ])
    assert.deepEqual(prices.map((price) => usd(price, language)), expected, language);
  assert.equal(usd(0.003, "en", { per: "minute" }), "$0.003/min");
  assert.equal(usd(0.003, "zh-Hans", { per: "minute" }), "$0.003/\u5206\u949f");
  assert.equal(usd(-0.003, "en"), "-$0.003");
  assert.equal(plain(formatMoney(0.0034, "CHF", "en", true)), "CHF 0.0034");
  assert.equal(plain(formatMoney(0.0034, "BTCX", "en", true)), "BTCX 0.0034");
});

test("amounts that two decimals can hold are written as ever in every language", () => {
  const amounts = [0, 0.05, 0.5, 9.99, 19, 716.4, 1234.567, 1_200_000];
  for (const [language, expected] of [
    ["en", ["$0", "$0.05", "$0.50", "$9.99", "$19", "$716.40", "$1,234.57", "$1.2M"]],
    ["zh-Hans", ["$0", "$0.05", "$0.50", "$9.99", "$19", "$716.40", "$1,234.57", "$120 \u4e07"]],
    ["zh-Hant", ["$0", "$0.05", "$0.50", "$9.99", "$19", "$716.40", "$1,234.57", "$120 \u842c"]],
    ["ja", ["$0", "$0.05", "$0.50", "$9.99", "$19", "$716.40", "$1,234.57", "$120\u4e07"]],
    ["ko", ["$0", "$0.05", "$0.50", "$9.99", "$19", "$716.40", "$1,234.57", "$120\ub9cc"]],
    ["es", ["0 $", "0,05 $", "0,50 $", "9,99 $", "19 $", "716,40 $", "1234,57 $", "1,2 M $"]],
    ["pt-BR", ["$ 0", "$ 0,05", "$ 0,50", "$ 9,99", "$ 19", "$ 716,40", "$ 1.234,57", "$ 1,2 mi"]],
  ])
    // Engines differ in the space Spanish has between a shortened amount and its symbol: "1,2 M$"
    assert.deepEqual(
      amounts.map((amount) => usd(amount, language).replace(/(?<=[a-z])(?=\$)/i, " ")),
      expected,
      language,
    );
});

test("percentages, plain numbers, and both ends of a range follow the same rule", () => {
  assert.equal(written({ value: 0.004, unit: "percent" }), "0.004%");
  assert.equal(written({ value: 0.004, unit: "percent" }, "es"), "0,004 %");
  assert.equal(written({ value: 0.5, unit: "percent" }), "0.5%");
  assert.equal(written({ value: 57.189, unit: "percent" }), "57.19%");
  assert.equal(written({ value: 0.0014, high: 0.0246, unit: "percent" }), "0.0014\u20130.0246%");
  assert.equal(written({ value: 0.0126, unit: "number" }), "0.0126");
  assert.equal(written({ value: 12.345, unit: "number" }), "12.35");
  assert.equal(usd(0.003, "en", { high: 0.01 }), "$0.003\u2013$0.01");
});

test("what a calculation leaves of zero is still written as 0", () => {
  assert.equal(usd(0.3 - 0.1 - 0.2, "en"), "$0");
  assert.equal(usd(0.1 + 0.2, "en"), "$0.30");
  assert.equal(formatDecimal(0.3 - 0.1 - 0.2, "en"), "0");
  assert.equal(fractionDigits(0), 2);
});

test("a unit takes the singular only when 1 is what readers see", () => {
  const days = (value) => written({ value, unit: "days" });
  assert.deepEqual([0.996, 0.9996, 1, 1.004].map(days), ["0.996 days", "1 day", "1 day", "1 day"]);
});

test("axes and labels of a line keep small steps apart", () => {
  assert.deepEqual([0, 0.0005, 0.001, 0.0015].map((value) => compactNumber(value, "en")), [
    "0",
    "0.0005",
    "0.001",
    "0.0015",
  ]);
  assert.deepEqual([0.25, 1.2345, 12_345].map((value) => compactNumber(value, "en")), ["0.25", "1.235", "12.3K"]);
});

test("number cards, bars, calculations, and lines all write a small price in full", () => {
  const cards = textOf({
    type: "kpis",
    fig_id: "costs",
    title: "Costs",
    items: [
      item("Mini model", 0.003, { per: "minute", delta: { value: -0.0015, unit: "currency_amount", compare_to: "launch" } }),
      item("Full model", 0.006, { per: "minute" }),
      item("Plan", 8, { per: "month" }),
    ],
  });
  assert.match(cards, /Mini model\|↓ \$0\.0015 vs launch\|\$0\.003\|\/min\|Full model\|\$0\.006\|\/min\|Plan\|\$8\|\/month/);

  const bars = textOf({
    type: "bars",
    fig_id: "prices",
    title: "Prices",
    unit: "currency_amount",
    currency: "USD",
    per: "minute",
    order: "value",
    items: [item("Mini model", 0.003), item("Full model", 0.006)],
  });
  assert.match(bars, /Unit: USD\/min\|Full model\|0\.006\|Mini model\|0\.003\|/);

  const calc = textOf({
    type: "calc",
    fig_id: "cost",
    title: "Cost",
    rows: [
      {
        name: "",
        terms: [item("Minutes", 2, { unit: "minutes", currency: undefined }), item("Price", 0.003, { per: "minute" })],
        ops: ["*"],
        result: item("Cost of a recording", 0.006),
      },
    ],
  });
  assert.match(calc, /2 minutes\|Minutes\|×\|\$0\.003\/min\|Price\|=\|\$0\.006\|Cost of a recording/);

  const line = textOf({
    type: "line",
    fig_id: "price",
    title: "Price",
    unit: "currency_amount",
    currency: "USD",
    per: "minute",
    status: "verified",
    source: [],
    items: [
      { x: "2026-09", y: 0.006 },
      { x: "2026-10", y: 0.0045 },
      { x: "2026-11", y: 0.0015 },
    ],
  });
  for (const label of ["0.006", "0.0015"]) assert.ok(line.includes(`|${label}|`), `${label} in ${line}`);
});

test("prices in app stores stay as they are", () => {
  const app = (price_amount, extra) => ({ price_amount, currency: "USD", ...extra });
  assert.deepEqual([0, 0.99, 2.5, 4].map((price) => storePrice(app(price), "en")), ["Free", "$0.99", "$2.50", "$4"]);
  assert.equal(purchaseRange(app(null, { in_app_purchase_range: { low: 0.5, high: 99.99 } }), "en"), "$0.50\u2013$99.99 per item");
});

test("a share too small for one decimal is less than 0.1%, and only nothing at all is 0%", () => {
  const shares = [0, 0.0001, 0.03, 0.0499, 0.05, 0.4, 1.6, 9.96, 57.6];
  for (const [language, tiny, expected] of [
    ["en", "<0.1%", ["0.1%", "0.4%", "1.6%", "10%", "58%"]],
    ["zh-CN", "<0.1%", ["0.1%", "0.4%", "1.6%", "10%", "58%"]],
    ["zh-TW", "<0.1%", ["0.1%", "0.4%", "1.6%", "10%", "58%"]],
    ["ja", "<0.1%", ["0.1%", "0.4%", "1.6%", "10%", "58%"]],
    ["ko", "<0.1%", ["0.1%", "0.4%", "1.6%", "10%", "58%"]],
    ["es", "<0,1 %", ["0,1 %", "0,4 %", "1,6 %", "10 %", "58 %"]],
    ["pt-BR", "<0,1%", ["0,1%", "0,4%", "1,6%", "10%", "58%"]],
  ])
    assert.deepEqual(
      shares.map((share) => plain(formatShare(share, language))),
      [language === "es" ? "0 %" : "0%", tiny, tiny, tiny, ...expected],
      language,
    );
});

test("the channel mix and a share figure keep their smallest parts", () => {
  const mix = channelParts(
    [
      { channel: "direct", share: 0.61 },
      { channel: "search", share: 0.36 },
      { channel: "search_organic", share: 0.3597 },
      { channel: "search_paid", share: 0.0003 },
      { channel: "social", share: 0.002 },
      { channel: "mail", share: 0.0001 },
    ],
    "en",
  );
  assert.deepEqual(
    mix.map((part) => part.note),
    [undefined, "Includes Organic search 36%, Paid search <0.1%", "Includes Social 0.2%, Email <0.1%"],
  );

  const stars = textOf({
    type: "share",
    fig_id: "stars",
    title: "Stars",
    status: "verified",
    items: [
      { label: "5 stars", share: 99.97, source: [] },
      { label: "4 stars", share: 0.03, source: [] },
      { label: "3 stars", share: 0, source: [] },
    ],
  });
  assert.match(stars, /5 stars\|100%\|4 stars\|&lt;0\.1%\|3 stars\|0%/);
});
