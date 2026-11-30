import { SiteHeader } from "./components/SiteHeader";
import { Icon } from "./components/Icon";

/** 研究室用の鍵を覚えていないブラウザに出す。原稿の中身は何も返さない */
export default function Forbidden() {
  return (
    <>
      <SiteHeader />
      <main className="notice">
        <Icon name="lock" />
        <h1>研究室用のリンクから開いてください</h1>
      </main>
    </>
  );
}
