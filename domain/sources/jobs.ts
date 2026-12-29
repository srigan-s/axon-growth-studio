import {
  byRelevance,
  classify,
  isOpening,
  type JobBoard,
  type JobPost,
  type MatchedJob,
  type Reader,
  roleOf,
  type Unread,
} from "../jobs";
import { decode } from "../text";
import { PermanentFetchError } from "./fetchBounded";
import type { HttpClient } from "./http";
import { htmlToText, pageTitle, publicHosts, readRobots, robotsAllows } from "./website";

export interface BoardResult {
  jobs: MatchedJob[];
  /** Every open job on the board. Null when the source doesn't list them all. */
  open: number | null;
  /** True when some of the board was not read, so more matching jobs may exist. */
  partial: boolean;
}

const MAX_PAGES = 60;
const BOARD_BUDGET_MS = 240_000;

type Loose = Record<string, unknown>;
/** Job boards are outside our control, so every field may be missing or have another type. */
const rec = (x: unknown): Loose =>
  x && typeof x === "object" && !Array.isArray(x) ? (x as Loose) : {};
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : x ? [x] : []);
const str = (x: unknown): string | null =>
  typeof x === "string"
    ? decode(x.replace(/<[^>]+>/g, " "))
        .replace(/\s+/g, " ")
        .trim() || null
    : null;
/** Some boards escape their HTML a second time. */
const prose = (x: unknown): string =>
  typeof x === "string" ? htmlToText(/&lt;\/?[a-z]/i.test(x) ? decode(x) : x) : "";

function day(x: unknown): string | null {
  if (typeof x !== "string" && typeof x !== "number") return null;
  const time = typeof x === "number" ? x : Date.parse(/^\d{4}-\d{2}-\d{2}/.exec(x)?.[0] ?? x);
  return Number.isFinite(time) ? new Date(time).toISOString().slice(0, 10) : null;
}
const place = (...parts: unknown[]) => [...new Set(parts.map(str).filter(Boolean))].join(", ");
function places(all: readonly string[]): string | null {
  const [first, ...rest] = [...new Set(all.filter(Boolean))];
  return first ? (rest.length ? `${first} and ${rest.length} more` : first) : null;
}
const https = (x: unknown, base?: string): string | null => {
  try {
    const url = new URL(String(x), base);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
};

/** "Research Fellow Job Details | National University" is a page's name. The job is the first part. */
const nameOf = (html: string) =>
  str(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1]) ??
  pageTitle(html).replace(/\s+(?:job details|stellendetails|求人詳細)\s*\|.*$/i, "");

const matched = (posts: readonly JobPost[], board: JobBoard) => {
  const seen = new Set<string>();
  return posts
    .flatMap((p) => classify(p, board.orgs) ?? [])
    .filter((j) => {
      const same = `${j.title}|${j.location}|${j.postedOn}`;
      return !seen.has(j.url) && !seen.has(same) && Boolean(seen.add(j.url).add(same));
    })
    .sort(byRelevance);
};

/** Services that return the whole board in one answer. */
const SERVICES: Partial<
  Record<Reader, { url: (board: string) => string; read: (answer: unknown) => (JobPost | null)[] }>
> = {
  greenhouse: {
    url: (b) => `https://boards-api.greenhouse.io/v1/boards/${b}/jobs?content=true`,
    read: (answer) =>
      list(rec(answer).jobs).map((x) => {
        const j = rec(x);
        return post(j.title, j.absolute_url, {
          location: str(rec(j.location).name),
          department: str(rec(list(j.departments)[0]).name),
          postedOn: day(j.first_published),
          text: prose(j.content),
        });
      }),
  },
  ashby: {
    url: (b) => `https://api.ashbyhq.com/posting-api/job-board/${b}`,
    read: (answer) =>
      list(rec(answer).jobs)
        .map(rec)
        .filter((j) => j.isListed !== false)
        .map((j) =>
          post(j.title, j.jobUrl, {
            location: places([
              place(j.location),
              ...list(j.secondaryLocations).map((l) => place(rec(l).location)),
            ]),
            department: str(j.department),
            postedOn: day(j.publishedAt),
            text: typeof j.descriptionPlain === "string" ? j.descriptionPlain : "",
          }),
        ),
  },
  lever: {
    url: (b) => `https://api.lever.co/v0/postings/${b}?mode=json`,
    read: (answer) =>
      list(answer).map((x) => {
        const j = rec(x);
        const at = rec(j.categories);
        const lists = list(j.lists).map((l) => prose(rec(l).content));
        return post(j.text, j.hostedUrl, {
          location: places([place(at.location), ...list(at.allLocations).map((l) => place(l))]),
          department: str(at.department) ?? str(at.team),
          postedOn: day(j.createdAt),
          text: [j.descriptionPlain, ...lists, j.additionalPlain].filter(Boolean).join("\n"),
        });
      }),
  },
  workable: {
    url: (b) => `https://apply.workable.com/api/v1/widget/accounts/${b}?details=true`,
    read: (answer) =>
      list(rec(answer).jobs).map((x) => {
        const j = rec(x);
        return post(j.title, j.url, {
          location: place(j.city, j.state, j.country) || null,
          department: str(j.department),
          postedOn: day(j.published_on),
          text: prose(j.description),
        });
      }),
  },
};

function post(title: unknown, url: unknown, rest: Omit<JobPost, "title" | "url">): JobPost | null {
  const name = str(title);
  const link = https(url);
  return name && link ? { title: name, url: link, ...rest } : null;
}

/** Reads the machine-readable job record most career sites add for search engines. */
export function parsePosting(html: string, url: string): (JobPost & { closed: boolean }) | null {
  const blocks = [
    ...html.matchAll(
      /<script[^>]*type=["']application\/ld(?:\+|&#x2B;)json["'][^>]*>([\s\S]*?)<\/script>/gi,
    ),
  ].flatMap((m) => {
    try {
      return list(JSON.parse((m[1] ?? "").replace(/\s+/g, " ")));
    } catch {
      return [];
    }
  });
  const job = blocks
    .flatMap((b) => [b, ...list(rec(b)["@graph"])])
    .map(rec)
    .find((b) => list(b["@type"]).includes("JobPosting"));
  const title = str(job?.title);
  if (job && title) {
    const until = day(job.validThrough);
    return {
      title,
      url,
      location: places(
        list(job.jobLocation).flatMap((l) =>
          list(rec(l).address).map((a) => {
            if (typeof a === "string") return place(a);
            const { addressLocality, addressRegion, addressCountry } = rec(a);
            return place(
              addressLocality,
              addressRegion,
              rec(addressCountry).name ?? addressCountry,
            );
          }),
        ),
      ),
      department: null,
      postedOn: day(job.datePosted),
      text: prose(job.description),
      closed: until !== null && until < new Date().toISOString().slice(0, 10),
    };
  }
  // Many large employers use one system that marks the fields on the page itself.
  const meta = (name: string) =>
    str(
      new RegExp(`<meta[^>]*itemprop=["']${name}["'][^>]*content=["']([^"']*)`, "i").exec(
        html,
      )?.[1],
    );
  const marked = (mark: string) =>
    str(
      new RegExp(`<\\w+[^>]*\\b${mark}["'][^>]*>([\\s\\S]*?)</(?:span|h1|h2|div|p)>`, "i").exec(
        html,
      )?.[1],
    );
  const name = marked(`itemprop=["']title`) ?? marked(`data-careersite-propertyid=["']title`);
  if (!name) return null;
  const about = html.search(/<\w+[^>]*\bitemprop=["']description["']/i);
  const country = meta("addressCountry");
  return {
    title: name,
    url,
    // Some sites cut the region and country short, so they only count beside a real country code.
    location:
      (country && /^[A-Z]{2}$/.test(country)
        ? place(meta("addressLocality"), meta("addressRegion"), country)
        : meta("addressLocality")) ||
      place(
        marked(`data-careersite-propertyid=["']city`),
        marked(`data-careersite-propertyid=["']country`),
      ) ||
      marked(`class=["']jobGeoLocation`),
    department: null,
    postedOn: day(meta("datePosted")),
    text: about < 0 ? "" : htmlToText(html.slice(about, about + 80_000)),
    closed: false,
  };
}

/** The words in a job's address usually repeat its title. */
export function wordsIn(url: string): string {
  const path = new URL(url).pathname;
  let clear = path;
  try {
    clear = decodeURIComponent(path);
  } catch {
    // Keep the encoded form.
  }
  return clear.replace(/\b[0-9a-f]{16,}\b/gi, " ").replace(/[\s\-_/+.,&%()]+/g, " ");
}

async function mayRead(http: HttpClient, url: string) {
  const { origin, hostname } = new URL(url);
  const robots = await readRobots(http, `${origin}/`, [hostname]);
  const allows = (address: string) => {
    const { pathname, search } = new URL(address);
    return robotsAllows(robots, pathname + search);
  };
  if (!allows(url))
    throw new PermanentFetchError("refused", "The site's robots.txt doesn't allow this page.");
  return allows;
}

/** Opens the posts whose title may match and checks the rule again on the real title. */
async function openPosts(
  http: HttpClient,
  links: readonly { url: string; title: string | null }[],
  allows: (url: string) => boolean,
): Promise<{ posts: JobPost[]; partial: boolean }> {
  const deadline = Date.now() + BOARD_BUDGET_MS;
  const posts: JobPost[] = [];
  let partial = links.length > MAX_PAGES;
  let failure: unknown = null;
  let answered = 0;
  for (const { url, title } of links.slice(0, MAX_PAGES)) {
    if (Date.now() > deadline || !allows(url)) {
      partial = true;
      continue;
    }
    try {
      const html = await http.text(url, [new URL(url).hostname]);
      answered++;
      const found = parsePosting(html, url);
      if (found?.closed) continue;
      if (found) posts.push(found);
      else {
        const text = htmlToText(html);
        const name = title ?? nameOf(html);
        posts.push({
          title: name,
          url,
          location: null,
          department: null,
          postedOn: null,
          // Menus come first on a page, so start where the job itself does.
          text: text.slice(Math.max(0, text.indexOf(name))),
        });
      }
    } catch (e) {
      // A post that has just been taken down is not a failure.
      if (e instanceof PermanentFetchError && /^http_4(?:04|10)$/.test(e.code)) answered++;
      else {
        failure = e;
        partial = true;
      }
    }
  }
  if (failure && !answered) throw failure;
  return { posts, partial };
}

const coreFirst = (a: string, b: string) =>
  Number(roleOf(b)?.kind === "core") - Number(roleOf(a)?.kind === "core");

/** A list of exactly this many jobs has most likely been cut off there. */
const CUT_AT = [100, 500, 1000];

/** Reads the list of jobs a site publishes for search engines, then only the posts that may match. */
async function fromSitemap(http: HttpClient, board: JobBoard): Promise<BoardResult> {
  const path = board.path ?? "/";
  const urls = new Set<string>();
  let allows = (_: string) => true;
  const collect = (base: string, links: RegExp, body: string) => {
    const { hostname } = new URL(base);
    for (const m of body.matchAll(links)) {
      const url = https(decode(m[1] ?? ""), base);
      if (url && new URL(url).hostname === hostname && new URL(url).pathname.includes(path))
        urls.add(url);
    }
  };
  for (const map of board.maps ?? []) {
    allows = await mayRead(http, map);
    const body = await http.list(map, [new URL(map).hostname]);
    collect(map, /<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/gi, body);
  }
  // An empty list usually means the site has changed, so it must not read as "no open jobs".
  if (!urls.size) throw new PermanentFetchError("empty_list", "The site's job list was empty.");
  const cut = CUT_AT.includes(urls.size);
  const listed = urls.size;
  for (const page of board.search ?? [])
    if (allows(page))
      collect(
        page,
        /<a\b[^>]*href=["']([^"'#]+)/gi,
        await http.text(page, [new URL(page).hostname]),
      );
  const unnamed = (url: string) =>
    !/\p{L}{3}/u.test(wordsIn(url).replace(wordsIn(new URL(path, url).href).trim(), ""));
  const links = [...urls]
    .filter((url) => unnamed(url) || roleOf(wordsIn(url)))
    .sort((a, b) => coreFirst(wordsIn(a), wordsIn(b)))
    .map((url) => ({ url, title: null }));
  const { posts, partial } = await openPosts(http, links, allows);
  return { jobs: matched(posts, board), open: cut ? null : listed, partial: partial || cut };
}

/** A link can wrap a whole card. Its heading, or the last link inside it, names the job. */
const headline = (html: string) => {
  const card = html.replace(/<!--[\s\S]*?-->/g, " ");
  return (
    /<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i.exec(card)?.[1] ??
    card.slice(Math.max(0, card.lastIndexOf("<a ")))
  );
};

/** Reads the links on a careers page. It can't prove the list is complete, so the total stays unknown. */
async function fromPage(http: HttpClient, board: JobBoard): Promise<BoardResult> {
  const careers = board.careers ?? "";
  const { hostname, pathname } = new URL(careers);
  const target = board.host ?? hostname;
  const allows = await mayRead(http, careers);
  const html = await http.text(careers, [hostname]);
  const links = new Map<string, string>();
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)[^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = https(decode(m[1] ?? ""), careers);
    if (!href) continue;
    const at = new URL(href);
    if (at.hostname !== target || at.pathname === pathname) continue;
    if (!at.pathname.includes(board.path ?? "/")) continue;
    const label = (str(headline(m[2] ?? "")) ?? "").replace(
      /\s*(?:\b(?:more info(?:rmation)?|(?:learn|read|find out|see) more|apply(?: now)?|view(?: job)?)\b[\s.›→»>]*)+$/i,
      "",
    );
    if (label.length > (links.get(href)?.length ?? 3)) links.set(href, label);
  }
  if (!links.size) throw new PermanentFetchError("empty_list", "The careers page listed no jobs.");
  const named = [...links]
    .map(([url, title]) => ({ url, title }))
    .filter((l) => roleOf(l.title))
    .sort((a, b) => coreFirst(a.title, b.title));
  // Posts kept by another service are listed by title and link, without opening them.
  const posts =
    target === hostname
      ? (await openPosts(http, named, allows)).posts
      : named.map((l) => ({ ...l, location: null, department: null, postedOn: null, text: "" }));
  return { jobs: matched(posts, board), open: null, partial: true };
}

const WORKDAY_PAGE = 20;
const WORKDAY_SEARCHES = [
  "computational chemistry",
  "molecular modeling",
  "cheminformatics",
  "drug design",
  "protein design",
  "machine learning",
  "medicinal chemistry",
  "structural biology",
  "DMPK",
];
/** "Posted 3 Days Ago". Anything older than 30 days is only given as "30+", so its date is unknown. */
function workdayDay(text: string | null, now: number): string | null {
  const ago = /yesterday/i.test(text ?? "")
    ? 1
    : /today/i.test(text ?? "")
      ? 0
      : Number(/posted (\d+) days? ago/i.exec(text ?? "")?.[1] ?? Number.NaN);
  return day(now - ago * 86_400_000);
}

/** Short boards are read whole. Long ones are searched by topic. */
async function fromWorkday(http: HttpClient, board: JobBoard, now: number): Promise<BoardResult> {
  const { host = "", sites = [] } = board;
  const api = `https://${host}/wday/cxs/${host.split(".")[0]}`;
  await mayRead(http, `https://${host}/${sites[0]}/`);
  const posts: JobPost[] = [];
  let open = 0;
  for (const site of sites) {
    const search = async (searchText: string) => {
      const answer = rec(
        await http.json(`${api}/${site}/jobs`, {
          appliedFacets: {},
          limit: WORKDAY_PAGE,
          offset: 0,
          searchText,
        }),
      );
      if (typeof answer.total !== "number")
        throw new PermanentFetchError("bad_answer", "The job board gave no list.");
      return { total: answer.total, jobs: list(answer.jobPostings).map(rec) };
    };
    const all = await search("");
    open += all.total;
    const found = new Map<string, Loose>();
    const pages = [all];
    if (all.total > WORKDAY_PAGE)
      for (const topic of WORKDAY_SEARCHES) pages.push(await search(topic));
    for (const job of pages.flatMap((p) => p.jobs)) {
      const path = str(job.externalPath);
      if (path?.startsWith("/") && roleOf(str(job.title) ?? "")) found.set(path, job);
    }
    for (const [path, job] of found) {
      const title = str(job.title) ?? "";
      const base = post(title, `https://${host}/${site}${path}`, {
        location: str(job.locationsText),
        department: null,
        postedOn: workdayDay(str(job.postedOn), now),
        text: "",
      });
      if (!base) continue;
      if (roleOf(title)?.kind === "core")
        try {
          const info = rec(rec(await http.json(`${api}/${site}${path}`)).jobPostingInfo);
          base.location =
            places([
              place(info.location),
              ...list(info.additionalLocations).map((l) => place(l)),
            ]) ?? base.location;
          base.postedOn = day(info.startDate) ?? base.postedOn;
          base.text = prose(info.jobDescription);
        } catch {
          // The list already gave the title, the place and the link.
        }
      posts.push(base);
    }
  }
  return { jobs: matched(posts, board), open, partial: false };
}

/** One job board, read politely. Throws when it can't be read, because silence isn't "no jobs". */
export async function readBoard(
  http: HttpClient,
  board: JobBoard,
  now: number = Date.now(),
): Promise<BoardResult> {
  if (board.reader === "workday") return fromWorkday(http, board, now);
  if (board.reader === "sitemap") return fromSitemap(http, board);
  if (board.reader === "page") return fromPage(http, board);
  const service = board.reader && SERVICES[board.reader];
  if (!service) throw new PermanentFetchError("no_reader", "This job board can't be read.");
  const posts = service
    .read(await http.json(service.url(encodeURIComponent(board.board ?? ""))))
    .filter((p): p is JobPost => p !== null && isOpening(p.title));
  return { jobs: matched(posts, board), open: posts.length, partial: false };
}

const LINKED: [Reader, RegExp][] = [
  [
    "greenhouse",
    /\b(?:job-)?boards(?:\.eu)?\.greenhouse\.io\/(?:embed\/job_board(?:\/js)?\?(?:[^"'\s]*?&(?:amp;)?)?for=)?(?!embed\b)([a-z0-9_-]+)/i,
  ],
  ["lever", /\bjobs\.lever\.co\/([a-z0-9._-]+)/i],
  ["ashby", /\bjobs\.ashbyhq\.com\/([a-z0-9._%-]+)/i],
  ["workable", /\bapply\.workable\.com\/(?!(?:api|j)\/)([a-z0-9-]+)/i],
];
/** The job board a company's own page links to. */
export function linkedBoard(
  html: string,
): Pick<JobBoard, "reader" | "board" | "host" | "sites"> | null {
  for (const [reader, re] of LINKED) {
    const name = re.exec(html)?.[1];
    if (name) return { reader, board: decodeURIComponent(name) };
  }
  const w =
    /\b([a-z0-9-]+\.wd\d{1,3}\.myworkdayjobs\.com)\/(?:[a-z]{2}-[A-Z]{2}\/)?([A-Za-z0-9_-]+)/.exec(
      html,
    );
  return w?.[1] && w[2] ? { reader: "workday", host: w[1], sites: [w[2]] } : null;
}

const CAREERS =
  /\b(?:careers?|jobs?|join(?: us)?|vacanc\w*|open positions?|openings?|work with us)\b/i;

/** For an organization that isn't in the directory yet: looks for a job board on its own website. */
export async function findBoard(http: HttpClient, domain: string): Promise<JobBoard> {
  const hosts = publicHosts(domain);
  const none = (why: Unread, careers: string | null = null) => ({ orgs: [domain], careers, why });
  if (!hosts) return none("no_page");
  let failure: unknown = null;
  for (const host of hosts) {
    const home = `https://${host}/`;
    try {
      const robots = await readRobots(http, home, hosts);
      if (!robotsAllows(robots, "/")) return none("refused");
      const html = await http.text(home, hosts);
      const pages: string[] = [];
      for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)[^>]*>([\s\S]*?)<\/a>/gi)) {
        const url = https(decode(m[1] ?? ""), home);
        if (url && CAREERS.test(`${wordsIn(url)} ${str(m[2]) ?? ""}`) && !pages.includes(url))
          pages.push(url);
      }
      const direct = linkedBoard(html);
      if (direct) return { orgs: [domain], careers: pages[0] ?? home, ...direct };
      const own = pages.filter((u) => {
        const { hostname, pathname, search } = new URL(u);
        return hosts.includes(hostname) && robotsAllows(robots, pathname + search);
      });
      for (const url of own.slice(0, 3))
        try {
          const found = linkedBoard(await http.text(url, hosts));
          if (found) return { orgs: [domain], careers: url, ...found };
        } catch {
          // One broken page doesn't settle it.
        }
      const careers = own[0] ?? pages[0] ?? null;
      return none(careers ? "no_list" : "no_page", careers);
    } catch (e) {
      if (e instanceof PermanentFetchError && /^http_40[13]$/.test(e.code)) return none("refused");
      failure = e;
    }
  }
  throw failure;
}
