import Image from "next/image";
import type { ReactNode } from "react";
import mascot from "@/app/icon.png";
import { SITE_NAME } from "@/app/lib/site";
import { Icon } from "./Icon";
import { RandomLink } from "./RandomLink";

/**
 * 黒い帯のヘッダー。左にサイト名、右にランダム遷移 URL へのリンクを置く。
 */
export function SiteHeader({ children }: { children?: ReactNode }) {
  return (
    <header className="site-header">
      <div className="site-header__bar">
        <RandomLink className="wordmark" aria-label={SITE_NAME}>
          <Image src={mascot} width={40} height={40} alt="" priority />
          <span className="wordmark__name">れび</span>
          <span className="wordmark__kind">
            Digital
            <br />
            Library
          </span>
        </RandomLink>
        {children}
        <RandomLink className="site-header__random">
          <Icon name="shuffle" />
          <span>Random</span>
        </RandomLink>
      </div>
      <div className="site-header__progress" aria-hidden="true" />
    </header>
  );
}
