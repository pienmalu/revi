// 外の論文の対象条件
import "./setup";
import assert from "node:assert/strict";
import { test } from "node:test";
import { candidateOf, pageCount, type CrossrefWork } from "../app/lib/acm";

test("ページ欄が範囲のときだけページ数を数える", () => {
  assert.equal(pageCount("446-451"), 6);
  assert.equal(pageCount("1–14"), 14);
  assert.equal(pageCount("12:1-12:28"), 28);
  assert.equal(pageCount("234"), undefined);
  assert.equal(pageCount(""), undefined);
  assert.equal(pageCount(undefined), undefined);
  assert.equal(pageCount("10-3"), undefined);
});

const work = (o: Partial<CrossrefWork> = {}): CrossrefWork => ({
  DOI: "10.1145/3276954.3276962",
  type: "proceedings-article",
  title: ["Live  visualization"],
  "container-title": ["Proceedings of Onward! 2018"],
  page: "72-87",
  issued: { "date-parts": [[2018, 10, 24]] },
  ...o,
});

test("会議録の4ページ以上の論文を候補にする", () => {
  assert.deepEqual(candidateOf(work()), {
    doi: "10.1145/3276954.3276962",
    title: "Live visualization",
    venue: "Proceedings of Onward! 2018",
    year: 2018,
    pages: 16,
  });
  assert.equal(candidateOf(work({ page: "1-3" })), undefined);
  assert.equal(candidateOf(work({ page: "234" })), undefined);
  assert.equal(candidateOf(work({ page: undefined })), undefined);
  assert.equal(candidateOf(work({ DOI: "10.1109/5.771073" })), undefined);
  assert.equal(candidateOf(work({ type: "book-chapter" })), undefined);
});

test("論文誌は、許可した誌名で始まるものだけ", () => {
  const journal = (name: string) =>
    candidateOf(work({ type: "journal-article", "container-title": [name] }));
  assert.ok(journal("Proceedings of the ACM on Human-Computer Interaction"));
  assert.ok(journal("ACM Transactions on Graphics"));
  assert.ok(journal("ACM Computing Surveys"));
  assert.ok(journal("Journal of the ACM"));
  assert.ok(
    journal("ACM Journal on Emerging Technologies in Computing Systems"),
  );
  assert.equal(journal("Communications of the ACM"), undefined);
  assert.equal(journal("Interactions"), undefined);
  assert.equal(journal("XRDS: Crossroads"), undefined);
  assert.equal(journal("ACM SIGSOFT Software Engineering Notes"), undefined);
});
