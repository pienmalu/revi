// PDF からのアブストラクトの切り出し
import "./setup";
import assert from "node:assert/strict";
import { test } from "node:test";
import { abstractOf, analyzePdf } from "../app/lib/analyze";
import { makePdf } from "./pdf";

test("見出しから次の見出しの直前までを切り出す", () => {
  assert.equal(
    abstractOf([
      "A Study of Things",
      "Hana Mihon",
      "ABSTRACT",
      "We study things in a labora-",
      "tory and report two findings.",
      "CCS CONCEPTS",
      "• Human-centered computing",
    ]),
    "We study things in a laboratory and report two findings.",
  );
});

test("見出しと同じ行に本文が続く形も拾う", () => {
  assert.equal(
    abstractOf([
      "Abstract—We propose a method.",
      "It works well.",
      "Index Terms—UAV, localization",
    ]),
    "We propose a method. It works well.",
  );
  assert.equal(
    abstractOf([
      "概要：本研究では手法を提案する．",
      "評価の結果を示す．",
      "1. はじめに",
    ]),
    "本研究では手法を提案する．評価の結果を示す．",
  );
});

test("字間の空いた見出しと、和文のあとの英文アブストラクト", () => {
  assert.equal(
    abstractOf([
      "あ ら ま し 災害時の通信を扱う．",
      "キーワード 無線，位置推定",
    ]),
    "災害時の通信を扱う．",
  );
  assert.equal(
    abstractOf([
      "概　要",
      "和文の概要である．",
      "Abstract",
      "English one.",
      "1 Introduction",
    ]),
    "和文の概要である．",
  );
});

test("見出しが無ければ空にする（本文の冒頭で補わない）", () => {
  assert.equal(abstractOf(["Title", "1 Introduction", "Body text."]), "");
  assert.equal(
    abstractOf(["Abstraction layers are useful.", "1 Introduction"]),
    "",
    "Abstract で始まる別の語は見出しにしない",
  );
});

test("終わりの見出しが見つからなければ空にする", () => {
  assert.equal(abstractOf(["Abstract", "Text that never ends."]), "");
});

test("PDF から題名とアブストラクトを読む", async () => {
  const a = await analyzePdf(
    makePdf([
      "Latency of Things",
      "Abstract",
      "We measure the latency of things.",
      "Keywords: latency",
      "1 Introduction",
      "Things are slow.",
    ]),
  );
  assert.equal(a.title, "Latency of Things");
  assert.equal(a.abstract, "We measure the latency of things.");
});

test("題名の中で文字の大きさが少し違っても、途中で切らない", async () => {
  const a = await analyzePdf(
    makePdf(
      ["AWS EC2 Stable Diffusion Comparison", "Jinno Atsuya", "1 Introduction"],
      false,
      [16, 16, 15, 15, 15],
    ),
  );
  assert.equal(a.title, "AWS EC2 Stable Diffusion Comparison");
});
