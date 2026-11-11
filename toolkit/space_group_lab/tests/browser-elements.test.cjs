/* Optional browser regression: set PLAYWRIGHT_MODULE/BROWSER_EXECUTABLE if needed.
 * Opens the local static application; no server or personal browser profile. */
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
let browser;
const openDetails = async (page, id) => {
  if (!await page.locator(id).evaluate(el => el.open))
    await page.locator(id + " > summary").click();
};
const openTools = page => openDetails(page, "#display-tools");
// Inspect rendered screen-space ink, not the layout planner's predicted boxes.
// Each SVG is checked independently: duplicated small/large diagrams must not
// be compared to each other, and touching within 0.3 CSS px is tolerated.
async function assertHeightClearance(page, context) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
  });
  const results = await page.evaluate(() => {
    const tolerance = 0.3,
      rect = (el) => {
        const b = el.getBoundingClientRect();
        return { x: b.x, y: b.y, width: b.width, height: b.height };
      };
    const overlaps = (a, b) =>
      Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > tolerance &&
      Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > tolerance;
    return ["manual-plot", "element-plot"].map((id) => {
      const svg = document.getElementById(id);
      const labels = [...svg.querySelectorAll(".height-label")]
        .map((el, index) => ({
          index,
          text: el.getAttribute("aria-label") || el.textContent,
          box: rect(el),
        }))
        .filter((x) => x.box.width > 0 && x.box.height > 0);
      const marks = [
        ...svg.querySelectorAll("[data-symbol-mark], .local-inset"),
      ]
        .map((el, index) => ({
          index,
          kind: el.getAttribute("data-symbol-mark") || "local-inset",
          box: rect(el),
        }))
        .filter((x) => x.box.width > 0 && x.box.height > 0);
      const collisions = [];
      for (let i = 0; i < labels.length; i++) {
        for (let j = i + 1; j < labels.length; j++)
          if (overlaps(labels[i].box, labels[j].box))
            collisions.push({
              type: "height/height",
              a: labels[i],
              b: labels[j],
            });
        for (const mark of marks)
          if (overlaps(labels[i].box, mark.box))
            collisions.push({ type: "height/symbol", a: labels[i], b: mark });
      }
      return {
        id,
        labelCount: labels.length,
        markCount: marks.length,
        collisions,
      };
    });
  });
  for (const result of results) {
    assert(
      result.labelCount > 0,
      `${context} ${result.id}: no visible heights (vacuous collision check)`,
    );
    assert(
      result.markCount > 0,
      `${context} ${result.id}: no symbol footprints`,
    );
    assert.equal(
      result.collisions.length,
      0,
      `${context} ${result.id}: actual rendered height collision(s) ${JSON.stringify(result.collisions.slice(0, 8))}`,
    );
  }
}

async function assertParallelDiamondGroups(page, number) {
  await page.evaluate(
    (n) => SymmetryAtelier.selectGroup(SpaceGroupAtlas.defaultHall[n]),
    number,
  );
  await page.locator('[data-manual-axis="2"]').click();
  const plots = await page.evaluate(() =>
    ["manual-plot", "element-plot"].map((id) => {
      const svg = document.getElementById(id);
      const rows = [...svg.querySelectorAll(".symmetry-element")]
        .filter((el) =>
          el.querySelector(
            '[data-crystal-symbol="d"] [data-symbol-mark="plane-corner"]',
          ),
        )
        .map((el) => {
          // The wrapper tooltip records the actual heights combined by the app. The
          // arrow direction is measured from its drawn triangle after all transforms.
          const label = el.getAttribute("aria-label") || "",
            heights = label.split("高度 ")[1]?.replace(/\s+/g, "") || "";
          const directions = [
            ...el.querySelectorAll(
              '[data-symbol-mark="plane-corner"] [data-symbol-mark="arrow"]',
            ),
          ]
            .map((arrow) => {
              const v = (
                  arrow
                    .getAttribute("d")
                    .match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi) || []
                ).map(Number),
                matrix = arrow.getScreenCTM();
              if (v.length !== 6 || !matrix) return null;
              const points = [0, 2, 4].map((i) =>
                new DOMPoint(v[i], v[i + 1]).matrixTransform(matrix),
              );
              let dx = points[0].x - (points[1].x + points[2].x) / 2,
                dy = points[0].y - (points[1].y + points[2].y) / 2;
              const length = Math.hypot(dx, dy);
              if (length < 1e-8) return null;
              dx /= length;
              dy /= length;
              // A glide and its inverse have the same unoriented diagonal.
              if (Math.abs(dx) > 1e-7 ? dx < 0 : dy < 0) {
                dx = -dx;
                dy = -dy;
              }
              return [dx, dy]
                .map((x) => (Math.abs(x) < 1e-6 ? "0" : x.toFixed(4)))
                .join(",");
            })
            .filter(Boolean);
          return {
            elementId: el.getAttribute("data-element-id"),
            heights,
            directions,
          };
        });
      return { id, rows };
    }),
  );
  for (const { id, rows } of plots) {
    assert(
      rows.length >= 2,
      `#${number} along c ${id}: parallel d planes must not collapse into a single corner group; ${JSON.stringify(rows)}`,
    );
    assert(
      rows.every((row) => row.heights),
      `#${number} along c ${id}: d corner groups lack explicit heights`,
    );
    assert(
      new Set(rows.map((row) => row.heights)).size >= 2,
      `#${number} along c ${id}: distinct-height d groups lost; ${JSON.stringify(rows)}`,
    );
    assert(
      new Set(rows.flatMap((row) => row.directions)).size >= 2,
      `#${number} along c ${id}: the drawn d arrows must show two distinct diagonals; ${JSON.stringify(rows)}`,
    );
  }
}

(async () => {
  browser = await chromium.launch({
    headless: true,
    ...(process.env.BROWSER_EXECUTABLE
      ? { executablePath: process.env.BROWSER_EXECUTABLE }
      : {}),
  });
  const page = await browser.newPage({
      viewport: { width: 1512, height: 1100 },
    }),
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(pathToFileURL(path.resolve(__dirname, "../index.html")).href);
  const state = () => page.evaluate(() => SymmetryAtelier.getState());
  assert.equal((await state()).elements.length, 35);
  assert.equal((await state()).view, "projection");
  await page.evaluate(() => SymmetryAtelier.selectGroup(128));
  assert.equal((await state()).elements.length, 15);
  assert.equal(
    await page.locator('#manual-plot [data-crystal-symbol="2_1"]').count(),
    9,
  );
  assert.equal(
    await page.locator('#manual-plot [data-crystal-symbol="m"]').count(),
    3,
  );
  assert.equal(
    await page.locator('#manual-plot [data-crystal-symbol="c"]').count(),
    3,
  );
  await page.locator("#workbench-toggle").click();
  await openDetails(page, "#element-details");
  await openDetails(page, "#operation-details");
  await openTools(page);
  await page.locator('[data-layer="mirror"]').click({ modifiers: ["Shift"] });
  assert.equal(await page.locator(".element-entry").count(), 3);
  await page.locator(".element-entry").filter({ hasText: "x = 1/2" }).click();
  assert.equal((await state()).currentOperation.t[0], 1);
  await page.locator("#isolate-element").click();
  assert.equal((await state()).view, "focus");
  await page.locator('[data-motion="decomposed"]').click();
  await page.locator("#progress").evaluate((el) => {
    el.value = "500";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const phase = await state();
  assert(Math.abs(phase.movingPoint[0] - (1 - phase.seed[0])) < 1e-8);
  assert.equal(phase.movingPoint[1], phase.seed[1]);
  await openTools(page);
  await page.locator('[data-layer="all"]').click();
  await page.locator('#scene-mode [data-view="projection"]').click();
  await page.locator("#manual-plot [data-element-id]").first().click();
  assert((await state()).elementId);
  await openTools(page);
  await page.locator("#symbol-legend").click();
  assert.equal(await page.locator(".symbol-card").count(), 50);
  await page.locator("#legend-dialog .close-dialog").click();
  await page.evaluate(() => SymmetryAtelier.selectGroup(530));
  assert.equal((await state()).elements.length, 326);
  assert.equal(
    Number(
      await page.locator("#manual-plot").getAttribute("data-inset-planes"),
    ),
    20,
  );
  assert.equal(
    await page.locator("#manual-plot").getAttribute("data-has-fallback"),
    "false",
  );
  assert((await page.locator("#manual-plot .local-inset").count()) > 0);
  await openDetails(page, "#projection-comparison");
  for (const axis of [0, 1, 2]) {
    await page.locator(`[data-manual-axis="${axis}"]`).click();
    await assertHeightClearance(page, `#230 along ${"abc"[axis]}`);
  }
  await page.screenshot({
    path: "/tmp/space-elements-final-230.png",
    fullPage: true,
  });
  const countBeforeSizing = await state(),
    plotBeforeWide = await page.locator("#manual-plot").boundingBox();
  await page.locator("#workbench-toggle").click();
  const plotAfterWide = await page.locator("#manual-plot").boundingBox();
  assert(
    plotAfterWide.width > plotBeforeWide.width + 30,
    `Closing the optional workbench should enlarge the main plot: ${plotBeforeWide.width} -> ${plotAfterWide.width}`,
  );
  const setSymbolScale = async (value) => {
    await openTools(page);
    await page.locator("#symbol-scale").evaluate((el, value) => {
      el.value = String(value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }, value);
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
  };
  const screwGlyph = page
    .locator(
      '#manual-plot [data-crystal-symbol="4_1"] [data-symbol-mark="axis"]',
    )
    .first();
  await setSymbolScale(60);
  const smallGlyph = await screwGlyph.boundingBox();
  await setSymbolScale(120);
  const largeGlyph = await screwGlyph.boundingBox();
  assert(
    smallGlyph && largeGlyph,
    "#230 must contain a measurable 41 axis glyph",
  );
  assert(
    largeGlyph.width > smallGlyph.width * 1.8 &&
      largeGlyph.height > smallGlyph.height * 1.8,
    `120% should visibly scale the glyph above 60%: ${JSON.stringify({ smallGlyph, largeGlyph })}`,
  );
  const countAfterSizing = await state();
  assert.equal(
    countAfterSizing.operations.length,
    countBeforeSizing.operations.length,
    "Symbol scale must not change operation count",
  );
  assert.equal(
    countAfterSizing.elements.length,
    countBeforeSizing.elements.length,
    "Symbol scale must not change complete-element count",
  );
  await setSymbolScale(85);
  await page
    .locator(".stage")
    .screenshot({ path: "/tmp/space-elements-wide-230.png" });
  await page.locator("#workbench-toggle").click();
  await openTools(page);
  const downloadPromise = page.waitForEvent("download");
  await page.locator("#export-element-svg").click();
  const download = await downloadPromise;
  assert.match(download.suggestedFilename(), /^elements-hall-530-c\.svg$/);
  await assertParallelDiamondGroups(page, 70);
  await assertParallelDiamondGroups(page, 227);
  await page.evaluate(() => SymmetryAtelier.setStage("point"));
  const point = await state();
  assert.equal(point.pointOnly, true);
  assert.equal(point.elements.length, 1);
  assert(point.orbit.some((p) => p.point.every((v) => v < 0)));
  await page.evaluate(() => SymmetryAtelier.setStage("atlas"));
  const checked = await page.evaluate(() => {
    const groups = [
      1, 2, 4, 14, 26, 75, 76, 88, 146, 152, 166, 186, 194, 221, 225, 227, 230,
    ];
    for (const number of groups) {
      SymmetryAtelier.selectGroup(SpaceGroupAtlas.defaultHall[number]);
      if (
        /NaN|undefined|Infinity/.test(
          document.getElementById("manual-plot").innerHTML,
        )
      )
        throw Error("Bad SVG group " + number);
    }
    return groups.length;
  });
  assert.equal(checked, 17);
  await page.evaluate(() => SymmetryAtelier.selectGroup(128));
  // Return to the uncluttered default before inspecting the small viewport.
  await page.locator("#workbench-toggle").click();
  for (const id of ["#display-tools", "#projection-comparison"])
    if (await page.locator(id).evaluate(el => el.open))
      await page.locator(id + " > summary").click();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
  );
  await page.screenshot({
    path: "/tmp/space-elements-final-mobile.png",
    fullPage: true,
  });
  assert.deepEqual(errors, []);
  console.log(
    "PASS: full-element #26 plate (9 screws,3 mirrors,3 glides), filtering, shifted mirror pick, phase decomposition,50glyphs,#230 local circles cover20inclinedplanes,actual-height collision checks alonga/b/c,optional workbench and60/120percent glyphscale,#70/#227 distinct-height/diagonald-corners,SVGexport,finitepointgroup,17spacegroups andmobile; no runtimeerrors.",
  );
  await browser.close();
})().catch(async (e) => {
  console.error(e);
  process.exitCode = 1;
  await browser?.close();
});
