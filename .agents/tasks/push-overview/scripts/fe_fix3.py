import os
import sys
sys.path.insert(0, '../.agents/tasks/push-overview/scripts')
from sub import sub

os.remove('e2e/zz-debug.spec.ts')
sub('e2e/overview.spec.ts', [("""    if (isMobile(testInfo)) {
      // One column, appointments first.""", """    // No horizontal overflow (long names truncate instead of widening the page).
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
    if (isMobile(testInfo)) {
      // One column, appointments first."""),
    ("""  test('privacy mode hides every amount on the overview'""", """  test('360px phone: no horizontal overflow', async ({ page }, testInfo) => {
    test.skip(!isMobile(testInfo), 'narrow phone layout')
    await page.setViewportSize({ width: 360, height: 740 })
    await login(page)
    await expect(page.getByTestId('overview-today')).toBeVisible()
    expect(await page.evaluate(() => window.innerWidth)).toBe(360)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  })

  test('privacy mode hides every amount on the overview'"""),
])
