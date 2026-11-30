// ランダム遷移 URL の抽選と、鍵の扱い
import "./setup";
import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { GET as random } from "../app/route";
import { GET as enter } from "../app/api/enter/[id]/route";
import { GET as pdf } from "../app/api/versions/[id]/pdf/route";
import { accessKey, KEY_COOKIE } from "../app/lib/access";
import { ingestPdf } from "../app/lib/ingest";
import { ACM_HOME, destination, draw } from "../app/lib/lottery";
import * as db from "../app/lib/repo";
import { makePdf, paper } from "./pdf";

const seq = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length];
};
const ids = (n: number) => Array.from({ length: n }, (_, i) => `d${i}`);

test("研究室内原稿枠は1本につき10%、合計で最大30%", () => {
  assert.deepEqual(draw([], seq(0)), { kind: "acm" });
  assert.equal(draw(ids(1), seq(0.09, 0)).kind, "lab");
  assert.equal(draw(ids(1), seq(0.1)).kind, "acm");
  assert.equal(draw(ids(2), seq(0.19, 0)).kind, "lab");
  assert.equal(draw(ids(3), seq(0.29, 0)).kind, "lab");
  assert.equal(draw(ids(10), seq(0.29, 0)).kind, "lab");
  assert.equal(draw(ids(10), seq(0.3)).kind, "acm");
});

test("枠の中では等確率で1本を選ぶ", () => {
  assert.deepEqual(draw(ids(4), seq(0, 0)), { kind: "lab", id: "d0" });
  assert.deepEqual(draw(ids(4), seq(0, 0.5)), { kind: "lab", id: "d2" });
  assert.deepEqual(draw(ids(4), seq(0, 0.99)), { kind: "lab", id: "d3" });
});

const req = (path: string, cookie?: string) =>
  new NextRequest(`http://localhost:3000${path}`, {
    headers: cookie ? { cookie: `${KEY_COOKIE}=${cookie}` } : {},
  });

test("候補が空の間は、外の論文の代わりにトップページへ送る", async () => {
  assert.equal(await destination(false, seq(0.99)), ACM_HOME);
});

test("鍵と抽選の対象", async () => {
  const key = await accessKey();
  const { document, version } = await ingestPdf({
    buffer: makePdf(["Lottery", ...paper(40)]),
    filename: "lottery.pdf",
    sender: "U1",
    authors: [{ slack_user_id: "U1", name: "見本 花" }],
    slack: { channel: "C1", messageTs: "1.0" },
  });
  await db.addAcmPapers([
    { doi: "10.1145/1.1", title: "T", venue: "V", year: 2024, pages: 10 },
  ]);
  const lab = `/d/${document.id}`;
  const acm = "https://dl.acm.org/doi/10.1145/1.1";

  // 鍵が無ければ、抽選の値にかかわらず外の論文
  assert.equal(await destination(false, seq(0)), acm);
  assert.equal(await destination(true, seq(0)), lab);
  assert.equal(await destination(true, seq(0.5)), acm);
  // 最後の版が90日より前の原稿は対象から外す
  const later = Date.now() + 91 * 86_400_000;
  assert.equal(await destination(true, seq(0), later), acm);

  await enumerate("鍵なしは必ず外へ。クッキーも付けない", async () => {
    for (let i = 0; i < 20; i++) {
      const res = await random(req("/"));
      assert.equal(res.status, 302);
      assert.equal(res.headers.get("cache-control"), "no-store");
      assert.equal(res.headers.get("location"), acm);
      assert.equal(res.headers.get("set-cookie"), null);
    }
    const wrong = await random(req("/?k=wrong"));
    assert.equal(wrong.headers.get("location"), acm);
    assert.equal(wrong.headers.get("set-cookie"), null);
  });

  await enumerate(
    "鍵つきのリンクはクッキーを覚えさせ、行き先に鍵を付けない",
    async () => {
      const seen = new Set<string>();
      for (let i = 0; i < 200; i++) {
        const res = await random(req(`/?k=${key}`));
        const to = res.headers.get("location")!;
        assert.ok(!to.includes(key));
        assert.match(res.headers.get("set-cookie")!, /revi_key=.*HttpOnly/i);
        seen.add(to);
      }
      assert.deepEqual(
        [...seen].sort(),
        [`http://localhost:3000${lab}`, acm].sort(),
      );
      const byCookie = await random(req("/", key));
      assert.equal(byCookie.headers.get("set-cookie"), null);
    },
  );

  await enumerate("直リンクは鍵を外したアドレスへ送る", async () => {
    const res = await enter(req(`/d/${document.id}?k=${key}`), {
      params: Promise.resolve({ id: document.id }),
    });
    assert.equal(res.headers.get("location"), `http://localhost:3000${lab}`);
    assert.match(res.headers.get("set-cookie")!, /revi_key=/);
    const bad = await enter(req(`/d/${document.id}?k=nope`), {
      params: Promise.resolve({ id: document.id }),
    });
    assert.equal(bad.headers.get("set-cookie"), null);
  });

  await enumerate("PDF は鍵を覚えたブラウザにだけ返す", async () => {
    const params = { params: Promise.resolve({ id: version.id }) };
    assert.equal((await pdf(req("/x"), params)).status, 403);
    assert.equal((await pdf(req("/x", "wrong"), params)).status, 403);
    const ok = await pdf(req("/x", key), params);
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get("content-type"), "application/pdf");
    assert.equal(
      (await pdf(req("/x", key), { params: Promise.resolve({ id: "none" }) }))
        .status,
      404,
    );
  });
});

async function enumerate(_name: string, fn: () => Promise<void>) {
  await fn();
}
