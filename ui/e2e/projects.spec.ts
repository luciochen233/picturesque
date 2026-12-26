import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";
import { jpegTaken } from "./fixtures";
import { call, importFiles } from "./helpers";

type Project = {
  id: number;
  name: string | null;
  place: string | null;
  photos: number;
  suggested: boolean;
};

const projects = (request: APIRequestContext) =>
  call<Project[]>(request, "projects", null);

/** Names of the projects a photo is in. */
async function projectsOf(request: APIRequestContext, photoId: number) {
  const found = await call<{ project_id: number }[]>(
    request,
    "photo_projects",
    { photo_ids: [photoId] },
  );
  const all = await projects(request);
  return found
    .map((m) => all.find((p) => p.id === m.project_id)?.name)
    .filter((name) => name != null)
    .sort();
}

/** Imports a photo every three hours of `day`, each on its own, and returns
 * their ids in that order. */
async function importDay(
  request: APIRequestContext,
  day: string,
  seed: number,
  count: number,
): Promise<number[]> {
  await importFiles(
    request,
    Object.fromEntries(
      Array.from({ length: count }, (_, i) => [
        `${day}/${i}.JPG`,
        {
          bytes: jpegTaken(seed + i, {
            at: `${day}T${String(8 + i * 3).padStart(2, "0")}:00:00`,
          }),
        },
      ]),
    ),
  );
  const { photos } = await call<{ photos: { id: number }[] }>(
    request,
    "query_photos",
    { from: day, to: day, sort: "captured_asc" },
  );
  expect(photos).toHaveLength(count);
  return photos.map((p) => p.id);
}

/** Shows only `day`, oldest first. */
async function showDay(page: Page, day: string) {
  await page.goto("/");
  await page.getByTestId("view-photos").click();
  await page.getByTestId("sort").selectOption("captured_asc");
  await page.getByTestId("filter-from").fill(day);
  await page.getByTestId("filter-to").fill(day);
}

const tile = (page: Page, id: number) =>
  page.getByTestId("timeline").locator(`button.tile[data-photo-id="${id}"]`);
const card = (page: Page, name: string) =>
  page.getByTestId("project-card").filter({ hasText: name });

test("adds a selection to a new project, and undoes it", async ({
  page,
  request,
}) => {
  const DAY = "1996-05-05";
  const [a, b, c] = await importDay(request, DAY, 17000, 3);
  await showDay(page, DAY);
  await tile(page, a!).click();
  await tile(page, b!).click({ modifiers: ["Shift"] });
  await expect(page.getByTestId("selection-count")).toHaveText("2 selected");

  await page.getByTestId("add-to-project-open").click();
  const dialog = page.getByTestId("add-to-project");
  await expect(dialog).toContainText("2 photos chosen");
  await page.getByTestId("add-to-project-name").fill("Spring walk");
  await page.getByTestId("add-to-project-create").click();
  await expect(
    dialog.getByRole("checkbox", { name: /Spring walk/ }),
  ).toBeChecked();
  await page.screenshot({ path: test.info().outputPath("add-to-project.png") });
  await page.getByTestId("add-to-project-done").click();
  await expect(dialog).toHaveCount(0);

  await page.getByTestId("view-projects").click();
  await expect(card(page, "Spring walk")).toContainText("2 photos");
  await page.screenshot({ path: test.info().outputPath("projects.png") });
  await card(page, "Spring walk").getByTestId("project-open").click();
  await expect(page.getByTestId("project-title")).toHaveText("Spring walk");
  await expect(tile(page, a!)).toBeVisible();
  await expect(tile(page, b!)).toBeVisible();
  await expect(tile(page, c!)).toHaveCount(0);

  // One photo out of it, and back.
  await tile(page, a!).click();
  await page.getByTestId("project-take-out").click();
  await expect(tile(page, a!)).toHaveCount(0);
  await expect(page.getByTestId("project-counts")).toContainText("1 photo");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(tile(page, a!)).toBeVisible();

  // Then making it is undone too.
  await page.getByTestId("project-back").click();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(card(page, "Spring walk")).toHaveCount(0);
  expect(await projectsOf(request, a!)).toEqual([]);
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(card(page, "Spring walk")).toContainText("2 photos");
});

test("has the same photo in two projects", async ({ page, request }) => {
  const DAY = "1996-06-06";
  const [a, b] = await importDay(request, DAY, 17010, 2);
  for (const name of ["Portraits", "Clients"])
    await call(request, "create_project", {
      name,
      photo_ids: name === "Portraits" ? [a, b] : [b],
    });

  await showDay(page, DAY);
  await tile(page, a!).click();
  await page.getByTestId("add-to-project-open").click();
  const dialog = page.getByTestId("add-to-project");
  const portraits = dialog.getByRole("checkbox", { name: /Portraits/ });
  const clients = dialog.getByRole("checkbox", { name: /Clients/ });
  await expect(portraits).toBeChecked();
  await expect(clients).not.toBeChecked();
  await clients.click();
  await expect(clients).toBeChecked();
  await expect(portraits).toBeChecked();
  expect(await projectsOf(request, a!)).toEqual(["Clients", "Portraits"]);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => projectsOf(request, a!)).toEqual(["Portraits"]);
});

test("renames and deletes a project, and leaves its photos", async ({
  page,
  request,
}) => {
  const DAY = "1996-07-07";
  const ids = await importDay(request, DAY, 17020, 2);
  await call(request, "create_project", { name: "Draft", photo_ids: ids });
  const total = async () =>
    (await call<{ total: number }>(request, "photo_facets", null)).total;
  const before = await total();

  await page.goto("/");
  await page.getByTestId("view-projects").click();
  await card(page, "Draft").getByTestId("project-rename").click();
  await page.getByTestId("project-name").fill("Summer house");
  await page.getByTestId("project-name").press("Enter");
  await expect(card(page, "Summer house")).toBeVisible();

  await card(page, "Summer house").getByTestId("project-open").click();
  await page.getByTestId("project-delete").click();
  await expect(page.getByTestId("project-bar")).toHaveCount(0);
  await expect(page.getByTestId("project-notice")).toContainText(
    "Its photos are still in your library",
  );
  await expect(card(page, "Summer house")).toHaveCount(0);
  expect(await total()).toBe(before);
  for (const id of ids) expect(await projectsOf(request, id)).toEqual([]);

  await page.getByTestId("project-undo").click();
  await expect(card(page, "Summer house")).toContainText("2 photos");
});

test("suggests a project from time and place, to keep", async ({
  page,
  request,
}) => {
  // An afternoon in Lisbon, years away from any other photo.
  const at = (i: number) =>
    `1997-08-09T${String(13 + Math.floor(i / 10)).padStart(2, "0")}:${String((i % 10) * 6).padStart(2, "0")}:00`;
  await importFiles(
    request,
    Object.fromEntries(
      Array.from({ length: 30 }, (_, i) => [
        `lisbon/${i}.JPG`,
        {
          bytes: jpegTaken(17100 + i, {
            at: at(i),
            offset: "+01:00",
            gps: [38.7223 + i * 0.0001, -9.1393],
          }),
        },
      ]),
    ),
  );
  const suggestion = async () =>
    (await projects(request)).find((p) => p.suggested && p.place === "Lisbon");
  await expect
    .poll(async () => (await suggestion())?.photos, { timeout: 60_000 })
    .toBe(30);

  await page.goto("/");
  await page.getByTestId("view-projects").click();
  const title = "Lisbon, August 9, 1997";
  const suggested = page.getByTestId("projects-suggested");
  await expect(suggested).toContainText(
    "when and where your photos were taken",
  );
  await suggested.getByRole("button", { name: `Keep ${title}` }).click();
  await expect(
    page.getByTestId("projects-mine").getByRole("button", {
      name: title,
      exact: true,
    }),
  ).toBeVisible();
  expect(await suggestion()).toBeUndefined();
});
