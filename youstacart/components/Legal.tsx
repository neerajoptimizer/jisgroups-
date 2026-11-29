import { PageHero } from "./ui";

export default function Legal({ title, sections }: { title: string; sections: [string, string][] }) {
  return (
    <>
      <PageHero title={title} sub="Last updated: 1 November 2026" />
      <div className="container-x py-10">
        <div className="card prose-ysc mx-auto max-w-3xl p-6 md:p-10">
          {sections.map(([h, p]) => (<div key={h}><h2>{h}</h2><p>{p}</p></div>))}
        </div>
      </div>
    </>
  );
}
