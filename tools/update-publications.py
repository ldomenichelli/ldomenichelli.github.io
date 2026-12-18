#!/usr/bin/env python3
"""Regenerate the publication pages and indexes from publications.json, offline.

Run python3 tools/update-publications.py after editing the catalogue. Both site
trees are published as static files. Leave unrelated About and search text alone.
"""
import csv
import json
import re
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = "https://ldomenichelli.github.io"
AUTHOR = "Lucia Domenichelli"
AUTHOR_ID = SITE + "/#lucia-domenichelli"
PAPERS = json.loads((ROOT / "tools/publications.json").read_text())
LOCAL = "linguistic-features-local-geometry"


def path(p):
    return f"/publications/{p['slug']}/"


def authors(p):
    return [" ".join(reversed(name.split(", "))) for name in p["bib"]["author"].split(" and ")]


def bibtex(p):
    fields = dict(p["bib"])
    fields["title"] = "{" + fields["title"] + "}"
    entries = ",\n".join(f"  {k} = {{{v}}}" for k, v in fields.items())
    return f"@{p['type']}{{{p['key']},\n{entries}\n}}\n"


def link(url, label, attrs=""):
    return f'<a href="{escape(url)}"{attrs}>{escape(label)}</a>'


def article(p):
    b = p["bib"]
    url = SITE + path(p)
    record = {
        "@type": "ScholarlyArticle",
        "@id": "https://doi.org/" + b["doi"] if "doi" in b else b["url"],
        "name": b["title"], "url": url, "sameAs": p.get("abstract_url", b["url"]),
        "author": [{"@type": "Person", "name": name} for name in authors(p)],
        "datePublished": p["date"], "inLanguage": "en", "description": p["summary"],
        "isPartOf": {"@type": "CreativeWork", "name": b.get("booktitle", p["venue"])},
        "subjectOf": {"@type": "SoftwareSourceCode", "codeRepository": p["code"]},
    }
    for a in record["author"]:
        if a["name"] == AUTHOR:
            a["@id"] = AUTHOR_ID
    ids = []
    if "eprint" in b:
        record["isPartOf"]["name"] = b["archivePrefix"]
        ids.append(("arXiv", b["eprint"]))
    if "journal" in b:
        record["isPartOf"] = {"@type": "PublicationVolume", "volumeNumber": b["volume"],
                              "isPartOf": {"@type": "Periodical", "name": b["journal"]}}
        ids.append(("Article number", b["pages"]))
    elif "pages" in b:
        record["pageStart"], record["pageEnd"] = b["pages"].split("--")
    if "doi" in b:
        ids.append(("DOI", b["doi"]))
    if ids:
        record["identifier"] = [{"@type": "PropertyValue", "propertyID": k, "value": v} for k, v in ids]
    if "publisher" in b:
        record["publisher"] = {"@type": "Organization", "name": b["publisher"]}
    if "pdf" in p:
        record["encoding"] = {"@type": "MediaObject", "encodingFormat": "application/pdf", "contentUrl": p["pdf"]}
        record["isAccessibleForFree"] = True
    if "award" in p:
        record["award"] = p["award"]
        record["subjectOf"] = [record["subjectOf"], {"@type": "NewsArticle", "url": p["announcement"]}]
    return record


def citation_meta(p):
    b = p["bib"]
    tags = [("title", b["title"])] + [("author", a) for a in authors(p)]
    date = p["date"].replace("-", "/") if len(p["date"]) == 10 else b["year"]
    tags += [("publication_date", date), ("language", "en")]
    for field, tag in [("booktitle", "conference_title"), ("journal", "journal_title"),
                       ("volume", "volume"), ("publisher", "publisher"), ("doi", "doi"),
                       ("eprint", "arxiv_id")]:
        if field in b:
            tags.append((tag, b[field]))
    if "--" in b.get("pages", ""):
        first, last = b["pages"].split("--")
        tags += [("firstpage", first), ("lastpage", last)]
    # Scholar only accepts citation_pdf_url for PDFs served beside this page.
    # The authors' and publishers' PDFs are linked in the body and JSON-LD.
    return "\n".join(f'  <meta name="citation_{key}" content="{escape(value)}">' for key, value in tags)


def listing():
    return {"@type": "ItemList", "@id": SITE + "/about/#publications-title",
            "name": "Publications", "numberOfItems": len(PAPERS),
            "itemListElement": [{"@type": "ListItem", "position": i,
                                 "item": {"@id": article(p)["@id"]}}
                                for i, p in enumerate(PAPERS, 1)]}


def structured_data(data):
    return json.dumps({"@context": "https://schema.org", **data}, ensure_ascii=False, indent=2).replace("<", "\\u003c")


def page(route, title, description, body, data, meta=""):
    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{escape(title)} | Lucia Domenichelli</title>
  <meta name="description" content="{escape(description)}">
  <link rel="canonical" href="{SITE}{route}">
  <link rel="icon" href="/favicon-dithered.ico">
  <link rel="stylesheet" href="/assets/css/stylesheet.5ad9b1caa92e4cea83ebcd3088e97362f239b07d8144490aaf0bc1d6bd89cd17.css">
  <link rel="stylesheet" href="/assets/css/site-theme.css">
  <link rel="stylesheet" href="/assets/css/site-shell.css">
  <link rel="stylesheet" href="/assets/css/publications.css">
{meta}
  <script type="application/ld+json">
{structured_data(data)}
  </script>
</head>
<body class="dark publication-page" id="top">
<header class="header">
  <nav class="nav" aria-label="Primary">
    <div class="logo"><a href="/" aria-label="Lucia’s room — Home">lucia's room</a></div>
    <button id="menu-trigger" type="button" aria-label="Menu" aria-expanded="false">
      <svg width="24" height="24" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18"/></svg>
    </button>
    <ul class="menu hidden">
      <li><a href="/about/">about</a></li><li><a href="/posts/">notes</a></li>
      <li><a href="/projects/">projects</a></li><li><a href="/random/">hobbies</a></li>
    </ul>
  </nav>
</header>
<main class="main">
{body}
</main>
<footer class="footer"><a href="/">lucia's room</a> · <a href="/privacy/">privacy</a></footer>
<script src="/assets/js/site-shell.js" defer></script>
</body>
</html>
"""


def scores():
    with (ROOT / "publications" / LOCAL / "layer-scores.csv").open() as f:
        rows = {}
        for r in csv.DictReader(f):
            rows.setdefault(r["model"], {})[r["depth"]] = r["full"]
    cells = "\n".join(f'<tr><th scope="row">{escape(m)}</th><td>{v["early"]}</td>'
                      f'<td><strong>{v["intermediate"]}</strong></td><td>{v["late"]}</td></tr>'
                      for m, v in rows.items())
    return f"""<section class="layer-example">
    <h2>Comparing layers</h2>
    <table>
      <caption>How well did the linguistic profile predict pointwise dimension? Mean R² across five folds, with all features.</caption>
      <thead><tr><th scope="col">Model</th><th scope="col">Early</th><th scope="col">Middle</th><th scope="col">Late</th></tr></thead>
      <tbody>{cells}</tbody>
    </table>
    <p>The notebook compares the scores in <a href="https://arxiv.org/html/2611.37257v1#S4.T2">Table 2</a>
      with and without frequency and surface features. It runs offline in Python 3 using the published scores.</p>
    <div class="paper-links">
      <a href="layer-comparison.ipynb" download>Python notebook</a>
      <a href="layer-scores.csv" download>Scores (CSV)</a>
      <a href="CITATION.cff" download>Citation (CFF)</a>
    </div>
  </section>"""


def render_paper(p):
    b = p["bib"]
    bibpath = f'/publications/{p["slug"]}.bib'
    meta = citation_meta(p) + f'\n  <link rel="alternate" type="application/x-bibtex" href="{bibpath}">'
    original = p.get("abstract_url", b["url"])
    links = [link(original, "Original abstract")]
    if "pdf" in p:
        links.append(link(p["pdf"], "Full text (PDF)", ' type="application/pdf"'))
    links.append(link(p["code"], "Code"))
    if "explorer" in p:
        links.append(link(p["explorer"], "Explore results"))
    links.append(link(bibpath, "BibTeX", " download"))
    venue = escape(p["venue"])
    if "award" in p:
        venue += ' · ' + link(p["announcement"], p["award"])
    if "distinction" in p:
        venue += ' · ' + p["distinction"]
    findings = "\n".join(f"      <li>{escape(f)}</li>" for f in p["findings"])
    materials = "\n".join(link(url, label) for label, url in p["resources"].items() if url != original)
    related = "\n".join(link(path(q), q["question"]) for q in PAPERS
                         if q["topic"] == p["topic"] and q != p)
    reference = b.get("booktitle", b.get("journal", "arXiv"))
    if "volume" in b:
        reference += " " + b["volume"]
    if "pages" in b:
        reference += ", " + b["pages"].replace("--", "–")
    if "eprint" in b:
        reference += " " + b["eprint"] + " [" + b["primaryClass"] + "]"
    source = link("https://doi.org/" + b["doi"], "doi.org/" + b["doi"]) if "doi" in b else link(b["url"], "Publication record")
    body = f"""<article class="paper">
  <header>
    <p class="paper-topic"><a href="/about/#news-title">← News</a> / {escape(p["topic"])}</p>
    <h1>{escape(b["title"])}</h1>
    <p class="byline">{escape(", ".join(authors(p)))}</p>
    <p class="venue">{venue}</p>
    <div class="paper-links">{' '.join(links)}</div>
  </header>
  <section class="research-question">
    <h2>{escape(p["question"])}</h2>
    <p>{escape(p["summary"])}</p>
  </section>
  <section>
    <h2>How we tested it</h2>
    <p>{escape(p["method"])}</p>
  </section>
  <section>
    <h2>What we found</h2>
    <ul>
{findings}
    </ul>
  </section>
  {scores() if p["slug"] == LOCAL else ""}
  <section>
    <h2>Scope and limitations</h2>
    <p>{escape(p["limits"])}</p>
  </section>
  {f'<section><h2>Research materials</h2><div class="paper-links">{materials}</div></section>' if materials else ''}
  <section id="citation">
    <h2>Citation</h2>
    <p>{escape(", ".join(authors(p)))} ({b["year"]}). {escape(b["title"])}.
    <cite>{escape(reference)}</cite>. {source}</p>
    <details>
      <summary>View BibTeX</summary>
      <pre><code>{escape(bibtex(p).strip())}</code></pre>
      <a href="{bibpath}" download>Download .bib</a>
    </details>
  </section>
  <aside class="related"><h2>Related research</h2>{related}</aside>
</article>"""
    body = "\n".join(line for line in body.splitlines() if line.strip())
    return page(path(p), b["title"], p["summary"], body, article(p), meta)


def about_entry(p):
    b = p["bib"]
    title = b["title"]
    byline = ", ".join("<strong>Lucia Domenichelli</strong>" if a == AUTHOR else escape(a)
                       for a in authors(p))
    venue = p["venue"]
    if "award" in p:
        venue += " · " + link(p["announcement"], p["award"])
    if "distinction" in p:
        venue += " · " + p["distinction"]
    links = [link(b["url"], "[paper]" if "pdf" in p else "[abstract]")]
    if "pdf" in p:
        links.append(link(p["pdf"], "[PDF]", ' type="application/pdf"'))
    links.extend([link(p["code"], "[code]"), link(f'/publications/{p["slug"]}.bib', "[BibTeX]", " download")])
    if "explorer" in p:
        links.append(link(p["explorer"], "[Explore the results]"))
    if p["slug"] == LOCAL:
        links.append(link("https://arxiv.org/html/2611.37257v1#S0.F1", "[Fig. 1 source]"))
        links.append(link("https://creativecommons.org/licenses/by/4.0/", "[CC BY 4.0]"))
    image = "/publications/paper/" + p["image"]
    target = p.get("explorer", image) if p["slug"] != LOCAL else image
    label = "View illustration for " if target == image else "Explore results for "
    dimensions = ' width="476" height="617"' if p["slug"] == LOCAL else ' width="640" height="480"'
    return f"""          <article class="publication-item" id="{p['slug']}">
            <a class="publication-thumb" href="{target}" aria-label="{label}{escape(title)}">
              <img src="{image}" alt="{escape(p["alt"])}"{dimensions} loading="lazy">
            </a>
            <div>
              <h4 class="publication-title">{link(path(p), title)}</h4>
              <p class="publication-authors">{byline}.</p>
              <p class="publication-venue">{venue}</p>
              <p class="publication-summary">{escape(p["summary"])}</p>
              <p class="publication-links">{" ".join(links)}</p>
            </div>
          </article>"""


def replace_block(text, start, end, body):
    left, remaining = text.split(start, 1)
    _, right = remaining.split(end, 1)
    return left + start + body + end + right


def news_links(p):
    links = [link(path(p), "Paper details", f' aria-label="Paper details for {escape(p["bib"]["title"])}"')]
    if "pdf" in p:
        links.append(link(p["pdf"], "PDF", ' type="application/pdf"'))
    else:
        links.append(link(p["bib"]["url"], "Abstract"))
    links.append(link(f'/publications/{p["slug"]}.bib', "BibTeX", " download"))
    if "explorer" in p:
        links.append(link(p["explorer"], "Explore the results"))
    return " · ".join(links)


def about(text):
    start = '<script type="application/ld+json" id="research-metadata">'
    graph = json.loads(text.split(start)[1].split("</script>")[0])["@graph"]
    profile = [g for g in graph if g["@type"] not in ("ItemList", "ScholarlyArticle")]
    data = structured_data({"@graph": [*profile, listing(), *map(article, PAPERS)]})
    text = replace_block(text, start, "</script>", "\n" + data + "\n")
    # Keep the dates and personal notes in the timeline, updating only the links.
    for p in PAPERS:
        marker = f'<p data-paper="{p["slug"]}">'
        if marker in text:
            text = replace_block(text, marker, "</p>", news_links(p))
    items = "\n".join(map(about_entry, PAPERS))
    cards = f"""
        <p class="publication-index"><a href="/publications/references.bib" download>All references (BibTeX)</a></p>
        <div class="publication-list">
{items}
        </div>
      """
    return replace_block(text, '<h3 id="publications-title">Publications</h3>', "</section>", cards)


def guide(text):
    lines = []
    for p in PAPERS:
        b = p["bib"]
        source = "Original abstract" if "pdf" not in p else "Publication"
        info = f'{", ".join(authors(p))}. {p["venue"]}. {p["summary"]}'
        refs = [f'[{source}]({b["url"]})', f'[Code]({p["code"]})', f'[BibTeX]({SITE}/publications/{p["slug"]}.bib)']
        if "pdf" in p:
            refs.append(f'[PDF]({p["pdf"]})')
        if "explorer" in p:
            refs.append(f'[Explore results]({p["explorer"]})')
        if "award" in p:
            refs.append(f'[{p["award"]}]({p["announcement"]})')
        if p['slug'] == LOCAL:
            refs.append(f'[Layer comparison notebook]({SITE}{path(p)}layer-comparison.ipynb)')
        lines.append(f'- [{b["title"]}]({SITE}{path(p)}) — {info} ' + " · ".join(refs))
    return replace_block(text, "## Publications\n\n", "\n\n## Citation data", "\n".join(lines))


def search_index(text):
    # The existing index mixes compact and indented entries. Keep its formatting.
    records = []
    for p in PAPERS:
        content = " ".join([p["venue"], *authors(p), p["topic"], p["question"], p["summary"],
                            p["method"], *p["findings"], p["limits"], p["bib"].get("doi", "")])
        item = {"content": content.strip(), "permalink": SITE + path(p),
                "summary": p["summary"], "title": p["bib"]["title"]}
        records.append(json.dumps(item, ensure_ascii=False))
    text = re.sub(r'^  \{"content": .*?"permalink": "' + re.escape(SITE) +
                  r'/publications/[^"]+".*?\},\n', "", text, flags=re.M)
    # Insert immediately before the single About record, even if its prose changes.
    anchor = text.index('"permalink": "' + SITE + '/about/"')
    start = text.rindex("\n", 0, anchor) + 1
    updated = text[:start] + "".join("  " + item + ",\n" for item in records) + text[start:]
    json.loads(updated)
    return updated


def sitemap(text):
    text = re.sub(r'  <url>\n    <loc>' + re.escape(SITE) + r'/publications/[^<]*</loc>\n  </url>\n', "", text)
    urls = map(path, PAPERS)
    return text.replace("</urlset>", "".join(f"  <url>\n    <loc>{SITE}{route}</loc>\n  </url>\n"
                                             for route in urls) + "</urlset>")


def main():
    outputs = {"publications/references.bib": "\n".join(map(bibtex, PAPERS))}
    for p in PAPERS:
        outputs[f'publications/{p["slug"]}.bib'] = bibtex(p)
        outputs[f'publications/{p["slug"]}/index.html'] = render_paper(p)
    for folder in (ROOT, ROOT / "public"):
        for name, update in [("about/index.html", about), ("llms.txt", guide),
                             ("index.json", search_index), ("sitemap.xml", sitemap)]:
            file = folder / name
            file.write_text(update(file.read_text()))
        for name, content in outputs.items():
            file = folder / name
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_text(content)


if __name__ == "__main__":
    main()
