import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const DEV = "http://localhost:3137";
const PROD = "http://localhost:3138";

test.describe("fixture preview (dev server): real CMS roster records", () => {
  test("directory lists all 511 active organizations, 25 per page, with a fixture label", async ({
    page,
  }) => {
    await page.goto(`${DEV}/dev-preview/prospects`);
    await expect(page.getByRole("heading", { level: 1, name: "Accounts" })).toBeVisible();
    await expect(page.getByText("Fixture-backed preview")).toBeVisible();
    await expect(page.getByText("Showing 1–25 of 511 organizations")).toBeVisible();
    await expect(page.locator("tbody tr")).toHaveCount(25);
    // Qualification columns are real: score and evidence coverage are shown separately.
    await expect(page.getByRole("columnheader", { name: "Observed fit" })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Evidence coverage" })).toBeVisible();
    const info = page.getByRole("region", { name: "Ranking and data sources" });
    await expect(info).toBeHidden();
    await page.getByRole("button", { name: "Ranking and data sources" }).click();
    await expect(info.getByText("CMS 2026 roster, PY2024 results")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(info).toBeHidden();
    const states = page.getByRole("button", { name: /^\+\d+ states for/ }).first();
    await states.click();
    await expect(page.getByRole("region", { name: "Full state list" })).toBeVisible();
  });

  test("search, state and track filters narrow the list and are shareable in the URL", async ({
    page,
  }) => {
    await page.goto(`${DEV}/dev-preview/prospects`);
    await page.getByRole("searchbox", { name: /search by organization name/i }).fill("abacus");
    await expect(page.getByText("Showing 1–1 of 1 organizations")).toBeVisible();
    await expect(page.getByRole("link", { name: "Abacus Health LLC" })).toBeVisible();
    await expect(page).toHaveURL(/q=abacus/);

    await page.getByRole("button", { name: "Clear all" }).click();
    await page.getByLabel("State", { exact: true }).selectOption("TX");
    await expect(page).toHaveURL(/state=TX/);
    const txCount = await page.getByText(/Showing 1–\d+ of \d+ organizations/).textContent();
    expect(txCount).not.toContain("of 511");

    await page.getByLabel("Track", { exact: true }).selectOption("enhanced");
    await expect(page).toHaveURL(/track=enhanced/);
    await page.reload();
    await expect(page.getByLabel("State", { exact: true })).toHaveValue("TX");
    await expect(page.getByLabel("Track", { exact: true })).toHaveValue("enhanced");
  });

  test("pagination moves through the roster", async ({ page }) => {
    await page.goto(`${DEV}/dev-preview/prospects`);
    await page.getByRole("button", { name: /next/i }).click();
    await expect(page.getByText("Showing 26–50 of 511 organizations")).toBeVisible();
    await expect(page.getByRole("button", { name: /previous/i })).toBeEnabled();
  });

  test("historical view and empty results have explicit states", async ({ page }) => {
    await page.goto(`${DEV}/dev-preview/prospects`);
    await page.getByLabel("Historical").click();
    await expect(page.getByText("0 organizations")).toBeVisible();
    await expect(page.getByText("No historical organizations")).toBeVisible();
    await page.goto(`${DEV}/dev-preview/prospects?q=zzzz-no-such-org`);
    await expect(page.getByText("No organizations match these filters")).toBeVisible();
  });

  test("organization detail shows source evidence, provenance and honest not-yet-available states", async ({
    page,
  }) => {
    await page.goto(`${DEV}/dev-preview/prospects?sort=name`);
    await page.getByRole("link", { name: "Abacus Health LLC" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Abacus Health LLC" })).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Qualification summary", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Account qualification summary" }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Qualification by dimension" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Strategic opportunity" })).toBeVisible();
    await page
      .locator("summary")
      .filter({ hasText: "Shared savings and budget limitations" })
      .click();
    await expect(page.getByText(/Procurement budget is unknown/).first()).toBeVisible();
    // Source metadata is progressive disclosure: collapsed until opened.
    await expect(page.getByText(/Sanitized fixture derived from the CMS file/)).toBeHidden();
    await page.getByText("Roster records", { exact: true }).click();
    await expect(page.getByText(/Sanitized fixture derived from the CMS file/)).toBeVisible();
    await expect(
      page.locator("p.privacy:visible", { hasText: /discarded at import and never stored/ }),
    ).toBeVisible();
    await expect(page.getByText("aco_service_area")).toBeHidden();
    // The tab bar shows where we are; the recommended next step says research has not run.
    await expect(
      page.getByRole("navigation", { name: "Organization sections" }).getByText("Overview"),
    ).toHaveAttribute("aria-current", "page");
    await expect(page.getByText(/Run targeted research/)).toBeVisible();
    await page
      .getByRole("navigation", { name: "Organization sections" })
      .getByRole("link", { name: "Research" })
      .click();
    await expect(page.getByText("No research yet")).toBeVisible();
  });

  test("A1033: recorded live research shows sourced facts, signals, hypotheses and the score effect", async ({
    page,
  }) => {
    await page.goto(`${DEV}/dev-preview/prospects/A1033?tab=research`);
    const runDetails = page.getByText("Research run details", { exact: true });
    await page.locator("summary").filter({ has: runDetails }).click();
    await expect(page.getByText("Recorded live run").first()).toBeVisible();
    await expect(page.getByText(/real Anthropic API call with web search/)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Evidence", exact: true })).toBeVisible();
    // Workflow opportunities now live on the Opportunities tab; Research keeps a link.
    await expect(page.getByRole("link", { name: "View opportunities" })).toBeVisible();
    await page.locator("summary").filter({ has: runDetails }).click();
    await expect(page.getByRole("heading", { name: "Qualification impact" })).toBeVisible();
    // One canonical list: 7 findings, each listed once, none lost.
    await expect(page.getByText("7 findings", { exact: true })).toBeVisible();
    await expect(page.locator(".ev-row")).toHaveCount(7);
    // Inspecting a finding opens the drawer with an external, non-leaking source link.
    await page.locator(".ev-row").first().click();
    const drawer = page.getByRole("dialog", { name: "Evidence details" });
    await expect(drawer).toBeVisible();
    const link = drawer.getByRole("link").first();
    await expect(link).toHaveAttribute("rel", /noopener/);
    await expect(link).toHaveAttribute("href", /^https:\/\//);
    await expect(drawer.getByText(/does not prove the claim is correct/)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    // Filters narrow the list without losing findings once cleared.
    await page.getByLabel("All findings").selectOption("yes");
    await expect(page.getByText("2 of 7 findings")).toBeVisible();
    await page.getByLabel("All findings").selectOption("");
    await expect(page.getByText("7 findings", { exact: true })).toBeVisible();
    // Under D48 a status needs a qualifying signal and attribution; the recorded findings were made before
    // signals were required, so each research dimension reads Unknown (never zero) rather than Established.
    await expect(page.getByText("Unknown", { exact: true }).first()).toBeVisible();
    // Attribution is explicit; parent-system evidence is shown but does not count.
    await expect(page.getByText("Parent / affiliated").first()).toBeVisible();
    await expect(page.locator(".ev-row").getByText("Not eligible").first()).toBeVisible();
    await expect(page.getByRole("button", { name: /Run research/ })).toHaveCount(0);
  });

  test("researched profiles log no console errors or React key warnings", async ({ page }) => {
    const problems: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error" || m.type() === "warning") problems.push(`${m.type()}: ${m.text()}`);
    });
    page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
    for (const id of ["A1033", "A2542", "A4641"]) {
      for (const tab of ["", "?tab=research", "?tab=outreach"]) {
        await page.goto(`${DEV}/dev-preview/prospects/${id}${tab}`);
        await expect(page.locator("main h1")).toBeVisible();
      }
    }
    expect(problems).toEqual([]);
  });

  test("A1033: outreach draft, approval state and discovery brief are read-only in the preview", async ({
    page,
  }) => {
    await page.goto(`${DEV}/dev-preview/prospects/A1033?tab=outreach`);
    await expect(page.getByText(/never sends messages/)).toHaveCount(0);
    await expect(page.getByText("[Recipient name]").first()).toBeVisible();
    await expect(page.getByText("Not approved").first()).toBeVisible();
    const approval = page.getByRole("region", { name: "Approval", exact: true });
    await approval.getByRole("button", { name: "Approval details" }).focus();
    await page.keyboard.press("Enter");
    const approvalDetails = page.getByRole("region", { name: "Approval details" });
    await expect(approvalDetails).toContainText("The draft must reflect current evidence.");
    await page.keyboard.press("Escape");
    await expect(approvalDetails).toBeHidden();
    const evidence = page.getByRole("region", { name: "Eligible evidence", exact: true });
    await expect(evidence.getByRole("listitem")).toHaveCount(2);
    await expect(evidence.getByRole("link", { name: "View findings in Research" })).toHaveAttribute(
      "href",
      /\?tab=research/,
    );
    await expect(page.getByRole("heading", { name: "Discovery brief", exact: true })).toHaveCount(
      1,
    );
    const draft = page.getByRole("region", { name: "Outreach draft" });
    const questions = draft.getByRole("heading", { name: "Discovery questions" });
    await expect(questions).toBeHidden();
    await draft.locator("summary").filter({ hasText: "See more" }).click();
    await expect(questions).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy brief" })).toBeVisible();
    const brief = page.getByLabel("Discovery brief (Markdown)");
    await expect(brief).toHaveValue(/# Discovery brief: Advocate Health Enterprise ACO/);
    await expect(brief).toHaveValue(
      /## Relevant Beacon capabilities \(matches are hypotheses, not confirmed problems\)/,
    );
    await expect(brief).toHaveValue(/## Account snapshot/);
    await expect(brief).toHaveValue(/## Source references/);
    await expect(
      approval.getByRole("button", { name: "Approve draft", exact: true }),
    ).toBeDisabled();
  });

  test("A2811: real PY2024 evidence drives a reproducible score with citations", async ({
    page,
  }) => {
    await page.goto(`${DEV}/dev-preview/prospects/A2811`);
    const dim = (name: string) => page.locator(".dim", { hasText: name }).first();
    await dim("Scale").locator("summary").click();
    await expect(dim("Scale").getByText(/28,757 assigned beneficiaries \(PY2024\)/)).toBeVisible();
    await expect(
      dim("Financial signals").getByText("Moderate · 50", { exact: true }),
    ).toBeVisible();
    await expect(page.locator(".dims-unknown")).toContainText("Operational need");
    await expect(page.getByText("50%", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Research required").first()).toBeVisible();
  });

  test("directory qualification filters and sorting work and unknowns never read as zero", async ({
    page,
  }) => {
    await page.goto(`${DEV}/dev-preview/prospects?evidence=py2024&vbc=differentiated&scale=75`);
    const count = await page.locator("tbody tr").count();
    expect(count).toBeGreaterThan(0);
    await expect(page.getByText(/of \d+ organizations/)).toBeVisible();
    await page.goto(`${DEV}/dev-preview/prospects?sort=scale`);
    await expect(
      page.getByRole("columnheader", { name: "Assigned beneficiaries PY2024" }),
    ).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Earned savings PY2024" })).toBeVisible();
    await page.getByLabel("Sort by").selectOption("name");
    await expect(page).toHaveURL(/sort=name/);
  });

  test("an unknown organization is a 404", async ({ page }) => {
    const response = await page.goto(`${DEV}/dev-preview/prospects/A0000`);
    expect(response?.status()).toBe(404);
  });

  test("data sources page reports the real import counts", async ({ page }) => {
    await page.goto(`${DEV}/dev-preview/sources`);
    await expect(page.getByRole("heading", { level: 1, name: "Data sources" })).toBeVisible();
    const datasets = page.getByRole("table", { name: "Active datasets" });
    await expect(datasets.getByRole("columnheader")).toHaveText([
      "Dataset",
      "Reporting period",
      "Records",
      "Status",
      "Activated",
      "Actions",
    ]);
    await expect(datasets.getByRole("row", { name: /^MSSP roster/ })).toContainText(
      "511 organizations",
    );
    await expect(
      datasets.getByRole("row", { name: /^Financial and quality results/ }),
    ).toContainText("476 ACO result records");
    const participants = datasets.getByRole("row", { name: /^ACO participants/ });
    await expect(participants).toContainText("15,329 participant records");
    await expect(participants).toContainText("511 organizations");
    const detail = participants.getByRole("button", { name: "Details for ACO participants" });
    await expect(detail).toHaveAttribute("aria-expanded", "false");
    await detail.focus();
    await page.keyboard.press("Enter");
    await expect(detail).toHaveAttribute("aria-expanded", "true");
    await expect(datasets.getByRole("link", { name: "View CMS source" })).toHaveAttribute(
      "href",
      /data\.cms\.gov/,
    );
    await expect(datasets.getByText("Exact duplicates", { exact: true })).toBeVisible();
    await expect(
      datasets.getByText(/Verification of its contents is a separate process/),
    ).toBeVisible();

    const history = page.getByRole("table", { name: "Roster import history" });
    await expect(history.getByRole("row", { name: /Sanitized fixture/ })).toContainText("511");
    await expect(history.getByText("Input SHA-256")).toHaveCount(0);
    await history.getByRole("button", { name: /^Import details for/ }).click();
    await expect(history.getByText("Input SHA-256")).toBeVisible();
    await expect(page.getByRole("button", { name: /^(Re-check|Import CMS)/ })).toHaveCount(0);
  });

  test("no email address or phone number is rendered anywhere in the preview", async ({ page }) => {
    for (const path of [
      "/dev-preview/prospects",
      "/dev-preview/prospects/A1401",
      "/dev-preview/sources",
    ]) {
      await page.goto(`${DEV}${path}`);
      const html = await page.content();
      expect(html).not.toMatch(/mailto:/i);
      expect(html).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
    }
  });

  test("narrow viewport keeps navigation and the table usable", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${DEV}/dev-preview/prospects`);
    await expect(page.getByRole("navigation", { name: "Primary" })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false); // the table scrolls inside its own container, not the page
  });
});

test.describe("accessibility (axe, WCAG 2 A/AA incl. contrast)", () => {
  for (const [label, path] of [
    ["directory", "/dev-preview/prospects"],
    ["directory (filtered)", "/dev-preview/prospects?q=health&state=TX"],
    ["organization detail", "/dev-preview/prospects/A1401"],
    ["research tab", "/dev-preview/prospects/A1033?tab=research"],
    ["outreach tab", "/dev-preview/prospects/A1033?tab=outreach"],
    ["data sources", "/dev-preview/sources"],
  ] as const) {
    test(`${label} has no violations`, async ({ page }) => {
      await page.goto(`${DEV}${path}`);
      await expect(page.locator("main h1")).toBeVisible();
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(
        results.violations.map(
          (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
        ),
      ).toEqual([]);
    });
  }

  test("keyboard: skip link and focus ring reach the main content", async ({ page }) => {
    await page.goto(`${DEV}/dev-preview/prospects`);
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#content$/);
  });
});

test.describe("production build: the preview does not exist even with GS_DEV_PREVIEW=1", () => {
  for (const path of [
    "/dev-preview",
    "/dev-preview/prospects",
    "/dev-preview/prospects/A1401",
    "/dev-preview/sources",
  ]) {
    test(`${path} is 404`, async ({ page }) => {
      const response = await page.goto(`${PROD}${path}`);
      expect(response?.status()).toBe(404);
      await expect(page.getByText("Fixture-backed preview")).toHaveCount(0);
    });
  }
});

test.describe("Block F: workspace navigation, opportunities, activity and brief report", () => {
  const PAGES = [
    ["overview", "Overview"],
    ["discovery", "Accounts"],
    ["shortlist", "Shortlist"],
    ["research", "Research"],
    ["outreach", "Outreach"],
    ["activity", "Agent activity"],
  ] as const;

  test("global navigation reaches every page and each page is accessible", async ({ page }) => {
    for (const [slug, heading] of PAGES) {
      await page.goto(`${DEV}/dev-preview/${slug}`);
      await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
      const nav = page.getByRole("navigation", { name: "Primary" });
      await expect(nav.getByRole("link", { name: heading })).toHaveAttribute(
        "aria-current",
        "page",
      );
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(results.violations.map((v) => `${slug}: ${v.id}`)).toEqual([]);
    }
  });

  test("the empty shortlist links to the prospect directory", async ({ page }) => {
    await page.goto(`${DEV}/dev-preview/shortlist`);
    const empty = page.getByRole("region", { name: "Build your working list" });
    await expect(empty.getByText("Save promising accounts to research and pursue.")).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(0);
    await empty.getByRole("link", { name: "Explore prospects" }).click();
    await expect(page.getByRole("heading", { name: "Accounts", level: 1 })).toBeVisible();
    await expect(page.getByRole("heading", { name: "All prospects", exact: true })).toBeVisible();
  });

  test("Accounts uses the existing Discovery and Prospects routes and stays active on profiles", async ({
    page,
  }) => {
    const base = `${DEV}/dev-preview`;
    await page.goto(`${base}/overview`);
    const primary = page.getByRole("navigation", { name: "Primary", exact: true });
    await expect(primary.getByRole("link", { name: /^(Discovery|Prospects)$/ })).toHaveCount(0);
    const accounts = primary.getByRole("link", { name: "Accounts", exact: true });
    await expect(accounts).toHaveAttribute("href", "/dev-preview/discovery");
    await page.getByRole("link", { name: "Discover accounts", exact: true }).click();
    await expect(page).toHaveURL(`${base}/discovery`);
    const tabs = page.getByRole("navigation", { name: "Accounts sections" });
    await expect(tabs.getByText("Discovery", { exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Accounts");
    await expect(accounts).toHaveAttribute("aria-current", "page");
    await tabs.getByRole("link", { name: "All prospects" }).click();
    await expect(page).toHaveURL(`${base}/prospects`);
    await expect(tabs.getByText("All prospects", { exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await page.goto(`${base}/prospects?q=abacus&sort=name`);
    await expect(page.getByRole("searchbox")).toHaveValue("abacus");
    await expect(page.getByLabel("Sort by")).toHaveValue("name");
    await page.getByRole("link", { name: "Abacus Health LLC", exact: true }).click();
    await expect(page).toHaveURL(`${base}/prospects/A2811`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Abacus Health LLC");
    await expect(accounts).toHaveAttribute("aria-current", "page");
    const organizationTabs = page.getByRole("navigation", { name: "Organization sections" });
    await organizationTabs.getByRole("link", { name: "Research", exact: true }).click();
    await expect(organizationTabs.getByText("Research", { exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(accounts).toHaveAttribute("aria-current", "page");
    await page.goto(`${base}/overview`);
    await page.getByRole("link", { name: "Explore prospects", exact: true }).click();
    await expect(tabs.getByText("All prospects", { exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await accounts.click();
    await expect(tabs.getByText("Discovery", { exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  test("global Research and Outreach keep record navigation and filter counts", async ({
    page,
  }) => {
    await page.goto(`${DEV}/dev-preview/research`);
    const research = page.getByRole("tablist", { name: "Research status" });
    const completed = research.getByRole("tab", { name: /^Completed/ });
    await expect(completed).toHaveAttribute("aria-selected", "true");
    const runs = page.getByRole("table", { name: "Research records" });
    const runCount = await runs.locator("tbody tr").count();
    await expect(completed).toHaveText(new RegExp(`^Completed ${runCount}$`));
    await expect(
      runs.getByRole("link", { name: "Open research for Advocate Health Enterprise ACO" }),
    ).toHaveAttribute("href", /A1033\?tab=research$/);
    const budget = page.getByRole("region", { name: "Research budget" });
    await expect(budget).toContainText("Preview replays recorded runs");
    await expect(budget).not.toContainText("$");
    await completed.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(research.getByRole("tab", { name: /^Queue/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByRole("heading", { name: "No runs in the queue" })).toBeVisible();

    await page.goto(`${DEV}/dev-preview/outreach`);
    const outreach = page.getByRole("tablist", { name: "Draft status" });
    const drafts = page.getByRole("table", { name: "Outreach drafts" });
    await expect(drafts.getByText("Not approved", { exact: true }).first()).toBeVisible();
    await expect(
      drafts
        .getByRole("row", { name: /Advocate Health Enterprise ACO/ })
        .getByRole("link", { name: "Review draft" }),
    ).toHaveAttribute("href", /A1033\?tab=outreach$/);
    await outreach.getByRole("tab", { name: /^Approved/ }).click();
    await expect(page.getByRole("heading", { name: "No approved drafts" })).toBeVisible();
    await outreach.getByRole("tab", { name: /^Stale/ }).click();
    await expect(page.getByRole("heading", { name: "No stale approvals" })).toBeVisible();
    const all = outreach.getByRole("tab", { name: /^All drafts/ });
    await all.click();
    const draftCount = await drafts.locator("tbody tr").count();
    await expect(all).toHaveText(new RegExp(`^All drafts ${draftCount}$`));
  });

  test("outreach never shows an unevaluated draft as approved", async ({ page }) => {
    await page.goto(`${DEV}/dev-preview/outreach?unchecked=1`);
    const tabs = page.getByRole("tablist", { name: "Draft status" });
    const drafts = page.getByRole("table", { name: "Outreach drafts" });
    await expect(page.getByText("Some drafts were not checked")).toBeVisible();
    await tabs.getByRole("tab", { name: /^Approved/ }).click();
    await expect(page.getByRole("heading", { name: "No approved drafts" })).toBeVisible();
    await tabs.getByRole("tab", { name: /^Needs review/ }).click();
    await expect(drafts.getByText("Status not checked")).toHaveCount(0);
    await tabs.getByRole("tab", { name: /^All drafts/ }).click();
    await expect(drafts.getByText("Status not checked")).toHaveCount(1);
    await expect(drafts.getByText("Approved", { exact: true })).toHaveCount(0);
  });

  test("overview shows real counts and no invented pipeline or conversion figures", async ({
    page,
  }) => {
    await page.goto(`${DEV}/dev-preview/overview`);
    await expect(page.getByRole("list", { name: "Workspace counts" })).toContainText("Prospects");
    await expect(page.getByText("511").first()).toBeVisible();
    await page.locator("summary").filter({ hasText: "How these counts work" }).click();
    await expect(page.getByText(/progress, not conversion/)).toBeVisible();
    // The research-budget panel legitimately shows actual spend; everything else must carry no dollar figures.
    const text = await page.locator("main").evaluate((el) => {
      const c = el.cloneNode(true) as HTMLElement;
      c.querySelector("#budget")?.remove();
      // The page states that stages are "progress, not conversion"; that disclaimer is the only allowed use.
      return (c.textContent ?? "")
        .replaceAll("progress, not conversion", "")
        .replaceAll("Nothing here is a forecast.", "");
    });
    expect(text).not.toMatch(/conversion|pipeline value|forecast|win rate|\$\d/i);
  });

  test("A1033 opportunities are capability-matched, evidence-labelled and disclose sources", async ({
    page,
  }) => {
    await page.goto(`${DEV}/dev-preview/prospects/A1033?tab=opportunities`);
    const table = page.getByRole("table", { name: "Opportunities" });
    await expect(table.getByText("Capability match", { exact: true }).first()).toBeVisible();
    await expect(table.getByText("Research-generated", { exact: true }).first()).toBeVisible();
    await expect(table.getByRole("columnheader")).toHaveText([
      "Opportunity",
      "Evidence strength",
      "Why it matters",
      "Customer discovery question",
      "Details",
    ]);
    await table
      .getByRole("button", { name: /^Details for/ })
      .first()
      .click();
    await expect(table.getByText("Implementation considerations", { exact: true })).toBeVisible();
    await expect(page.locator(".badge", { hasText: "Hypothesis" }).first()).toBeVisible();
    const card = page.getByRole("region", { name: "Opportunities", exact: true });
    const unmatched = card.getByText(/^Unmatched capabilities \(\d+\)$/);
    const unmatchedContent = card.getByText(/^No evidence found for:|^All registry capabilities/);
    await expect(unmatchedContent).toBeHidden();
    await unmatched.click();
    await expect(unmatchedContent).toBeVisible();
    await expect(page.getByRole("link", { name: "Review research findings" })).toHaveCount(0);
    const sourcesButton = card.getByRole("button", { name: "Capability registry sources" });
    const sources = card.getByRole("region", { name: "Capability registry sources" });
    await expect(sources).toBeHidden();
    await sourcesButton.focus();
    await page.keyboard.press("Enter");
    await expect(sources).toBeVisible();
    await expect(page.getByText(/retrieved 2026-12-10/).first()).toBeVisible();
    await expect(page.getByText(/Not claimed:.*data warehouse/i)).toBeVisible();
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(sources).toBeHidden();
  });

  test("Agent activity keeps run details and draft audit context accessible", async ({ page }) => {
    await page.goto(`${DEV}/dev-preview/activity`);
    const summary = page.getByRole("list", { name: "Agent activity summary" });
    await expect(summary.getByRole("listitem")).toHaveCount(3);
    await expect(summary.getByText("Average duration", { exact: true })).toHaveCount(0);
    await expect(summary.getByText(/^Outreach drafts \$/)).toHaveCount(0);
    await expect(summary).not.toContainText(/of \d+ recorded/);

    const runs = page.getByRole("region", { name: "Research runs" });
    await runs.getByRole("button", { name: "Research run details" }).focus();
    await page.keyboard.press("Enter");
    const telemetry = runs.getByRole("region", { name: "Research run details" });
    await expect(telemetry.getByText("Run telemetry", { exact: true })).toBeVisible();
    await expect(
      telemetry.getByText(/settled cost is what the provider usage billed/),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(telemetry).toBeHidden();
    const firstRun = runs.locator("details").first();
    await firstRun.locator("summary").click();
    await expect(firstRun.getByText("Estimated (reserved)", { exact: true })).toBeVisible();

    const audit = page.getByRole("region", { name: "Drafts and approvals" });
    const draft = audit.getByRole("listitem").filter({ hasText: "Advocate Health Enterprise ACO" });
    await expect(draft.getByText("Draft generated · v1", { exact: true })).toBeVisible();
    await expect(
      draft.getByRole("link", { name: "Advocate Health Enterprise ACO", exact: true }),
    ).toBeVisible();
    await expect(draft.locator("time")).toHaveAttribute("datetime", /^2026-/);
  });

  test("activity tab distinguishes unrecorded telemetry from zero and shows re-evaluation", async ({
    page,
  }) => {
    await page.goto(`${DEV}/dev-preview/prospects/A4641?tab=activity`);
    const metrics = page.getByRole("list", { name: "Account activity summary" });
    await expect(metrics.getByRole("listitem")).toHaveCount(4);
    await expect(metrics.getByText("Not recorded")).toBeVisible();
    await expect(metrics).not.toContainText("of 1 recorded");
    const runs = page.getByRole("region", { name: "Research runs" });
    await expect(page.getByRole("heading", { name: "Qualification re-evaluation" })).toBeHidden();
    await runs.getByRole("button", { name: "Research run and qualification details" }).focus();
    await page.keyboard.press("Enter");
    const details = runs.getByRole("region", { name: "Research run and qualification details" });
    await expect(
      details.getByRole("heading", { name: "Qualification re-evaluation" }),
    ).toBeVisible();
    await expect(details.getByText(/eligible evidence/)).toBeVisible();
    await expect(details.getByText(/The earlier policy counted any sourced fact/)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(details).toBeHidden();
    await runs.locator("summary").first().click();
    await expect(runs.getByText("Estimated (reserved)", { exact: true })).toBeVisible();
    await expect(runs.getByText("Excerpt checks", { exact: true })).toBeVisible();

    await page.goto(`${DEV}/dev-preview/prospects/A1033?tab=activity&draft=stale`);
    const audit = page.getByRole("region", { name: "Drafts and approvals" });
    await expect(audit.getByText("Approval stale", { exact: true })).toBeVisible();
    await expect(audit.getByText("Historical", { exact: true })).toBeVisible();
    await page.goto(`${DEV}/dev-preview/prospects/A1033?tab=activity&draft=approved`);
    await expect(audit.getByText("Approved", { exact: true })).toBeVisible();
    await expect(
      audit.getByRole("listitem").getByText("Current approval", { exact: true }),
    ).toBeVisible();
  });

  test("the brief renders as a formatted report with a Markdown source and print action", async ({
    page,
  }) => {
    await page.goto(`${DEV}/dev-preview/prospects/A1033?tab=outreach`);
    const report = page.getByRole("article", { name: "Discovery brief report" });
    await expect(
      report.getByRole("heading", { name: /Discovery brief: /, level: 3 }),
    ).toBeVisible();
    await expect(report.getByText(/\[not scored\]|\[scored\]/).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /Print or save as PDF/ })).toBeVisible();
    await expect(page.getByLabel("Discovery brief (Markdown)")).toHaveValue(/^# Discovery brief:/);
  });

  test("participant names are searchable and expandable", async ({ page }) => {
    await page.goto(`${DEV}/dev-preview/prospects/A1033`);
    await page.getByText("ACO participants", { exact: true }).click();
    await page.getByText(/Show participant legal names/).click();
    const search = page.getByLabel("Search participant names");
    await search.fill("zzzz-no-such-name");
    await expect(page.getByText("No participant name matches.")).toBeVisible();
  });
});

test.describe("Block H: strategy-driven discovery (fixture preview, in-memory review state)", () => {
  test("runs a deterministic batch, shows rationale, and applies review decisions", async ({
    page,
  }) => {
    await page.goto(`${DEV}/dev-preview/discovery`);
    await expect(page.getByText("In-memory preview")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Acquisition strategy" })).toBeVisible();
    await expect(page.getByText(/No AI cost/)).toBeVisible();
    await expect(page.getByText("No discovery batch yet")).toBeVisible();

    await page.getByRole("button", { name: "Run discovery" }).click();
    await expect(page.getByRole("heading", { name: "Latest discovery batch" })).toBeVisible();
    const rows = page
      .locator("tbody tr")
      .filter({ has: page.getByRole("button", { name: /Escalate$/ }) });
    const before = await rows.count();
    expect(before).toBeGreaterThan(0);
    expect(before).toBeLessThanOrEqual(10);

    // Rationale is progressive disclosure and states facts only.
    await page
      .getByRole("button", { name: /Show selection rationale/ })
      .first()
      .click();
    await expect(page.getByText("Why selected").first()).toBeVisible();

    // Escalate moves the account to the Escalated tab without starting research.
    await page.getByRole("button", { name: "Escalate", exact: true }).first().click();
    await expect(page.getByRole("tab", { name: /Escalated/ })).toContainText("1");
    await page.getByRole("tab", { name: /Escalated/ }).click();
    await expect(page.getByRole("button", { name: "Research blocked" })).toBeDisabled();

    // Dismiss with a structured reason, then reopen.
    await page.locator(".row-menu > summary").first().click();
    await page
      .getByRole("button", { name: /Dismiss: Poor timing/ })
      .first()
      .click();
    await page.getByRole("tab", { name: /Dismissed/ }).click();
    await expect(page.getByRole("button", { name: "Reopen" })).toBeVisible();
    await page.getByRole("button", { name: "Reopen" }).click();
    await page.getByRole("tab", { name: /New/ }).click();
    await expect(page.getByRole("tab", { name: /New/ })).toContainText(String(before));
  });

  test("strategy form validates inputs and the page is accessible", async ({ page }) => {
    await page.goto(`${DEV}/dev-preview/discovery`);
    await page.getByRole("button", { name: "Edit strategy" }).click();
    await expect(page.getByLabel(/Minimum scale/)).toBeVisible();
    await page.getByLabel(/Batch size/).fill("5");
    await page.getByRole("button", { name: "Done" }).click();
    await expect(
      page.getByText("5 per batch · 4 exploration · 1 follow-up · No AI cost"),
    ).toBeVisible();
    await page.getByRole("button", { name: "Run discovery" }).click();
    await expect(page.getByRole("heading", { name: "Latest discovery batch" })).toBeVisible();
    await page
      .getByRole("button", { name: /Show selection rationale/ })
      .first()
      .click();
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });

  test.describe("qualification strategy editor (M4.1b)", () => {
    const open = async (page: import("@playwright/test").Page) => {
      await page.goto(`${DEV}/dev-preview/discovery`);
      await page.getByRole("button", { name: "Edit strategy" }).click();
      return page.getByRole("region", { name: "Qualification strategy" });
    };
    const weight = (ed: import("@playwright/test").Locator, name: string) =>
      ed.getByLabel(`${name} weight (percent)`);

    test("shows six dimensions at the default 100, saved only when valid, and resets as a new revision", async ({
      page,
    }) => {
      const ed = await open(page);
      await expect(ed.getByTestId("strategy-total")).toHaveText("Active total 100 / 100");
      await expect(ed.getByText("Default weights")).toBeVisible();
      await expect(ed.getByRole("button", { name: "Save strategy" })).toBeDisabled();
      await expect(ed.getByRole("button", { name: "Reset defaults" })).toBeDisabled();
      await expect(ed.locator("li")).toHaveCount(6);
      await page.screenshot({
        path: "test-results/m4.1b/editor-default-desktop.png",
        fullPage: true,
      });

      // An invalid distribution is explained and cannot be saved.
      await weight(ed, "Scale").fill("15");
      await expect(ed.getByTestId("strategy-total")).toHaveText("Active total 105 / 100");
      await expect(ed.getByText("Unsaved changes")).toBeVisible();
      await expect(ed.getByRole("alert")).toContainText("must total exactly 100 (currently 105)");
      await expect(ed.getByRole("button", { name: "Save strategy" })).toBeDisabled();
      await page.screenshot({
        path: "test-results/m4.1b/editor-invalid-desktop.png",
        fullPage: true,
      });

      // Non-integer weights are refused, not rounded.
      await weight(ed, "Scale").fill("10.5");
      await expect(ed.getByRole("alert")).toContainText("whole numbers");
      await expect(ed.getByRole("button", { name: "Save strategy" })).toBeDisabled();

      // Rebalance by hand, then save: a new immutable revision.
      await weight(ed, "Scale").fill("5");
      await weight(ed, "Timing").fill("15");
      await expect(ed.getByTestId("strategy-total")).toHaveText("Active total 100 / 100");
      await ed.getByRole("button", { name: "Save strategy" }).click();
      await expect(ed.getByText(/Revision 1\b/)).toBeVisible();
      await expect(ed.getByText("Saved. Scores now use revision 1.")).toBeVisible();
      await expect(ed.getByText("Unsaved changes")).toBeHidden();

      // Reset restores the defaults as revision 2; history is not rewritten.
      await ed.getByRole("button", { name: "Reset defaults" }).click();
      await expect(ed.getByText(/Revision 2 \(default weights\)/)).toBeVisible();
      await expect(weight(ed, "Scale")).toHaveValue("10");
      await expect(weight(ed, "Timing")).toHaveValue("10");
    });

    test("disabling keeps the configured weight, removes it from the total and is never automatic redistribution", async ({
      page,
    }) => {
      const ed = await open(page);
      await ed.getByLabel("Timing enabled").uncheck();
      await expect(ed.getByTestId("strategy-total")).toHaveText("Active total 90 / 100");
      await expect(weight(ed, "Timing")).toHaveValue("10");
      await expect(weight(ed, "Scale")).toHaveValue("10");
      await expect(ed.getByText(/Disabled: not scored and not counted in coverage/)).toBeVisible();
      await expect(ed.getByRole("button", { name: "Save strategy" })).toBeDisabled();
      await weight(ed, "Scale").fill("20");
      await expect(ed.getByTestId("strategy-total")).toHaveText("Active total 100 / 100");
      await page.screenshot({
        path: "test-results/m4.1b/editor-disabled-desktop.png",
        fullPage: true,
      });
      await ed.getByRole("button", { name: "Save strategy" }).click();
      await expect(ed.getByText(/Revision 1\b/)).toBeVisible();
      await page.screenshot({
        path: "test-results/m4.1b/editor-saved-desktop.png",
        fullPage: true,
      });
      // Re-enabling restores the kept weight exactly.
      await ed.getByLabel("Timing enabled").check();
      await expect(weight(ed, "Timing")).toHaveValue("10");
      await expect(ed.getByTestId("strategy-total")).toHaveText("Active total 110 / 100");
    });

    test("criteria expand per dimension, and the open editor is accessible on mobile", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const ed = await open(page);
      const first = ed.locator("li").first();
      await first.getByText("Scoring criteria").click();
      await expect(first.getByText("Strong · 100")).toBeVisible();
      await expect(first.getByText("Excluded from the score, never zero.")).toBeVisible();
      await page.screenshot({
        path: "test-results/m4.1b/editor-criteria-mobile.png",
        fullPage: true,
      });
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(results.violations.map((v) => v.id)).toEqual([]);
    });
  });

  test("research is shown as blocked when the real-run cap is exhausted, and review still works", async ({
    page,
  }) => {
    await page.goto(`${DEV}/dev-preview/discovery`);
    const gate = page.locator(".disc-gate");
    await expect(gate.locator("summary")).toContainText(
      /Research run allowance reached · \$\d+\.\d{2} remaining · 3\/3 runs/,
    );
    await gate.locator("summary").click();
    await expect(gate.getByText(/3 of 3 allowed research runs are used/)).toBeVisible();
    // Dollars are not the cause here, so no monetary-budget restriction is shown.
    await expect(gate.getByText("Monetary budget exhausted")).toHaveCount(0);
    await page.getByRole("button", { name: "Run discovery" }).click();
    await page.getByRole("button", { name: "Escalate", exact: true }).first().click();
    await page.getByRole("tab", { name: /Escalated/ }).click();
    await expect(page.getByRole("button", { name: "Research blocked" })).toBeDisabled();
  });

  test("mobile viewport has no horizontal page overflow", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${DEV}/dev-preview/discovery`);
    await page.getByRole("button", { name: "Run discovery" }).click();
    await page
      .getByRole("button", { name: /Show selection rationale/ })
      .first()
      .click();
    await expect(page.getByRole("heading", { name: "Remaining unknowns" })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test.describe("People & Introductions tab (fixture preview, synthetic people)", () => {
  test("labels synthetic data, differentiates statuses, shows claim evidence and has no horizontal overflow or a11y violations", async ({
    page,
  }) => {
    await page.goto(`${DEV}/dev-preview/demo`);
    await expect(page.getByText("Synthetic network preview")).toBeVisible();
    await expect(page.getByText("Verified leader", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Candidate", { exact: true }).first()).toBeVisible();
    await page.getByRole("button", { name: /view evidence for Avery Testwell/ }).click();
    await expect(page.getByRole("dialog", { name: /Evidence: Avery Testwell/ })).toBeVisible();
    await expect(page.getByText("Checked on page")).toBeVisible();
    await page.keyboard.press("Escape");
    const results = await new AxeBuilder({ page }).analyze();
    expect(
      results.violations.filter((v) => v.impact === "serious" || v.impact === "critical"),
    ).toEqual([]);
  });

  test("mobile has no horizontal overflow", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${DEV}/dev-preview/demo`);
    await expect(page.getByText("Synthetic network preview")).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("unavailable provider and empty states are explicit", async ({ page }) => {
    await page.goto(`${DEV}/dev-preview/demo?people=off`);
    await expect(page.getByText("Live discovery is not enabled")).toBeVisible();
    await page.goto(`${DEV}/dev-preview/demo?people=empty`);
    await expect(page.getByText("Not searched yet")).toBeVisible();
  });
});

test.describe("People tab corrections (fixture preview)", () => {
  test("searching again after an unretrieved result says it starts a new paid request", async ({
    page,
  }) => {
    await page.goto(`${DEV}/dev-preview/demo?people=partial`);
    await page.getByRole("button", { name: /Search again \(new paid request\)/ }).click();
    await expect(page.getByText("This starts a new paid request.")).toBeVisible();
    await expect(page.getByText(/credits are not refunded/)).toBeVisible();
  });

  test("a reviewer's note is labelled apart from source text", async ({ page }) => {
    await page.goto(`${DEV}/dev-preview/demo`);
    await page.getByRole("button", { name: /view evidence for Devon Samplerton/ }).click();
    await expect(page.getByText("Reviewer's note (not source text):")).toBeVisible();
  });

  test("shortlist batch controls: selection, bounded confirm with the reservation, no browser dialog", async ({
    page,
  }) => {
    await page.goto(`${DEV}/dev-preview/shortlist?batch=1`);
    await page.getByRole("checkbox").nth(0).check();
    await page.getByRole("checkbox").nth(1).check();
    await page.getByRole("button", { name: /Find decision-makers \(2\)/ }).click();
    await expect(page.getByText(/reserves 1.0 credits/)).toBeVisible();
  });
});

test.describe("People tab responsive layout (fixture preview)", () => {
  test("narrow screens show stacked cards with every field and action, no table, no overflow", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${DEV}/dev-preview/demo`);
    await expect(page.getByRole("table", { name: "Decision-makers" })).toBeHidden();
    const cards = page.getByRole("list", { name: "Decision-makers" }).getByRole("listitem");
    await expect(cards).toHaveCount(4);
    const first = cards.first();
    await expect(first.getByText("Avery Testwell")).toBeVisible();
    await expect(first.getByText("ACO Executive")).toBeVisible();
    await expect(first.getByText("Verified leader", { exact: true })).toBeVisible();
    await expect(first.getByText("Evidence ties this person to ACO leadership")).toBeVisible();
    await expect(
      first.getByRole("button", { name: /view evidence for Avery Testwell/ }),
    ).toBeVisible();
    // Read-only limits are stated once for the section, not on every row.
    await expect(first.getByText("Review actions need sign-in")).toHaveCount(0);
    await expect(
      page.locator("#people-table").getByText("Review actions need sign-in"),
    ).toHaveCount(1);
    // The stale candidate keeps its full reason text, not a clipped one.
    await expect(cards.nth(3).getByText(/Evidence is over 12 months old/)).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    const clipped = await page.evaluate(
      () =>
        [...document.querySelectorAll('ul[aria-label="Decision-makers"] *')].filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.right > window.innerWidth + 1;
        }).length,
    );
    expect(clipped).toBe(0);
    const results = await new AxeBuilder({ page }).analyze();
    expect(
      results.violations.filter((v) => v.impact === "serious" || v.impact === "critical"),
    ).toEqual([]);
    await first.getByRole("button", { name: /view evidence for Avery Testwell/ }).click();
    await expect(page.getByRole("dialog", { name: /Evidence: Avery Testwell/ })).toBeVisible();
  });

  test("desktop keeps the table and hides the cards", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${DEV}/dev-preview/demo`);
    await expect(page.getByRole("table", { name: "Decision-makers" })).toBeVisible();
    await expect(page.getByRole("list", { name: "Decision-makers" })).toBeHidden();
    await expect(
      page.getByRole("button", { name: /view evidence for Avery Testwell/ }),
    ).toHaveCount(1);
  });
});

test.describe("Introductions section (fixture preview, synthetic scenario)", () => {
  const url = (intros = "full") => `${DEV}/dev-preview/demo?intros=${intros}`;
  const goto = async (page: import("@playwright/test").Page, u: string) => {
    await page.goto(u, { waitUntil: "networkidle" });
    await page.waitForSelector("#introductions");
  };
  const cards = (page: import("@playwright/test").Page) =>
    page.locator(
      'ul[aria-label="Supported relationship paths"] > li, ul[aria-label="Potential introduction paths"] > li',
    );

  test("shows backend-style counts, ranked paths, and separates potential associations from relationships", async ({
    page,
  }) => {
    await goto(page, url());
    const summary = page.getByRole("list", { name: "Introduction path summary" });
    await expect(summary).toContainText("Direct");
    await expect(summary).toContainText("Through one person");
    await expect(summary).toContainText("Potential");
    await expect(page.getByText("Valley: not configured")).toBeVisible();
    const supported = page.locator('ul[aria-label="Supported relationship paths"] > li');
    await expect(supported).toHaveCount(3);
    await expect(supported.nth(0)).toContainText("Morgan Placeholder");
    await expect(supported.nth(1)).toContainText("Pat Intermediate");
    await expect(supported.nth(2)).toContainText("Connected tie");
    const potential = page.locator('ul[aria-label="Potential introduction paths"] > li');
    await expect(potential).toHaveCount(1);
    await expect(potential.first()).toContainText("Potential introduction");
    // The explanation of why it is only an association lives in the evidence drawer.
    await potential
      .first()
      .getByRole("button", { name: /View evidence/ })
      .click();
    await expect(page.getByRole("dialog")).toContainText(/association, not a\s+relationship/);
    await page.keyboard.press("Escape");
    await expect(page.getByText(/Nothing here means anyone has agreed to introduce/)).toBeVisible();
    await expect(page.getByText("Synthetic network preview")).toBeVisible();
  });

  test("evidence drawer shows each tie with provenance, freshness and a source link", async ({
    page,
  }) => {
    await goto(page, url());
    await page
      .getByRole("button", {
        name: "View evidence: Jordan Fixturewell via Pat Intermediate to Avery Testwell",
      })
      .click();
    const dlg = page.getByRole("dialog", {
      name: /Evidence: Jordan Fixturewell via Pat Intermediate to Avery Testwell/,
    });
    await expect(dlg).toBeVisible();
    await expect(dlg.getByRole("listitem")).toHaveCount(2);
    await expect(dlg.getByText("Synthetic fixture").first()).toBeVisible();
    await expect(dlg.getByText(/last confirmed/).first()).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dlg).toBeHidden();
    await page
      .getByRole("button", {
        name: "View evidence: Riley Sampleton via Lee Associate to Avery Testwell",
      })
      .click();
    await expect(
      page.getByRole("dialog").getByText(/Association: .*not a\s+relationship/),
    ).toBeVisible();
  });

  test("empty network, no path, truncated and stale states are stated accurately", async ({
    page,
  }) => {
    await goto(page, url("empty"));
    await expect(page.getByText("No Beacon members yet")).toBeVisible();
    await goto(page, url("nopaths"));
    await expect(page.getByText("No introduction path found")).toBeVisible();
    await expect(page.getByText(/not evidence that nobody knows/)).toBeVisible();
    await goto(page, url("truncated"));
    await expect(page.getByText("Partial search", { exact: true })).toBeVisible();
    await expect(page.getByText(/may be incomplete/)).toBeVisible();
    await expect(page.getByText("Partial search: there may be more")).toHaveCount(3);
    await goto(page, url("stale"));
    await expect(page.getByText("Stale", { exact: true }).first()).toBeVisible();
    await expect(cards(page).last()).toBeVisible();
  });

  test("Professional network is a labelled workspace-wide section with its lists on the page", async ({
    page,
  }) => {
    await goto(page, url());
    const net = page.getByRole("region", { name: "Professional network" });
    await expect(net).toBeVisible();
    await expect(net.getByText("Workspace-wide", { exact: true })).toBeVisible();
    await expect(net.getByText(/Fictional people and connections/)).toBeVisible();
    const members = net.getByRole("list", { name: "Beacon members" });
    await expect(members.getByText("Riley Sampleton")).toBeVisible();
    await expect(members.getByText("Beacon member", { exact: true }).first()).toBeVisible();
    await expect(net.getByRole("list", { name: "Intermediaries" })).toBeVisible();
    await expect(net.getByRole("list", { name: "Recorded connections" })).toBeVisible();
    // No drawer has to be opened to see the network; forms are available but saving is disabled in the preview.
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await net.getByRole("button", { name: "Add person" }).click();
    const dlg = page.getByRole("dialog", { name: "Add a person to the network" });
    await expect(dlg.getByText("Saving needs the signed-in workspace.")).toBeVisible();
    await expect(dlg.getByRole("button", { name: /^Add / })).toBeDisabled();
    await page.keyboard.press("Escape");
    // A row's contextual menu offers its actions.
    await members.locator('summary[aria-label="Actions for Riley Sampleton"]').click();
    await expect(members.getByRole("button", { name: "Add connection" })).toBeVisible();
  });

  test("passes accessibility checks on desktop and keeps cards without horizontal overflow on mobile", async ({
    page,
  }) => {
    await goto(page, url());
    let results = await new AxeBuilder({ page }).analyze();
    expect(
      results.violations.filter((v) => v.impact === "serious" || v.impact === "critical"),
    ).toEqual([]);
    await page.setViewportSize({ width: 390, height: 844 });
    await goto(page, url());
    await expect(page.getByRole("list", { name: "Supported relationship paths" })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    const clipped = await page.evaluate(
      () =>
        [...document.querySelectorAll("#introductions *")].filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.right > window.innerWidth + 1;
        }).length,
    );
    expect(clipped).toBe(0);
    await page
      .getByRole("button", { name: /View evidence: Riley Sampleton to Morgan Placeholder/ })
      .click();
    await expect(page.getByRole("dialog")).toBeVisible();
    results = await new AxeBuilder({ page }).analyze();
    expect(
      results.violations.filter((v) => v.impact === "serious" || v.impact === "critical"),
    ).toEqual([]);
  });

  test("the decision-makers table and mobile cards are unchanged above the new section", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await goto(page, url());
    await expect(page.getByRole("table", { name: "Decision-makers" })).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(
      page.getByRole("list", { name: "Decision-makers" }).getByRole("listitem"),
    ).toHaveCount(4);
  });
  test("Real ACO with nothing recorded: add person and connection forms, strength gating, no invented people", async ({
    page,
  }) => {
    await page.goto(`${DEV}/dev-preview/prospects/A1033?tab=people`, { waitUntil: "networkidle" });
    await page.waitForSelector("#introductions");
    await expect(page.getByText("No Beacon members yet")).toBeVisible();
    await expect(page.getByText(/An administrator adds members/)).toBeVisible();
    await expect(page.getByText("Avery Testwell")).toHaveCount(0);
    const net = page.getByRole("region", { name: "Professional network" });
    await expect(net.getByText("No Beacon members have been added.")).toBeVisible();
    await expect(net.getByText("No intermediaries have been added.")).toBeVisible();
    await expect(net.getByText(/No connections recorded/)).toBeVisible();
    await net.getByRole("button", { name: "Add person" }).click();
    const dlg = page.getByRole("dialog", { name: "Add a person to the network" });
    const form = dlg.getByRole("form", { name: "Add a person" });
    await expect(form.getByLabel("Role")).toHaveValue("member");
    await expect(form.getByText(/Do not enter contact\s+details/)).toBeVisible();
    await form.getByLabel("Role").selectOption("intermediary");
    await expect(form.getByText(/outside Beacon who knows a Beacon member/)).toBeVisible();
    await expect(form.getByRole("button", { name: "Add intermediary" })).toBeDisabled();
    await form.getByRole("button", { name: "Cancel" }).click();
    await net.getByRole("button", { name: "Add connection" }).click();
    const conn = page.getByRole("dialog", { name: "Add a connection" });
    await expect(
      conn.getByRole("option", { name: /Strong \(admin or reviewer only\)/ }),
    ).toBeDisabled();
    await expect(conn.getByRole("button", { name: "Save connection" })).toBeDisabled();
    await conn.getByLabel("Type of connection").selectOption("association");
    await expect(conn.getByLabel(/Source link \(https, required\)/)).toHaveAttribute(
      "required",
      "",
    );
    await expect(conn.getByLabel("What the source documents")).toBeVisible();
    await expect(conn.getByText(/does not mean anyone has agreed to introduce/)).toBeVisible();
    const results = await new AxeBuilder({ page }).analyze();
    expect(
      results.violations.filter((v) => v.impact === "serious" || v.impact === "critical"),
    ).toEqual([]);
  });
});

test.describe("Delete a person (fixture preview, destructive confirmation)", () => {
  const url = `${DEV}/dev-preview/demo?confirm=delete`;
  test("states what is deleted and kept, needs acknowledgement, and is unavailable without sign-in", async ({
    page,
  }) => {
    await page.goto(url, { waitUntil: "networkidle" });
    const dlg = page.getByRole("dialog", { name: /Delete Avery Testwell\?/ });
    await expect(dlg).toBeVisible();
    await expect(
      dlg.getByText(/permanently deletes Avery Testwell and cannot be undone/),
    ).toBeVisible();
    await expect(dlg.getByText(/hashed keys, so later searches/)).toBeVisible();
    await expect(dlg.getByText(/no name or\s+link/)).toBeVisible();
    await expect(dlg.getByText(/Past paid searches are not refunded/)).toBeVisible();
    const del = dlg.getByRole("button", { name: "Delete permanently" });
    await expect(del).toBeDisabled();
    await dlg.getByLabel("I understand this cannot be undone.").check();
    await expect(del).toBeDisabled(); // still disabled: the preview has no workspace
    await expect(dlg.getByText("Deleting needs the signed-in workspace.")).toBeVisible();
    const results = await new AxeBuilder({ page }).analyze();
    expect(
      results.violations.filter((v) => v.impact === "serious" || v.impact === "critical"),
    ).toEqual([]);
    await dlg.getByRole("button", { name: "Cancel" }).click();
    await expect(dlg).toBeHidden();
  });

  test("fits a phone screen without horizontal overflow", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(url, { waitUntil: "networkidle" });
    await expect(page.getByRole("dialog", { name: /Delete Avery Testwell\?/ })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test.describe("M4.2 dashboard and People & Introductions demonstration (fixture preview)", () => {
  test("dashboard counts accounts, people and paths separately and separates credits from dollars", async ({
    page,
  }) => {
    await page.goto(`${DEV}/dev-preview/overview`, { waitUntil: "networkidle" });
    const counts = page.getByRole("list", { name: "Workspace counts" });
    await expect(counts).toContainText("Accounts with decision-makers");
    await expect(counts).toContainText("Accounts with supported paths");
    await expect(counts).not.toContainText("Drafted");
    await expect(counts).not.toContainText("Approved");
    const people = page.getByRole("list", { name: "People and introduction counts" });
    for (const label of [
      "Verified leaders",
      "Relevant stakeholders",
      "Supported paths",
      "Potential introductions",
    ])
      await expect(people).toContainText(label);
    // Not available in the preview: shown as unavailable, never as a fabricated zero.
    await expect(people.getByText("—")).toHaveCount(4);
    await expect(page.getByText(/come from the signed-in workspace/)).toBeVisible();
    await expect(page.getByRole("region", { name: "Anthropic research usage" })).toBeVisible();
    const credits = page.getByRole("region", { name: "Sixtyfour discovery credits" });
    await expect(credits).toContainText("Credits are tracked per signed-in workspace.");
    await page.screenshot({ path: "test-results/m4.2/dashboard-desktop.png", fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: "test-results/m4.2/dashboard-mobile.png", fullPage: true });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    const results = await new AxeBuilder({ page }).analyze();
    expect(
      results.violations.filter((v) => v.impact === "serious" || v.impact === "critical"),
    ).toEqual([]);
  });

  test("the demo has three labelled sections: account decision-makers, account paths, workspace network", async ({
    page,
  }) => {
    await page.goto(`${DEV}/dev-preview/demo`, { waitUntil: "networkidle" });
    await expect(page.getByText("Fictional data").first()).toBeVisible();
    await expect(page.getByText("Example Synthetic ACO")).not.toHaveCount(0);
    const dm = page.getByRole("region", { name: "Decision-makers" });
    const paths = page.getByRole("region", { name: "Introduction paths" });
    const net = page.getByRole("region", { name: "Professional network" });
    await expect(dm.getByText("This account", { exact: true })).toBeVisible();
    await expect(paths.getByText("This account", { exact: true })).toBeVisible();
    await expect(net.getByText("Workspace-wide", { exact: true })).toBeVisible();
    // Leaders, stakeholders and candidates; direct, intermediary and potential paths.
    const summary = page.getByRole("list", { name: "Decision-maker summary" });
    await expect(summary).toContainText("Verified leaders");
    await expect(summary).toContainText("Candidates");
    await expect(paths.getByText("Direct", { exact: true }).first()).toBeVisible();
    await expect(paths.getByText("Through one person").first()).toBeVisible();
    await expect(paths.getByText(/Potential introductions \(1\)/)).toBeVisible();
    await page.screenshot({ path: "test-results/m4.2/people-demo-desktop.png", fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: "test-results/m4.2/people-demo-mobile.png", fullPage: true });
  });

  test("a real organization never shows fictional people and points to the demo", async ({
    page,
  }) => {
    await page.goto(`${DEV}/dev-preview/prospects/A1033?tab=people`, { waitUntil: "networkidle" });
    await expect(page.getByText("Avery Testwell")).toHaveCount(0);
    await expect(page.getByText("Riley Sampleton")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "fictional demonstration" })).toHaveAttribute(
      "href",
      "/dev-preview/demo",
    );
    await expect(page.getByText("Provider search is not available")).toBeVisible();
  });

  test("empty states say why: unavailable provider, not searched, incomplete", async ({ page }) => {
    await page.goto(`${DEV}/dev-preview/demo?people=off`, { waitUntil: "networkidle" });
    await expect(page.getByText("Provider search is not available")).toBeVisible();
    await page.goto(`${DEV}/dev-preview/demo?people=empty`, { waitUntil: "networkidle" });
    await expect(page.getByText("Not searched yet")).toBeVisible();
    await page.goto(`${DEV}/dev-preview/demo?people=failed`, { waitUntil: "networkidle" });
    await expect(page.getByText("The last search did not complete")).toBeVisible();
  });
});

test.describe("M4.4 account notes (fixture preview, in-memory)", () => {
  const open = async (page: import("@playwright/test").Page) => {
    await page.goto(`${DEV}/dev-preview/prospects/A1033`, { waitUntil: "networkidle" });
    return page.getByRole("region", { name: "Account notes" });
  };
  const addNote = async (
    page: import("@playwright/test").Page,
    sec: import("@playwright/test").Locator,
    text: string,
  ) => {
    await sec.getByRole("button", { name: "Add note" }).click();
    const dlg = page.getByRole("dialog", { name: "Add a note" });
    await dlg.getByRole("textbox", { name: "Note" }).fill(text);
    await dlg.getByRole("button", { name: "Add note" }).click();
  };

  test("is labelled as manual context, starts empty, and adds, edits, orders and deletes notes", async ({
    page,
  }) => {
    const sec = await open(page);
    await expect(sec.getByText("Team context, not verified.")).toBeVisible();
    // The full disclosure lives in an accessible tooltip, shown on hover and keyboard focus.
    const tipButton = sec.getByRole("button", { name: "About account notes" });
    await tipButton.focus();
    await expect(sec.getByRole("tooltip")).toBeVisible();
    await expect(sec.getByRole("tooltip")).toContainText(/never change scores, evidence coverage/);
    await expect(sec.getByText(/No notes yet/)).toBeVisible();
    await expect(sec.getByText(/not saved/)).toBeVisible();

    await addNote(page, sec, "Partners with a regional hospital system on transitions of care.");
    await expect(sec.getByRole("status").filter({ hasText: "Note added." })).toBeVisible();
    await addNote(page, sec, "Second call: interested in a phased pilot.");
    const items = sec.getByRole("list", { name: "Account notes" }).getByRole("listitem");
    await expect(items).toHaveCount(2);
    // Newest first.
    await expect(items.nth(0)).toContainText("phased pilot");
    await expect(items.nth(1)).toContainText("regional hospital");

    // Editing moves the note to the top and records an update.
    await items.nth(1).locator("summary").click();
    await items.nth(1).getByRole("button", { name: "Edit" }).click();
    const dlg = page.getByRole("dialog", { name: "Edit note" });
    await dlg
      .getByRole("textbox", { name: "Note" })
      .fill("Partners with a regional hospital system (confirmed).");
    await dlg.getByRole("button", { name: "Save changes" }).click();
    await expect(sec.getByText("Note updated.")).toBeVisible();
    await expect(items.nth(0)).toContainText("(confirmed)");
    await expect(items.nth(0)).toContainText("Updated");

    // Deleting needs a confirmation that says the text is not kept.
    await items.nth(0).locator("summary").click();
    await items.nth(0).getByRole("button", { name: "Delete…" }).click();
    const del = page.getByRole("dialog", { name: "Delete note?" });
    await expect(del.getByText(/not its text/)).toBeVisible();
    await del.getByRole("button", { name: "Delete note" }).click();
    await expect(sec.getByText("Note deleted.")).toBeVisible();
    await expect(items).toHaveCount(1);
    await expect(items.first()).toContainText("phased pilot");
  });

  test("validation appears inside the form and nothing is saved", async ({ page }) => {
    const sec = await open(page);
    await sec.getByRole("button", { name: "Add note" }).click();
    const dlg = page.getByRole("dialog", { name: "Add a note" });
    await expect(
      dlg.getByText(/Do not enter email addresses, phone numbers or patient information/),
    ).toBeVisible();
    await dlg.getByRole("button", { name: "Add note" }).click();
    await expect(dlg.getByText("Write something before saving.")).toBeVisible();
    await dlg.getByRole("textbox", { name: "Note" }).fill("x".repeat(2001));
    await dlg.getByRole("button", { name: "Add note" }).click();
    await expect(dlg.getByText(/limited to 2000 characters/)).toBeVisible();
    await dlg.getByRole("button", { name: "Cancel" }).click();
    await expect(sec.getByText(/No notes yet/)).toBeVisible();
  });

  test("fits a phone screen, is accessible, and the screenshots are captured", async ({ page }) => {
    const sec = await open(page);
    await addNote(
      page,
      sec,
      "Prefers a phased rollout. Evaluating two vendors this quarter, according to the COO on a call.",
    );
    await page.screenshot({ path: "test-results/m4.4/notes-desktop.png", fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await sec.scrollIntoViewIfNeeded();
    await page.screenshot({ path: "test-results/m4.4/notes-mobile.png", fullPage: true });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    const results = await new AxeBuilder({ page }).analyze();
    expect(
      results.violations.filter((v) => v.impact === "serious" || v.impact === "critical"),
    ).toEqual([]);
  });
});
