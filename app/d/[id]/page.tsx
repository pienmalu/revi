import type { Metadata } from "next";
import { Icon } from "@/app/components/Icon";
import { RandomLink } from "@/app/components/RandomLink";
import { PaperPdf } from "@/app/components/PaperPdf";
import { ReadingBar } from "@/app/components/ReadingBar";
import { SiteHeader } from "@/app/components/SiteHeader";
import { SITE_NAME } from "@/app/lib/site";
import { avatarOf, doiLike, loadPaper, publishedDate } from "@/app/lib/paper";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { document } = await loadPaper((await params).id);
  return { title: `${document.title} | ${SITE_NAME}` };
}

export default async function PaperPage({ params }: Props) {
  const { document, version } = await loadPaper((await params).id);
  const comment = version.thread_url && (
    <a
      className="button"
      href={version.thread_url}
      target="_blank"
      rel="noreferrer"
    >
      <Icon name="comment" />
      <span>Slack でコメントする</span>
    </a>
  );

  return (
    <>
      <SiteHeader>
        <ReadingBar title={document.title}>{comment}</ReadingBar>
      </SiteHeader>
      <main>
        <article className="paper">
          <nav className="breadcrumbs" aria-label="Breadcrumb">
            <RandomLink>Home</RandomLink>
            <span>Lab</span>
            <span>Drafts</span>
            <span>{document.title}</span>
          </nav>
          <p className="paper__kind">
            <span>Research-Article</span>
            <span className="paper__access">
              Lab Access
              <Icon name="lock" />
            </span>
          </p>
          <h1 className="paper__title" id="paper-title">
            {document.title}
          </h1>
          {document.authors.length > 0 && (
            <p className="paper__authors">
              <b>Authors:</b>
              {document.authors.map((author, index) => {
                const { initial, hue } = avatarOf(author.name);
                return (
                  <span className="author" key={index}>
                    <span
                      className="author__avatar"
                      style={{ "--hue": hue } as React.CSSProperties}
                      aria-hidden="true"
                    >
                      {initial}
                    </span>
                    <span>
                      <span className="author__name">{author.name}</span>
                      {index < document.authors.length - 1 && ","}
                    </span>
                  </span>
                );
              })}
            </p>
          )}
          <div className="paper__record">
            <p>
              <span className="paper__doi">
                {doiLike(document.id, version.number)}
              </span>
              <br />
              <b>Published:</b>{" "}
              <time dateTime={version.created_at}>
                {publishedDate(version.created_at)}
              </time>
            </p>
            {comment}
          </div>
          {version.abstract && (
            <section className="abstract" aria-labelledby="abstract">
              <h2 id="abstract">Abstract</h2>
              <p>{version.abstract}</p>
            </section>
          )}
        </article>
        <PaperPdf src={`/api/versions/${version.id}/pdf`} />
      </main>
      <footer className="site-footer">
        <div className="site-footer__inner">
          {comment}
          <RandomLink className="site-footer__random">
            <span>Random</span>
            <Icon name="shuffle" />
          </RandomLink>
        </div>
      </footer>
    </>
  );
}
