import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { type Download, expect, type Page, test } from "@playwright/test";

/**
 * The documented demo, in order, in one empty workspace. Later steps use what earlier ones made,
 * so a failure stops the rest. "Fetch fresh public sources" stays off: no outside service is called.
 */
test.describe.configure({ mode: "serial" });

let page: Page;
let org = "";
let orgUrl = "";
const problems: string[] = [];

const text = async (d: Download) => readFile((await d.path()) as string, "utf8");
const main = () => page.getByRole("main");
const button = (name: string | RegExp) =>
  main().getByRole("button", { name, exact: typeof name === "string" });
const tab = (t: string) => page.goto(`${orgUrl}?tab=${t}`);

test.beforeAll(async ({ browser }) => {
  page = await (await browser.newContext()).newPage();
  page.on("pageerror", (e) => problems.push(`${page.url()}: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(`${page.url()}: ${m.text()}`);
  });
});

test.afterAll(async () => {
  await page.context().close();
});

test("opens from the landing page and says whose it is", async () => {
  await page.goto("/");
  await expect(page.getByText(/not affiliated|independent/i).first()).toBeVisible();
  await page
    .getByRole("link", { name: /open the studio/i })
    .first()
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
});

test("loads the public snapshot", async () => {
  await page.goto("/discovery");
  await button("Load public snapshot").click();
  await expect(button("Discover next batch")).toBeVisible({ timeout: 30_000 });
  await page.goto("/organizations");
  await expect(main().getByText("190 of 190 organizations")).toBeVisible({ timeout: 60_000 });
});

test("searches, filters, pages and exports the directory", async () => {
  await page.goto("/organizations");
  await expect(main().getByRole("table")).toBeVisible();
  await button("Next").click();
  await expect(page).toHaveURL(/page=2/);
  await page.goto("/organizations");
  await main()
    .getByRole("combobox", { name: "Type" })
    .selectOption({ label: "Academic institution" });
  await expect(page).toHaveURL(/type=/);
  const [file] = await Promise.all([page.waitForEvent("download"), button("Export CSV").click()]);
  const rows = (await text(file)).trim().split("\n");
  expect(rows.length).toBe(30);
  await page.goto("/organizations?q=relay");
  await expect(main().getByRole("link", { name: "Relay Therapeutics", exact: true })).toBeVisible();
});

test("adds a strategy, previews it and saves it", async () => {
  await page.goto("/discovery");
  await button("New strategy").click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Emerging biotech/ })
    .click();
  const form = page.getByRole("dialog", { name: "New strategy" });
  await expect(form.getByText(/\d+ of 190 organizations match/)).toBeVisible();
  await form.getByLabel("Name", { exact: true }).fill("End-to-end test strategy");
  await form.getByRole("button", { name: "Save strategy" }).click();
  await expect(main().getByRole("heading", { name: "End-to-end test strategy" })).toBeVisible();
});

test("discovers a batch and shortlists from it", async () => {
  await page.goto("/discovery");
  await button(/^Computational chemistry biotech/).click();
  await button("Discover next batch").click();
  const rows = main().locator(".org-tbl tbody tr");
  await expect(rows).toHaveCount(10, { timeout: 30_000 });
  org = (await rows.first().locator(".org-link").innerText()).trim();
  await button(`Add ${org} to shortlist`).click();
  await expect(button(`Remove ${org} from shortlist`)).toBeVisible();
  await page.goto("/organizations?view=shortlist");
  await expect(main().getByText(org).first()).toBeVisible();
});

test("explains the score and shows its evidence", async () => {
  await page.goto("/organizations?view=shortlist");
  await main().getByRole("link", { name: org, exact: true }).first().click();
  await page.waitForURL(/\/organizations\//);
  orgUrl = page.url().split("?")[0] as string;
  await tab("fit");
  for (const d of ["Scientific alignment", "Workflow compatibility", "Commercial timing"])
    await expect(main().getByText(d).first()).toBeVisible();
  await tab("evidence");
  await expect(
    main()
      .getByRole("link", { name: /Open source/ })
      .first(),
  ).toBeVisible();
  await expect(main().locator("blockquote").first()).toBeVisible();
});

test("refuses an unearned stage and says why", async () => {
  await tab("fit");
  await main()
    .getByRole("combobox", { name: "Stage" })
    .selectOption({ label: "Outreach approved" });
  await button("Save").click();
  await expect(main().getByText(/Approve an outreach draft first/)).toBeVisible();
});

test("runs all seven agents offline and records each one", async () => {
  await page.goto("/research");
  await main()
    .getByRole("combobox", { name: "Organization" })
    .selectOption(orgUrl.split("/").pop() as string);
  await main().getByRole("checkbox", { name: "Fetch fresh public sources" }).uncheck();
  await button("Start research").click();
  const agents = main().locator(".agents > li");
  await expect(agents).toHaveCount(7);
  await expect(main().getByText("7 of 7 agents finished")).toBeVisible({ timeout: 60_000 });
  // The outreach agent only ever drafts; a person decides.
  await expect(agents.last()).toHaveAttribute("data-status", "awaiting_review");
  await agents.first().locator("summary").click();
  await expect(agents.first().getByText("Tool calls")).toBeVisible();
});

test("shows an opportunity with evidence, hypothesis and unknowns, then records a view", async () => {
  await tab("match");
  for (const h of ["Observed in public sources", "Hypothesis", "Not known"])
    await expect(main().getByRole("heading", { name: h }).first()).toBeVisible();
  await button("Worth pursuing").first().click();
  await expect(
    main()
      .getByText(/worth pursuing|accepted/i)
      .first(),
  ).toBeVisible();
});

test("estimates value from example numbers until a person enters real ones", async () => {
  await tab("match");
  const card = main().locator(".opp").first();
  await expect(card.getByText("Example numbers, not evidence")).toBeVisible();
  await card.getByText("Enter this team's numbers").click();
  const fill = (name: string, n: string) => card.getByLabel(name).fill(n);
  await fill("Runs a month", "10");
  await fill("Hands-on hours a run", "5");
  await fill("Time removed, low %", "50");
  await fill("Time removed, high %", "30");
  await expect(card.getByRole("button", { name: "Save numbers" })).toBeDisabled();
  await fill("Time removed, low %", "10");
  await fill("Cost of an hour, $", "80");
  await card.getByRole("button", { name: "Save numbers" }).click();
  await expect(card.getByText("Numbers entered by your team")).toBeVisible();
  await page.reload();
  await expect(card.locator("summary").first()).toContainText("5 to 15 hours a month, estimate");
  await expect(card.getByText("$400 to $1,200 a month").first()).toBeVisible();
});

test("finds warmer leads from labelled sample data without a key", async () => {
  await page.goto("/overview");
  await expect(main().getByText("These signals, scores and contacts are made up")).toBeVisible();
  await button("Find warmer leads").click();
  const leads = main().getByRole("region", { name: "Warm leads" });
  await expect(leads.locator("tbody tr")).toHaveCount(10, { timeout: 30_000 });
  await expect(leads.locator("tbody .warm-score", { hasText: "(sample)" })).toHaveCount(10);
  await tab("outreach");
  await button(/^Check (warmth|again)/).click();
  const why = main().getByRole("region", { name: "Reasons to talk now" });
  await expect(why.locator(".warm-list > li")).toHaveCount(5, { timeout: 30_000 });
  await expect(why.getByText("Sample data")).toBeVisible();
  await expect(why.locator("a[target=_blank]")).toHaveCount(0);
});

test("contacts are sourced or openly absent, never guessed", async () => {
  await tab("outreach");
  await expect(
    main()
      .getByText(/No contacts found|does not find or guess email/)
      .first(),
  ).toBeVisible();
});

test("edits and exports the pilot proposal", async () => {
  await tab("pilot");
  await expect(main().locator(".brief-doc section")).toHaveCount(18);
  await button("Edit Organization overview").click();
  await main().getByRole("textbox", { name: "Organization overview" }).fill("Edited in the test.");
  await button("Save").click();
  await expect(main().getByText(/Version 2, edited/)).toBeVisible();
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    button("Download Markdown").click(),
  ]);
  expect(file.suggestedFilename()).toMatch(/-axon-pilot\.md$/);
  const md = await text(file);
  expect(md).toContain("Edited in the test.");
  expect(md).toMatch(/https:\/\//);
});

test("approval covers exact wording, and an edit reopens review", async () => {
  await tab("outreach");
  const draft = main().locator("article.draft").first();
  await expect(draft).toBeVisible();
  const act = (name: string) => draft.getByRole("button", { name, exact: true });
  await act("Edit").click();
  await draft.getByLabel("Subject").fill("A question about your docking work");
  await act("Save draft").click();
  await act("Submit for review").click();
  await expect(act("Reject")).toBeDisabled();
  await act("Approve").click();
  await expect(act("Copy message")).toBeVisible();
  await act("Edit").click();
  await act("Save draft").click();
  await expect(act("Copy message")).toHaveCount(0);
  await act("Submit for review").click();
  await act("Approve").click();
  const [file] = await Promise.all([page.waitForEvent("download"), act("Download").click()]);
  expect(await text(file)).toContain("Subject: A question about your docking work");
  await expect(draft.getByText("Exported", { exact: true })).toBeVisible();
});

test("tracks owner, next step and stage", async () => {
  await tab("fit");
  await main().getByLabel("Owner", { exact: true }).fill("Test owner");
  await main().getByLabel("Next action").fill("Prepare questions");
  await main().getByRole("combobox", { name: "Stage" }).selectOption({ label: "Qualified" });
  await button("Save").click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.goto("/organizations?view=pipeline");
  await expect(main().getByRole("combobox", { name: `Stage of ${org}` })).toHaveValue("qualified");
  await expect(main().getByText("Test owner").first()).toBeVisible();
});

test("shows cost, accuracy and the audit trail", async () => {
  await page.goto("/settings?tab=budget");
  await expect(main().getByText("$0.00").first()).toBeVisible();
  await button("Accuracy").click();
  await expect(
    main()
      .getByText(/precision/i)
      .first(),
  ).toBeVisible();
  await button("Activity log").click();
  await expect(
    main()
      .getByText(/approved/i)
      .first(),
  ).toBeVisible();
});

test("saves the AI budget", async () => {
  await page.goto("/settings");
  await button("AI budget").click();
  const limit = main().getByRole("spinbutton").first();
  await limit.fill("7");
  await button(/save/i).click();
  await expect(page.getByText(/saved/i).first()).toBeVisible();
  await page.reload();
  await button("AI budget").click();
  await expect(main().getByRole("spinbutton").first()).toHaveValue("7");
});

test("every page passes axe and fits a phone", async () => {
  test.setTimeout(180_000);
  const pages = "overview discovery organizations research outreach settings guide".split(" ");
  const tabs = "fit evidence match pilot outreach history".split(" ");
  const urls = [
    "/",
    ...pages.map((p) => `/${p}`),
    "/organizations?view=shortlist",
    "/organizations?view=pipeline",
    ...["data", "budget", "accuracy", "log", "members"].map((t) => `/settings?tab=${t}`),
    ...tabs.map((t) => `${orgUrl}?tab=${t}`),
  ];
  const failures: string[] = [];
  for (const url of urls) {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(url);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
    // Entrance animations change contrast while they run.
    await page.waitForTimeout(700);
    const { violations } = await new AxeBuilder({ page }).analyze();
    for (const v of violations)
      failures.push(`${url} ${v.id}: ${v.nodes[0]?.target} (${v.nodes.length})`);
    await page.setViewportSize({ width: 390, height: 844 });
    const over = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    if (over > 0) failures.push(`${url} overflows a phone by ${over}px`);
  }
  expect(failures).toEqual([]);
});

test("old links still land on the right page", async () => {
  await page.goto("/shortlist");
  await expect(page).toHaveURL(/\/organizations\?view=shortlist/);
  await tab("proposal");
  await expect(main().locator(".brief-doc")).toBeVisible();
});

test("no page logged an error", () => {
  // Convex also logs the refusal that an earlier test asks for on purpose.
  expect(problems.filter((p) => !p.includes("Approve an outreach draft first"))).toEqual([]);
});
