import { expect, test } from "@playwright/test";

test("the interface follows the system language and can be set", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Settings" })
    .click();
  // The system of the test browser is English.
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  const language = page.getByTestId("language");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(language.locator("option").first()).toHaveText(
    "Same as the system (English)",
  );

  // A chosen language is kept on this computer, without saving settings.
  await language.selectOption("en");
  await page.reload();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Settings" })
    .click();
  await expect(page.getByTestId("language")).toHaveValue("en");
  await page.getByTestId("language").selectOption("");
  expect(
    await page.evaluate(() => localStorage.getItem("picturesque.language")),
  ).toBeNull();
});

test("the interface is in Chinese when chosen, or when the system is", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Settings" })
    .click();
  await page.getByTestId("language").selectOption("zh-Hans");
  await expect(page.getByRole("heading", { name: "设置" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-Hans");
  // Texts of the backend too: the folder structures.
  await expect(page.locator("option", { hasText: "按日期和地点" })).toHaveCount(
    1,
  );
  await page.getByTestId("language").selectOption("");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();

  const chinese = await browser.newContext({ locale: "zh-CN" });
  const other = await chinese.newPage();
  await other.goto("/");
  await expect(
    other.getByRole("navigation").getByRole("button", { name: "图库" }),
  ).toBeVisible();
  await chinese.close();
});
