// 研究室用の鍵を作り直す（pnpm key:rotate）。鍵入りのリンクが外に漏れたときに使う。
// これまでのリンクとクッキーは使えなくなるので、Slack のチャンネル上部に置いたリンクを差し替える。
// 手元の開発サーバーが動いている間は、DB を開けないので止めてから実行する。
import { labUrl, rotateKey } from "../app/lib/access";

await rotateKey();
console.log(`新しい研究室用のリンク: ${await labUrl()}`);
process.exit(0);
