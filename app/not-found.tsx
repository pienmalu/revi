import { SiteHeader } from "./components/SiteHeader";

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className="notice">
        <p className="notice__code">404</p>
        <h1>この原稿は取り消されたか、まだ登録されていません</h1>
      </main>
    </>
  );
}
