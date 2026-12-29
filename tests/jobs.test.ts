import { describe, expect, it } from "vitest";
import directory from "../data/job-boards.json";
import {
  boardFor,
  classify,
  hiringNote,
  hiringOf,
  isNew,
  type JobBoard,
  type JobPost,
  namedTools,
  roleOf,
} from "../domain/jobs";
import { createHttp } from "../domain/sources/http";
import { findBoard, readBoard } from "../domain/sources/jobs";
import { robotsAllows } from "../domain/sources/website";

// Every organization, job post and address below is invented.

const NOW = Date.parse("2026-12-28T12:00:00Z");
const client = (reply: (url: string, body: string) => Response | Promise<Response>) => {
  const seen: string[] = [];
  const fetchImpl = (async (u: unknown, init?: RequestInit) => {
    seen.push(String(u));
    return reply(String(u), String(init?.body ?? ""));
  }) as unknown as typeof fetch;
  return { seen, http: createHttp({ fetchImpl, sleep: async () => {} }) };
};
const json = (body: unknown) => new Response(JSON.stringify(body));
const gone = () => new Response("", { status: 404 });
/** A site with fixed pages. Anything else, robots.txt included, is a 404. */
const site = (pages: Record<string, string>) =>
  client((u) => (u in pages ? new Response(pages[u]) : gone()));
const posting = (title: string, extra: object = {}) =>
  `<script type="application/ld+json">${JSON.stringify({
    "@type": "JobPosting",
    title,
    datePosted: "2026-12-01T08:00:00Z",
    description: "<p>You will run molecular dynamics with GROMACS and OpenMM.</p>",
    jobLocation: { address: { addressLocality: "Basel", addressCountry: "CH" } },
    ...extra,
  })}</script>`;
const map = (...urls: string[]) => urls.map((u) => `<url><loc>${u}</loc></url>`).join("");
const board = (b: Partial<JobBoard>): JobBoard => ({
  orgs: ["fixture-bio.com"],
  careers: null,
  ...b,
});
const titles = (r: { jobs: { title: string }[] }) => r.jobs.map((j) => j.title);

describe("which job titles count", () => {
  it.each([
    ["Senior Computational Chemist", "core"],
    ["Principal Scientist, Computational and Medicinal Chemistry", "core"],
    ["Director, Computer-Directed Drug Design", "core"],
    ["Advisor – Molecular Dynamics", "core"],
    ["Senior Research Investigator, CADD/Cheminformatics", "core"],
    ["Postdoc in AI for protein structure prediction", "core"],
    ["AI Scientist, Antibody Engineering", "core"],
    ["Scientist, Medicinal Chemistry", "related"],
    ["Scientist, Computational Biology", "related"],
    ["Associate Director, DMPK", "related"],
    ["Machine Learning Scientist, Small Molecules", "related"],
  ])("counts %s as %s", (title, kind) => expect(roleOf(title)?.kind).toBe(kind));

  it.each([
    "Computer Aided Engineering (Modeling & Simulation)",
    "Technologist | Clinical Chemistry",
    "Synthetic Molecule Design and Development Lead",
    "Patent Counsel, Medicinal and Computational Chemistry",
    "Biologics Process Engineering Manager",
    "Sales Force Field Trainer",
    "Search & Evaluation, AI for Drug Discovery",
    "Machine Learning Engineer, Clinical Imaging",
    "AI Scientist",
    "Talent Community: Computational Chemistry",
  ])("doesn't count %s", (title) => expect(roleOf(title)).toBeNull());
});

describe("what is kept from a job post", () => {
  const post = (over: Partial<JobPost>): JobPost => ({
    title: "Computational Chemist",
    url: "https://fixture-bio.com/jobs/1",
    location: null,
    department: null,
    postedOn: null,
    text: "",
    ...over,
  });

  it("names the methods and tools and quotes the sentence that has most of them", () => {
    const job = classify(
      post({
        text: "We value teamwork and careful notes.\nYou will run molecular dynamics with GROMACS and dock molecules in Schrödinger. Benefits include docking of bicycles.",
      }),
    );
    expect(job?.workflows).toContain("molecular_dynamics");
    expect(job?.tools).toEqual(["gromacs", "schrodinger"]);
    expect(job?.quote).toBe(
      "You will run molecular dynamics with GROMACS and dock molecules in Schrödinger.",
    );
  });

  it("never keeps a sentence with contact details", () => {
    for (const line of [
      "Questions about our GROMACS molecular dynamics work go to person@example.org today.",
      "For the molecular dynamics group using GROMACS please contact the hiring manager.",
      "Call the GROMACS molecular dynamics team on +41 61 555 01 23 any weekday.",
    ])
      expect(classify(post({ text: line }))?.quote).toBeNull();
  });

  it("quotes the work, not the employer's own blurb", () => {
    const text =
      "Fixture Bio was launched to build on AlphaFold, molecular docking and molecular dynamics.\nYou will use molecular docking and keep good notes.";
    const job = classify(post({ text }));
    expect(job?.quote).toBe("You will use molecular docking and keep good notes.");
    expect(job?.tools).toEqual([]);
  });

  it("knows Boltz by its short name, but not Boltzmann", () => {
    const tools = (text: string) => classify(post({ text }))?.tools;
    expect(tools("Co-folding with Boltz, or design with BoltzGen.")).toEqual(["boltz"]);
    expect(tools("Sampling from the Boltzmann distribution.")).toEqual([]);
  });

  it("doesn't end a quote at e.g.", () => {
    const text = "Strong hands-on skills with simulation tools (e.g. GROMACS, OpenMM or RDKit).";
    expect(classify(post({ text }))?.quote).toBe(text);
  });

  it("doesn't count a vendor naming its own product as a tool it chose", () => {
    const text = "You will help our customers use Schrödinger and RDKit.";
    expect(classify(post({ text }), ["schrodinger.com"])?.tools).toEqual(["rdkit"]);
  });

  it("cuts a long quote at a word, around the first method", () => {
    const quote = classify(
      post({
        text: `${"careful planning and ".repeat(20)}molecular dynamics ${"every day ".repeat(30)}`,
      }),
    )?.quote;
    expect(quote).toMatch(/^…(?:careful|planning|and) .*molecular dynamics .*(?:every|day)…$/);
    expect(quote?.length).toBeLessThanOrEqual(242);
  });

  it("marks internships, student and postdoc posts", () => {
    const short = (title: string) => classify(post({ title }))?.shortTerm;
    expect(short("Computational Chemistry Intern")).toBe(true);
    expect(short("Postdoctoral Fellow, Protein Design")).toBe(true);
    expect(short("Internal Lead, Computational Chemistry")).toBe(false);
  });
});

describe("job board services", () => {
  const read = (b: Partial<JobBoard>, answer: unknown) => {
    const { http, seen } = client(() => json(answer));
    return readBoard(http, board(b), NOW).then((r) => ({ ...r, seen }));
  };

  it("reads Greenhouse, and counts the jobs that don't match without keeping them", async () => {
    const r = await read(
      { reader: "greenhouse", board: "fixture" },
      {
        jobs: [
          {
            title: "Computational Chemist",
            absolute_url: "https://boards.example.org/1",
            location: { name: "Basel" },
            departments: [{ name: "Research" }],
            first_published: "2026-12-17T09:00:00-05:00",
            content: "&lt;p&gt;You will use RDKit every day at work.&lt;/p&gt;",
          },
          { title: "Accountant", absolute_url: "https://boards.example.org/2" },
          { title: "General Application", absolute_url: "https://boards.example.org/3" },
          { title: "Computational Chemist", absolute_url: "javascript:alert(1)" },
          null,
        ],
      },
    );
    expect(r).toMatchObject({ open: 2, partial: false });
    expect(r.jobs).toEqual([
      expect.objectContaining({
        title: "Computational Chemist",
        location: "Basel",
        department: "Research",
        postedOn: "2026-12-17",
        tools: ["rdkit"],
        quote: "You will use RDKit every day at work.",
      }),
    ]);
  });

  it("reads Ashby, Lever and Workable", async () => {
    const ashby = await read(
      { reader: "ashby", board: "Fixture Bio" },
      {
        jobs: [
          {
            title: "Cheminformatics Lead",
            jobUrl: "https://jobs.example.org/a",
            location: "London",
            secondaryLocations: [{ location: "Boston" }],
            publishedAt: "2026-12-02T00:00:00Z",
          },
          {
            title: "Hidden Cheminformatics Lead",
            jobUrl: "https://jobs.example.org/b",
            isListed: false,
          },
        ],
      },
    );
    expect(ashby.seen).toEqual(["https://api.ashbyhq.com/posting-api/job-board/Fixture%20Bio"]);
    expect(ashby).toMatchObject({
      open: 1,
      jobs: [{ location: "London and 1 more", postedOn: "2026-12-02" }],
    });
    const lever = await read({ reader: "lever", board: "fixture" }, [
      {
        text: "Protein Design Scientist",
        hostedUrl: "https://jobs.example.org/c",
        createdAt: Date.parse("2026-11-05T10:00:00Z"),
        categories: { location: "Remote", team: "Design" },
        lists: [{ content: "<li>Work with ProteinMPNN and Rosetta on new binders</li>" }],
      },
    ]);
    expect(lever.jobs).toMatchObject([
      { department: "Design", postedOn: "2026-11-05", tools: ["rosetta", "proteinmpnn"] },
    ]);
    const workable = await read(
      { reader: "workable", board: "fixture" },
      {
        jobs: [
          {
            title: "Computational Chemist",
            url: "https://jobs.example.org/d",
            city: "Oslo",
            country: "Norway",
          },
        ],
      },
    );
    expect(workable.jobs).toMatchObject([{ location: "Oslo, Norway", postedOn: null }]);
  });

  it("searches a long Workday board by topic and opens only the core roles", async () => {
    const root = "https://fixture.wd5.myworkdayjobs.com";
    const { http, seen } = client((u, body) => {
      if (u.endsWith("robots.txt")) return gone();
      if (u.endsWith("/jobs")) {
        const { searchText } = JSON.parse(body);
        const jobs = [
          { title: "Accountant", externalPath: "/job/x/1" },
          {
            title: "Computational Chemist",
            externalPath: "/job/x/2",
            postedOn: "Posted 3 Days Ago",
          },
          {
            title: "Scientist, DMPK",
            externalPath: "/job/x/3",
            postedOn: "Posted 30+ Days Ago",
            locationsText: "2 Locations",
          },
        ];
        return json({ total: searchText ? 3 : 400, jobPostings: searchText ? jobs : [] });
      }
      return json({
        jobPostingInfo: {
          location: "Boston",
          startDate: "2026-12-24",
          jobDescription: "<p>You will run docking with GNINA.</p>",
        },
      });
    });
    const r = await readBoard(
      http,
      board({ reader: "workday", host: "fixture.wd5.myworkdayjobs.com", sites: ["Careers"] }),
      NOW,
    );
    expect(r).toMatchObject({
      open: 400,
      jobs: [
        {
          title: "Computational Chemist",
          location: "Boston",
          postedOn: "2026-12-24",
          url: `${root}/Careers/job/x/2`,
        },
        { title: "Scientist, DMPK", location: "2 Locations", postedOn: null },
      ],
    });
    expect(seen.filter((u) => u.includes("/Careers/job/"))).toEqual([
      `${root}/wday/cxs/fixture/Careers/job/x/2`,
    ]);
  });

  it("fails loudly when the answer isn't a job list", async () => {
    const { http } = client(() => new Response("<html>Please wait</html>"));
    await expect(readBoard(http, board({ reader: "lever", board: "fixture" }))).rejects.toThrow();
  });

  it("only talks to the job services it knows", async () => {
    const { http, seen } = client(() => json({}));
    await expect(http.json("https://wd5.myworkdayjobs.com.example.org/jobs")).rejects.toThrow();
    await expect(http.json("https://api.example.org/jobs")).rejects.toThrow();
    expect(seen).toEqual([]);
  });
});

describe("career sites", () => {
  const home = "https://jobs.fixture-bio.com";
  const listed = board({ reader: "sitemap", maps: [`${home}/sitemap.xml`], path: "/job/" });

  it("opens only the posts whose address names a role, and trusts the title on the page", async () => {
    const { http, seen } = site({
      [`${home}/robots.txt`]: "User-agent: *\nDisallow: /job/private",
      [`${home}/sitemap.xml`]: map(
        `${home}/job/computational-chemist/1`,
        `${home}/job/accountant/2`,
        `${home}/job/drug-design-lead/3`,
        `${home}/job/private-computational-chemist/4`,
        `${home}/job/computational-chemistry-lead/5`,
        `${home}/about`,
        "https://elsewhere.org/job/computational-chemist/6",
      ),
      [`${home}/job/computational-chemist/1`]: posting("Computational Chemist (m/f/d)"),
      [`${home}/job/drug-design-lead/3`]: posting("Graphic Designer"),
      [`${home}/job/computational-chemistry-lead/5`]: posting("Computational Chemistry Lead", {
        validThrough: "2020-01-01",
      }),
    });
    const r = await readBoard(http, listed);
    expect(r).toMatchObject({
      open: 5,
      partial: true,
      jobs: [
        {
          title: "Computational Chemist (m/f/d)",
          location: "Basel, CH",
          postedOn: "2026-12-01",
          tools: ["gromacs", "openmm"],
        },
      ],
    });
    expect(seen.filter((u) => /accountant|private|elsewhere|about/.test(u))).toEqual([]);
  });

  it("reads pages that mark the fields in the page itself", async () => {
    const page = (place: string, body = "") => `<style>[itemprop="title"] { color: red }</style>
      <meta itemprop="datePosted" content="Mon Dec 14 02:00:00 UTC 2026">${place}
      <span itemprop="title" class="x">Computational Chemist</span>
      <div class="y" itemprop="description"><p>You will run docking with GNINA here.</p></div>${body}`;
    const geo = (city: string, region: string, country: string) =>
      `<meta itemprop="addressLocality" content="${city}"><meta itemprop="addressRegion" content="${region}"><meta itemprop="addressCountry" content="${country}">`;
    const at = async (html: string) => {
      const url = `${home}/job/computational-chemist/1`;
      const { http } = site({ [`${home}/sitemap.xml`]: map(url), [url]: html });
      return (await readBoard(http, listed)).jobs[0];
    };
    expect(await at(page(geo("Vienna", "Wien", "AT")))).toMatchObject({
      title: "Computational Chemist",
      location: "Vienna, Wien, AT",
      postedOn: "2026-12-14",
      tools: ["gnina"],
    });
    // One employer's pages cut "Germany" to "Germ". Half a word helps nobody.
    expect((await at(page(geo("Biberach", "Germ", "Ba"))))?.location).toBe("Biberach");
    expect((await at(page("", `<span class="jobGeoLocation">Oslo, NO</span>`)))?.location).toBe(
      "Oslo, NO",
    );
  });

  it("falls back to the page's name without its site's name", async () => {
    const url = `${home}/job/protein-design-fellow/1`;
    const { http } = site({
      [`${home}/sitemap.xml`]: map(url),
      [url]: "<title>Research Fellow (Protein Design) Job Details | Fixture University</title>",
    });
    expect(titles(await readBoard(http, listed))).toEqual(["Research Fellow (Protein Design)"]);
  });

  it("doesn't claim a total when the site's list was cut off, and reads its search pages", async () => {
    const found = `${home}/job/head-of-molecular-design/900`;
    const { http } = site({
      [`${home}/sitemap.xml`]: map(
        ...Array.from({ length: 100 }, (_, i) => `${home}/job/accountant/${i}`),
      ),
      [`${home}/search?q=design`]: `<a href="/job/head-of-molecular-design/900">Head</a>`,
      [found]: posting("Head of Molecular Design"),
    });
    const r = await readBoard(http, { ...listed, search: [`${home}/search?q=design`] });
    expect(r).toMatchObject({ open: null, partial: true, jobs: [{ url: found }] });
  });

  it("never reads an empty or forbidden list as no open jobs", async () => {
    await expect(readBoard(site({ [`${home}/sitemap.xml`]: map() }).http, listed)).rejects.toThrow(
      /empty/,
    );
    const { http, seen } = site({
      [`${home}/robots.txt`]: "User-agent: *\nDisallow: /",
      [`${home}/sitemap.xml`]: map(`${home}/job/computational-chemist/1`),
    });
    await expect(readBoard(http, listed)).rejects.toThrow(/robots/);
    expect(seen).toEqual([`${home}/robots.txt`]);
  });

  it("reads the links on a careers page, and says it may not be complete", async () => {
    const careers = `${home}/careers`;
    const { http, seen } = site({
      [careers]: `<a href="/careers">Protein design careers</a>
        <a href="/open/1"><!-- <h3>Old</h3> --><h3>Computational Chemist</h3><p>Medicinal chemistry</p></a>
        <a href="/open/2"><p>Medicinal chemistry</p><a href="/open/2">Office Manager</a>
        <a href="/open/3">Cheminformatics Scientist Learn more</a>
        <a href="https://elsewhere.org/open/4">Computational Chemist</a>`,
      [`${home}/open/1`]: "<h1>Computational Chemist</h1><p>You will run docking with GNINA.</p>",
      [`${home}/open/3`]: "<h1>Cheminformatics Scientist</h1>",
    });
    const r = await readBoard(http, board({ reader: "page", careers, path: "/open/" }));
    expect(r).toMatchObject({ open: null, partial: true });
    expect(titles(r)).toEqual(["Cheminformatics Scientist", "Computational Chemist"]);
    expect(seen.some((u) => /open\/2|elsewhere/.test(u))).toBe(false);
  });

  it("lists posts kept by another service by title and link, without opening them", async () => {
    const careers = "https://www.fixture-bio.com/careers";
    const link = "https://careers.example.org/jobs/7/x";
    const { http, seen } = site({ [careers]: `<a href="${link}">Computational Chemist</a>` });
    const r = await readBoard(
      http,
      board({ reader: "page", careers, path: "/jobs/", host: "careers.example.org" }),
    );
    expect(r.jobs).toMatchObject([{ title: "Computational Chemist", url: link, quote: null }]);
    expect(seen).not.toContain(link);
  });
});

describe("what a board says about hiring", () => {
  const read = {
    status: "read" as const,
    why: null,
    open: 14,
    partial: false,
    core: 0,
    related: 0,
  };
  const cases: [string, Parameters<typeof hiringNote>[0], string, string][] = [
    ["not read yet", undefined, "unknown", "hasn't been read yet"],
    ["unreadable", { ...read, status: "unread", why: "refused" }, "unknown", "can't tell"],
    ["failed", { ...read, status: "failed", core: 2 }, "unknown", "can't tell"],
    ["nothing found", read, "none", "It lists 14 open jobs. We found none"],
    ["nothing open", { ...read, open: 0 }, "none", "no open jobs"],
    ["cut short", { ...read, open: null, partial: true }, "none", "may not list every job"],
    ["one job", { ...read, core: 1, related: 2 }, "core", "1 computational chemistry job and 2"],
    ["related only", { ...read, related: 1 }, "related", "1 related science job open, out of 14"],
  ];
  it.each(cases)("%s", (_, board, hiring, note) => {
    expect(hiringOf(board)).toBe(hiring);
    expect(hiringNote(board)).toContain(note);
  });

  it("calls a job new for two weeks after it was posted or first seen", () => {
    const job = (postedOn: string | null, foundAt: number | null = null) =>
      isNew({ postedOn, foundAt }, NOW);
    expect(job("2026-12-20")).toBe(true);
    expect(job("2026-12-01")).toBe(false);
    expect(job(null)).toBe(false);
    expect(job(null, Date.parse("2026-12-27"))).toBe(true);
  });

  it("counts teams, not jobs, and counts a shared job board once", () => {
    const tools = namedTools([
      { orgs: ["a", "b"], tools: ["gromacs", "amber"] },
      { orgs: ["a", "b"], tools: ["gromacs"] },
      { orgs: ["c"], tools: ["gromacs"] },
    ]);
    expect(tools.map((t) => [t.label, t.teams, t.axon])).toEqual([
      ["GROMACS", 2, true],
      ["AMBER", 1, false],
    ]);
  });
});

describe("robots.txt rules", () => {
  it.each([
    ["Disallow: */apply", "/jobs/1", true],
    ["Disallow: */apply", "/jobs/1/apply", false],
    ["Disallow: /*?*id=", "/jobs?page=2&id=3", false],
    ["Disallow: /*?*id=", "/jobs/id", true],
    ["Disallow: /x$", "/x", false],
    ["Disallow: /x$", "/x/y", true],
    ["Disallow: /*.pdf$", "/a/b.pdf", false],
    ["Disallow: /jobs\nAllow: /jobs", "/jobs/1", true],
    ["Disallow: /\nAllow: /jobs/", "/jobs/1", true],
    ["Disallow:", "/jobs", true],
  ])("%j on %s is allowed: %s", (rules, path, allowed) =>
    expect(robotsAllows(`User-agent: *\n${rules}`, path)).toBe(allowed),
  );
});

describe("finding an organization's job board", () => {
  it("follows the careers link on its own website", async () => {
    const { http } = site({
      "https://fixture-bio.com/": `<a href="/join">Join us</a>`,
      "https://fixture-bio.com/join": `<script src="https://boards.greenhouse.io/embed/job_board/js?for=fixturebio"></script>`,
    });
    expect(await findBoard(http, "fixture-bio.com")).toMatchObject({
      reader: "greenhouse",
      board: "fixturebio",
      careers: "https://fixture-bio.com/join",
    });
  });

  it("says why when there is nothing to read", async () => {
    const page = (html: string) =>
      findBoard(site({ "https://fixture-bio.com/": html }).http, "fixture-bio.com");
    expect(await page(`<a href="/jobs">Jobs</a>`)).toMatchObject({
      why: "no_list",
      careers: "https://fixture-bio.com/jobs",
    });
    expect(await page("<p>Hello</p>")).toMatchObject({ why: "no_page", careers: null });
    const closed = client(() => new Response("", { status: 403 }));
    expect(await findBoard(closed.http, "fixture-bio.com")).toMatchObject({ why: "refused" });
    expect(await findBoard(closed.http, "localhost")).toMatchObject({ why: "no_page" });
  });

  it("finds each organization in the directory by its website or its OpenAlex id", () => {
    const boards = directory.boards as JobBoard[];
    expect(boardFor(boards, { domain: "relaytx.com", openalexId: null })?.reader).toBe(
      "greenhouse",
    );
    expect(boardFor(boards, { domain: null, openalexId: "I4405282460" })?.reader).toBe("sitemap");
    expect(boardFor(boards, { domain: "fixture-bio.com", openalexId: null })).toBeNull();
    // Each entry either can be read or says why not, and nobody is listed twice.
    expect(boards.filter((b) => Boolean(b.reader) === Boolean(b.why))).toEqual([]);
    const orgs = boards.flatMap((b) => b.orgs);
    expect(orgs.length).toBe(new Set(orgs).size);
  });
});
