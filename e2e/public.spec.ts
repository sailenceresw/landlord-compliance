import { expect, test } from "@playwright/test";

test.describe("home page", () => {
  test("pitches the product and links to the pilot form", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("registered before the deadline");
    await page.getByRole("link", { name: "Join the pilot" }).click();
    await expect(page).toHaveURL(/#pilot$/);
    await expect(page.getByRole("heading", { name: "Join the pilot" })).toBeVisible();
  });

  test("shows the regional deadline for an England postcode", async ({ page }) => {
    // The checker calls our API from the browser; answer it here so the test
    // does not depend on postcodes.io being up.
    await page.route("**/api/postcode?q=*", (route) =>
      route.fulfill({
        json: {
          ok: true,
          postcode: "B4 7ET",
          country: "England",
          adminDistrict: "Birmingham",
          region: { id: "west-midlands", name: "West Midlands", opensOn: "2026-12-15", deadline: "2027-03-14" },
          window: { phase: "not_open", daysUntilOpen: 17, daysUntilDeadline: 106 },
        },
      }),
    );
    await page.goto("/");
    await page.getByLabel("Property postcode").fill("B4 7ET");
    await page.getByRole("button", { name: "Check" }).click();
    const result = page.getByText("B4 7ET is in West Midlands.").locator("..");
    await expect(result).toBeVisible();
    await expect(result).toContainText("Deadline 14 Mar 2027");
  });

  test("explains when a postcode is not valid", async ({ page }) => {
    await page.route("**/api/postcode?q=*", (route) =>
      route.fulfill({ status: 400, json: { ok: false, reason: "invalid" } }),
    );
    await page.goto("/");
    await page.getByLabel("Property postcode").fill("NOPE");
    await page.getByRole("button", { name: "Check" }).click();
    await expect(page.getByText("That does not look like a UK postcode.")).toBeVisible();
  });
});

test.describe("waitlist form", () => {
  test("keeps what was typed when the server rejects it", async ({ page }) => {
    await page.goto("/#pilot");
    const form = page.locator("#pilot");
    // Spaces pass the browser's "required" check but not the server's.
    await form.getByLabel("Your name").fill("   ");
    await form.getByLabel("Work email").fill("pat@lettings.example");
    await form.getByLabel("I am a").selectOption("agent");
    await form.getByLabel("Agency or firm (optional)").fill("Pat Lettings");
    await form.getByRole("button", { name: "Join the pilot" }).click();

    await expect(form.getByRole("alert")).toHaveText("Enter your name.");
    // Focus moves to the error so keyboard and screen-reader users stay in the form.
    await expect(form.getByRole("alert")).toBeFocused();
    await expect(form.getByLabel("Work email")).toHaveValue("pat@lettings.example");
    await expect(form.getByLabel("Agency or firm (optional)")).toHaveValue("Pat Lettings");
    await expect(form.getByLabel("I am a")).toHaveValue("agent");
  });

  test("keeps the bot trap off screen and away from screen readers", async ({ page }) => {
    await page.goto("/#pilot");
    const trap = page.locator('input[name="hp_leave_blank"]');
    await expect(trap).not.toBeInViewport();
    await expect(trap).toHaveAttribute("tabindex", "-1");
    await expect(page.locator('[aria-hidden="true"]:has(input[name="hp_leave_blank"])')).toHaveCount(1);
  });
});

test.describe("privacy and sign-in", () => {
  test("the footer links to the privacy notice", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("navigation", { name: "Legal" }).getByRole("link", { name: "Privacy notice" }).click();
    await expect(page).toHaveURL(/\/privacy$/);
    await expect(page.getByRole("heading", { level: 1, name: "Privacy notice" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "Anthropic", exact: true })).toBeVisible();
  });

  test("does not describe Google while Google sign-in is off", async ({ page }) => {
    // Same rule as env.googleAuthEnabled(). It must match the value used for
    // `npm run build`, because /privacy is rendered at build time.
    const googleOn = ["true", "1", "yes"].includes(process.env.GOOGLE_AUTH_ENABLED?.trim().toLowerCase() ?? "");
    test.skip(googleOn, "Google sign-in is switched on");
    await page.goto("/privacy");
    await expect(page.getByRole("cell", { name: "Google", exact: true })).toHaveCount(0);
    await page.goto("/login");
    await expect(page.getByLabel("Email")).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue with Google" })).toHaveCount(0);
  });

  test("loads no monitoring or analytics until their keys are set", async ({ page }) => {
    test.skip(
      Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN || process.env.NEXT_PUBLIC_POSTHOG_KEY),
      "Sentry or PostHog is switched on",
    );
    const thirdParty: string[] = [];
    page.on("request", (req) => {
      if (/sentry|posthog|i\.posthog\.com/i.test(req.url())) thirdParty.push(req.url());
    });
    await page.goto("/");
    await page.goto("/privacy");
    await expect(page.getByRole("cell", { name: "Sentry", exact: true })).toHaveCount(0);
    await expect(page.getByRole("cell", { name: "PostHog", exact: true })).toHaveCount(0);
    expect(thirdParty).toEqual([]);
  });

  for (const path of ["/dashboard", "/properties/new", "/audit"]) {
    test(`sends signed-out visitors from ${path} to sign in`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(`/login?next=${encodeURIComponent(path)}`);
      await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    });
  }
});
