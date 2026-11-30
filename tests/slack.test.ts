// Slack から届いたものかの確かめ（署名）と、著者にするメンションの拾い方
import "./setup";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { mentionsIn } from "../app/lib/slack/handlers";
import { verifySlack } from "../app/lib/slack/verify";

test("署名が正しいものだけ受ける", () => {
  const secret = "s3cret";
  const now = Date.now();
  const ts = String(Math.floor(now / 1000));
  const body = "payload=%7B%7D";
  const sig = `v0=${createHmac("sha256", secret).update(`v0:${ts}:${body}`).digest("hex")}`;
  assert.equal(verifySlack(secret, ts, sig, body, now), true);
  assert.equal(
    verifySlack(secret, ts, sig, body + "x", now),
    false,
    "中身が変わっていたら断る",
  );
  assert.equal(verifySlack("other", ts, sig, body, now), false);
  assert.equal(
    verifySlack(secret, ts, sig, body, now + 10 * 60_000),
    false,
    "古いものは断る",
  );
});

test("メンションされた人を、ボットを除いてメンション順に拾う", () => {
  assert.deepEqual(
    mentionsIn("<@UBOT> <@UTANAKA> と <@USATO|sato> <@UTANAKA> です", "UBOT"),
    ["UTANAKA", "USATO"],
  );
  assert.deepEqual(mentionsIn("<@UBOT>", "UBOT"), []);
});
