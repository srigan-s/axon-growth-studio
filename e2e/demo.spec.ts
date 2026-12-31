import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import {
  type Browser,
  type BrowserContext,
  type Download,
  expect,
  type Page,
  test,
} from "@playwright/test";

/**
 * The documented demo, in order, in one empty workspace. Later steps use what earlier ones made,
 * so a failure stops the rest. "Fetch fresh public sources" stays off: no outside service is called.
 */
test.describe.configure({ mode: "serial" });

let page: Page;
let org = "";
let orgUrl = "";
let pageUrl = "";
let feedbackUrl = "";
const problems: string[] = [];

const text = async (d: Download) => readFile((await d.path()) as string, "utf8");
const main = () => page.getByRole("main");
const button = (name: string | RegExp) =>
  main().getByRole("button", { name, exact: typeof name === "string" });
const tab = (t: string) => page.goto(`${orgUrl}?tab=${t}`);

const watch = (p: Page) => {
  p.on("pageerror", (e) => problems.push(`${p.url()}: ${e.message}`));
  p.on("console", (m) => {
    if (m.type() === "error") problems.push(`${p.url()}: ${m.text()}`);
  });
  return p;
};

/** The demo pictures live on Mirror Physics' site, so a plain green one stands in for them here. */
async function pictures(context: BrowserContext) {
  const green =
    "iVBORw0KGgoAAAANSUhEUgAAAAUAAAAECAIAAADJUWIXAAAAEElEQVR42mNgmBaFgkjkAwBRVhLBnxGeIwAAAABJRU5ErkJggg==";
  await context.route("https://www.mirrorphysics.com/**", (r) =>
    r.fulfill({
      contentType: "image/png",
      headers: { "access-control-allow-origin": "*" },
      body: Buffer.from(green, "base64"),
    }),
  );
  return context;
}

/** Opens a customer's page on a phone, over the Wi-Fi when this computer has one. */
async function onPhone(browser: Browser, path: string) {
  const { url } = await (await page.request.get("/api/phone")).json();
  const phone = { viewport: { width: 390, height: 844 }, reducedMotion: "reduce" } as const;
  const theirs = watch(await (await pictures(await browser.newContext(phone))).newPage());
  await theirs.goto(new URL(path, url ?? page.url()).href);
  return theirs;
}

test.beforeAll(async ({ browser }) => {
  page = watch(await (await pictures(await browser.newContext())).newPage());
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
  // Both words also describe other companies' research, and those rank higher.
  await page.goto("/organizations?q=structure+therapeutics");
  await expect(main().locator(".org-tbl .org-link").first()).toHaveText("Structure Therapeutics");
});

test("shows hiring as unknown until the job boards are read", async () => {
  await page.goto("/organizations?view=hiring");
  await expect(button("Check job boards")).toBeVisible();
  await page.goto("/organizations?hiring=unknown");
  await expect(main().getByText("190 of 190 organizations")).toBeVisible();
  await page.goto("/organizations?hiring=none");
  await expect(main().getByText("0 of 190 organizations")).toBeVisible();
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

test("shows the public Axon demo that fits their papers and links to it in the message", async () => {
  const session = /^https:\/\/axon\.mirrorphysics\.com\/share\/\w+$/;
  await tab("match");
  const demo = main().locator("#demo");
  await expect(demo.getByRole("link", { name: /^Open the demo/ })).toHaveAttribute("href", session);
  await expect(demo.getByText(/^Why this one:.* of their .* mentions? /)).toBeVisible();
  await expect(demo.locator("mark").first()).toBeVisible();
  // Not pressed: it would read real papers.
  await expect(demo.getByRole("button", { name: "Check their papers" })).toBeEnabled();
  const tool = main().locator(".opp").first();
  await expect(tool.getByRole("link", { name: /^See Axon do this/ })).toHaveAttribute(
    "href",
    session,
  );
  await tab("outreach");
  await expect(main().locator("article.draft").first()).toContainText(
    /public example of Axon .*: https:\/\/axon\.mirrorphysics\.com\/share\/\w+/,
  );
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

test("plays the video with their demo and this team's numbers, and starts a download", async () => {
  await tab("outreach");
  const film = main().locator("#film");
  await film.getByRole("button", { name: "Play", exact: true }).click();
  await expect(film.getByRole("button", { name: "Pause" })).toBeVisible();
  const demo = film.getByRole("button", { name: /^A real Axon demo/ });
  await demo.click();
  await expect(demo).toHaveAttribute("aria-current", "true");
  const inPicture = () =>
    film
      .locator("canvas")
      .evaluate((c: HTMLCanvasElement) =>
        c.getContext("2d")?.getImageData(400, 520, 1, 1).data.slice(0, 3).join(),
      );
  await expect.poll(inPicture).toBe("0,150,90");
  await film.getByRole("button", { name: /^Money/ }).click();
  await expect(film.getByRole("slider")).toHaveAttribute("aria-valuetext", /^1:\d\d of 2:00$/);
  await film.getByRole("button", { name: "Pause" }).click();
  await expect(film.getByText("numbers entered for this team")).toBeVisible();
  await film.getByText("Words and sources").click();
  await expect(film.getByText("These are your team's own numbers.")).toBeVisible();
  await expect(
    film.getByText(/Your public work mentions .* a real Axon demo on them/),
  ).toBeVisible();
  const link = await film.locator('a[href*="axon.mirrorphysics.com/share/"]').getAttribute("href");
  await expect(main().locator("article.draft").first()).toContainText(link ?? "no demo");
  // Making the whole file takes longer than this test should, so it stops once it has started.
  await film.getByRole("button", { name: "Download video" }).click();
  await expect(film.getByRole("progressbar", { name: "Making the video" })).toBeVisible();
  await film.getByRole("button", { name: "Cancel" }).click();
  await expect(film.getByRole("button", { name: "Download video" })).toBeVisible();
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

test("gives them a page on their phone, where they ask questions and say yes", async ({
  browser,
}) => {
  const step = (name: string) => main().getByRole("link", { name });
  await tab("pilot");
  await expect(main().getByText("The pilot starts when they say yes")).toBeVisible();
  await expect(main().locator("#ready")).toHaveCount(0);
  await expect(step("Send the video (now)")).toBeVisible();
  await expect(button("I sent it")).toBeVisible();
  await main().getByRole("link", { name: "Make their page" }).click();
  const ours = main().locator("#page");
  await ours.getByRole("button", { name: "Make their page" }).click();
  await expect(ours.getByText(/This link works/)).toBeVisible();
  await expect(ours.getByText("Not opened yet")).toBeVisible();
  pageUrl = (await ours.getByRole("link", { name: "See it first" }).getAttribute("href")) ?? "";

  const customer = await onPhone(browser, pageUrl.replace("?preview", ""));
  const press = (name: string) => customer.getByRole("button", { name, exact: true }).click();
  const ask = async (question: string) => {
    await customer.getByRole("textbox", { name: "Your question" }).fill(question);
    await press("Send");
  };
  await expect(customer.getByRole("heading", { level: 1 })).toHaveText(`Axon for ${org}`);
  await expect(customer.getByRole("link", { name: /^Open the demo/ })).toHaveAttribute(
    "href",
    /^https:\/\/axon\.mirrorphysics\.com\/share\//,
  );
  // Our side follows without a reload.
  await expect(step("They say yes (now)")).toBeVisible();

  await ask("Is it free to try?");
  await expect(
    customer.getByText("The first one to two weeks are free.", { exact: false }),
  ).toBeVisible();
  await ask("Will you come to our office in March?");
  await expect(customer.getByText("Waiting for a person")).toBeVisible();
  await ours.getByLabel("Your answer").fill("Example: yes, in the second week.");
  await ours.getByRole("button", { name: "Answer on their page" }).click();
  await expect(customer.getByText("Example: yes, in the second week.")).toBeVisible();
  expect((await new AxeBuilder({ page: customer }).analyze()).violations).toEqual([]);

  await press("Yes, let's try it");
  await expect(customer.getByText("Great, let's try it")).toBeVisible();
  await customer.context().close();
  await expect(step("Pilot (now)")).toBeVisible();
  await expect(ours.getByRole("heading", { name: "Yes, let's try it" })).toBeVisible();
  await tab("pilot");
  await expect(main().locator("#ready")).toBeVisible();
});

test("shows the plan they are on, and what they need to move up", async () => {
  await tab("pilot");
  const plan = main().locator("#plan");
  await plan.getByRole("button", { name: "Start Explore" }).click();
  await expect(plan.getByText("They are here, day 1 of 14")).toBeVisible();
  await expect(plan.getByText("0 of 4.", { exact: false })).toBeVisible();
  await plan.getByLabel("Price for Evaluate").fill("Example: agreed by email");
  await plan.getByRole("button", { name: "Save" }).click();
  await expect(plan.getByText("1 of 4.", { exact: false })).toBeVisible();
  await page.goto("/overview");
  const customers = main().locator("#customers");
  await expect(customers.getByRole("link", { name: org })).toBeVisible();
  await expect(customers.getByText("Axon passed their questions")).toBeVisible();
});

test("ticks off what a pilot needs before it starts", async () => {
  await tab("pilot");
  const ready = main().locator("#ready");
  await expect(ready.getByText("0 of 4 ready")).toBeVisible();
  await ready.getByLabel("Which data will they use?").fill("Public data only");
  await ready.getByLabel("Which data will they use?").press("Enter");
  await expect(ready.getByText("1 of 4 ready")).toBeVisible();
  await expect(ready.getByText("Public data only")).toBeVisible();
});

test("runs a pilot, and its misses go back to the engineers", async () => {
  await tab("pilot");
  const pilot = main().locator("#scorecard");
  const press = (name: string | RegExp) =>
    pilot.getByRole("button", { name, exact: typeof name === "string" }).click();
  await expect(pilot.getByRole("button", { name: "Agree and start" })).toBeDisabled();
  for (const n of [1, 2, 3, 4, 5]) {
    await pilot.getByLabel(`Question ${n}`, { exact: true }).fill(`Example question ${n}?`);
    if (n < 5) await pilot.getByLabel(`Question ${n}`, { exact: true }).press("Enter");
  }
  await expect(pilot.getByText("4 of 5", { exact: true })).toBeVisible();
  await expect(pilot.getByText("Still missing: access", { exact: false })).toBeVisible();
  await press("Agree and start");
  for (const n of [1, 2, 3]) {
    await expect(pilot.getByText(`Example question ${n}?`)).toBeVisible();
    await press("Right");
  }
  await expect(pilot.getByText("Example question 4?")).toBeVisible();
  await press("Wrong");
  await press("Missing data");
  await expect(pilot.getByText("Example question 5?")).toBeVisible();
  await press("Wrong");
  await press("See the result");
  await expect(pilot.getByText("3 of 5 right")).toBeVisible();
  await expect(pilot.getByText("1 short of the target.")).toBeVisible();
  await expect(pilot.getByText("What the engineers need to fix")).toBeVisible();
  await press("Ask those 2 again");
  await expect(pilot.getByText("Example question 4?")).toBeVisible();
});

test("takes their marks and their feedback on a page that needs no account", async ({
  browser,
}) => {
  await tab("pilot");
  const said = main().locator("#feedback");
  await said.getByRole("button", { name: "Make their feedback page" }).click();
  await expect(said.getByText(/This link works/)).toBeVisible();
  feedbackUrl = (await said.getByRole("link", { name: "Open it" }).getAttribute("href")) ?? "";

  const customer = await onPhone(browser, feedbackUrl);
  const press = (name: string) => customer.getByRole("button", { name, exact: true }).click();
  await expect(customer.getByRole("heading", { level: 1 })).toHaveText(`Axon pilot at ${org}`);
  await expect(customer.getByText("Example question 4?")).toBeVisible();
  expect((await new AxeBuilder({ page: customer }).analyze()).violations).toEqual([]);
  await press("Right");
  await expect(customer.getByText("Example question 5?")).toBeVisible();
  await press("Right");
  await expect(customer.getByText("5 were right, and the target was 4.")).toBeVisible();
  await expect(customer.getByRole("button", { name: "Send", exact: true })).toBeDisabled();
  await press("Yes");
  await customer.getByLabel("What helped most?").fill("Example: it showed its sources");
  await customer.getByLabel("What is the one thing to change?").fill("Example: dark mode");
  await press("Send");
  await expect(customer.getByText("Thank you")).toBeVisible();
  await customer.context().close();

  await expect(said.getByText("1 of 1 would keep using it")).toBeVisible();
  // Passing and wanting to keep it tick themselves off. Their security team is still to come.
  await expect(main().locator("#plan").getByText("3 of 4.", { exact: false })).toBeVisible();
  await expect(said.getByText("keep the result out of it")).toBeVisible();
  await said.getByRole("button", { name: "Add to field notes" }).click();
  await expect(page.getByText("Added to field notes", { exact: true })).toBeVisible();
  const pilot = main().locator("#scorecard");
  await expect(pilot.getByText("It worked, and they want to keep it")).toBeVisible();
  await expect(pilot.getByRole("img", { name: /5 of 5 right/ })).toBeVisible();
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    pilot.getByRole("button", { name: "Save this page" }).click(),
  ]);
  expect(file.suggestedFilename()).toMatch(/-pilot-result\.png$/);
});

test("moves on to their other teams once they want to keep it", async () => {
  await tab("pilot");
  await expect(main().getByRole("link", { name: "Other teams (now)" })).toBeVisible();
  const teams = main().getByRole("region", { name: "Other teams" });
  await expect(teams.getByText("1 of 1 on the first team would keep using it.")).toBeVisible();
  // Not pressed: it would read real papers.
  await expect(teams.getByRole("button", { name: "Find its teams" })).toBeEnabled();
});

test("flags a request once a second organization makes it", async () => {
  const add = async (ask: string) => {
    await main().getByLabel("What did they ask for on the call?").fill(ask);
    await button("Add request").click();
  };
  await tab("history");
  await add("Example: export to a spreadsheet");
  await expect(button("Remove Example: export to a spreadsheet")).toBeVisible();
  await page.goto("/overview");
  await expect(main().locator("#asks").getByText("1 organization:")).toHaveCount(2);
  await expect(main().getByText("request from more than one organization")).toHaveCount(0);

  await page.goto("/organizations");
  await main().getByRole("table").getByRole("link").nth(1).click();
  await page.waitForURL(/\/organizations\/\w+/);
  await page.goto(`${page.url().split("?")[0]}?tab=history`);
  await button("They asked for this too: Example: export to a spreadsheet").click();
  await expect(main().getByText("Also asked by")).toBeVisible();
  await page.goto("/overview");
  await expect(main().locator("#asks").getByText("Build it once", { exact: true })).toBeVisible();
  await expect(main().getByText("request from more than one organization")).toBeVisible();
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
  const tabs = "fit evidence match outreach pilot history".split(" ");
  const urls = [
    "/",
    ...pages.map((p) => `/${p}`),
    "/organizations?view=shortlist",
    "/organizations?view=pipeline",
    "/organizations?view=hiring",
    ...["data", "budget", "accuracy", "log", "members"].map((t) => `/settings?tab=${t}`),
    ...tabs.map((t) => `${orgUrl}?tab=${t}`),
    pageUrl,
    feedbackUrl,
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
