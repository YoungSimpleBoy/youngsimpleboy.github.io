const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const assert = require("node:assert/strict"),
  path = require("node:path"),
  { pathToFileURL } = require("node:url");
let browser;
(async () => {
  browser = await chromium.launch({
    headless: true,
    ...(process.env.BROWSER_EXECUTABLE
      ? { executablePath: process.env.BROWSER_EXECUTABLE }
      : {}),
  });
  const page = await browser.newPage({
      viewport: { width: 1512, height: 1150 },
    }),
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(
    pathToFileURL(path.resolve(__dirname, "../index.html")).href +
      "#stage=reciprocal&hall=81",
  );
  const state = () => page.evaluate(() => ReciprocalLab.getState());
  assert.equal(await page.locator("#reciprocal-details").evaluate(el => el.open), false);
  await page.locator("#reciprocal-details > summary").click();
  await page.locator("#workbench-toggle").click();
  const view = async (v) => {
    await page.locator(`[data-reciprocal-view="${v}"]`).click();
    assert.equal((await state()).view, v);
    assert(
      !/NaN|undefined|Infinity/.test(
        await page.locator("#reciprocal-plot").innerHTML(),
      ),
    );
  };
  await page.locator('[data-reciprocal-preset="4"]').click();
  assert.equal((await state()).reflection.absent, true);
  assert((await state()).reflection.factor.normalizedIntensity < 1e-12);
  await page.screenshot({ path: "/tmp/reciprocal-dual.png", fullPage: true });
  await view("phase");
  await page
    .locator("#reciprocal-panel")
    .screenshot({ path: "/tmp/reciprocal-phase.png" });
  await page.locator("[data-toggle-gen]").first().uncheck();
  assert.equal((await state()).reflection.absent, false);
  assert.equal((await state()).reflection.factor.normalizedIntensity, 1);
  await page.locator('[data-stage="atlas"]').click();
  await page.locator('[data-stage="reciprocal"]').click();
  assert.equal((await state()).reflection.absent, false);
  assert.equal(
    await page.evaluate(() => SymmetryAtelier.getState().operations.length),
    1,
  );
  await page.locator('[data-reciprocal-preset="76"]').click();
  assert.equal((await state()).reflection.absent, true);
  await page.evaluate(() => ReciprocalLab.setHKL([0, 0, 4]));
  assert.equal((await state()).reflection.absent, false);
  await view("ewald");
  await page.locator("#reciprocal-bragg").click();
  assert.match(await page.locator("#reciprocal-status").textContent(), /无法/);
  await page.locator("#reciprocal-wavelength").evaluate((el) => {
    el.value = ".2";
    el.dispatchEvent(new Event("input"));
  });
  await page.locator("#reciprocal-bragg").click();
  assert(
    await page.evaluate(() => {
      const s = ReciprocalLab.getState(),
        a = SymmetryAtelier.getState();
      return (
        Math.abs(
          CrystalReciprocal.ewald(s.hkl, a.basis, s.wavelength, s.beam).error,
        ) < 1e-8
      );
    }),
  );
  await page
    .locator("#reciprocal-panel")
    .screenshot({ path: "/tmp/reciprocal-ewald.png" });
  await page.locator('[data-reciprocal-preset="229"]').click();
  assert.equal((await state()).reflection.absenceType, "lattice");
  await page.locator("#reciprocal-bragg").click();
  assert.equal(await page.locator('[data-diffracted-ray="true"]').count(), 0);
  assert.equal(
    await page.locator('#reciprocal-plot [data-hkl="1,0,0"]').count(),
    1,
  );
  await page.locator('[data-reciprocal-preset="225"]').click();
  assert.equal((await state()).reflection.latticeAllowed, false);
  await page.evaluate(() => ReciprocalLab.setHKL([1, 1, 1]));
  assert.equal((await state()).reflection.latticeAllowed, true);
  await view("slice");
  assert((await page.locator("#reciprocal-plot [data-hkl]").count()) > 0);
  await page.locator('#reciprocal-plot [data-hkl="0,0,0"]').click();
  assert.deepEqual((await state()).hkl, [0, 0, 0]);
  await page.locator('[data-reciprocal-preset="227"]').click();
  assert.equal((await state()).reflection.absent, true);
  await page
    .locator("#reciprocal-panel")
    .screenshot({ path: "/tmp/reciprocal-slice.png" });
  const download = page.waitForEvent("download");
  await page.locator("#reciprocal-export").click();
  assert.match((await download).suggestedFilename(), /^reciprocal-slice-hall-/);
  for (const v of ["dual", "slice", "phase", "ewald"]) {
    await view(v);
    await page.evaluate(() => ReciprocalLab.setHKL([0, 0, 0]));
    assert(
      !/NaN|undefined|Infinity/.test(
        await page.locator("#reciprocal-plot").innerHTML(),
      ),
    );
  }
  await page.locator('[data-reciprocal-preset="4"]').click();
  await view("dual");
  const narrow = await page.locator("#reciprocal-panel").boundingBox();
  await page.locator("#workbench-toggle").click();
  const expanded = await page.locator("#reciprocal-panel").boundingBox();
  assert(expanded.width > narrow.width + 30);
  await page
    .locator("#reciprocal-panel")
    .screenshot({ path: "/tmp/reciprocal-wide.png" });
  await page.locator("#workbench-toggle").click();
  await page.locator('[data-stage="screw"]').click();
  await page.locator("[data-toggle-gen]").first().uncheck();
  const reduced = await page.evaluate(
    () => SymmetryAtelier.getState().operations.length,
  );
  await page.locator('[data-stage="reciprocal"]').click();
  assert.equal(
    await page.evaluate(() => SymmetryAtelier.getState().operations.length),
    reduced,
  );
  await page.locator('[data-reciprocal-preset="4"]').click();
  await page.locator("#workbench-toggle").click();
  await page.locator("#reciprocal-details > summary").click();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
  );
  await page.screenshot({ path: "/tmp/reciprocal-mobile.png", fullPage: true });
  assert(
    await page
      .locator('[data-reciprocal-view="ewald"]')
      .evaluate((el) => el.getBoundingClientRect().right <= innerWidth),
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS: reciprocal generator coupling, preserved assembly, screw/centering/d extinction, phase cancellation, Ewald reachability/alignment, slice picking, 000, SVG export and mobile layout.",
  );
  await browser.close();
})().catch(async (e) => {
  console.error(e);
  process.exitCode = 1;
  await browser?.close();
});
