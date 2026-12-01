import sys
sys.path.insert(0, '../.agents/tasks/push-overview/scripts')
from sub import sub

sub('src/app/sections.ts', [(""" * Below this width the six tabs no longer fit (each needs ≥ 62 px for the "Panoramica" label):
 * the bar keeps the first four and "Altro" takes the rest. 375 px phones keep six tabs.
 */
export const COMPACT_TABS_QUERY = '(max-width: 371.98px)'""", """ * Below this width the six tabs no longer fit: at 375 px the "Panoramica" label (11 px) is cut
 * (measured in e2e), so the threshold is 400 px. Phones of 400 px and more (Pixel, iPhone Plus/Pro
 * Max) keep six tabs; narrower ones get the first four plus "Altro" with the rest.
 */
export const COMPACT_TABS_QUERY = '(max-width: 399.98px)'""")])
sub('src/app/BottomTabBar.tsx', [("On narrow screens (< 372px)", "On narrow screens (< 400px)")])
sub('e2e/shell.spec.ts', [("""  test('375px phone keeps the six tabs, none truncated, each at least 44px wide', async ({
    page,
  }, testInfo) => {
    test.skip(!isMobile(testInfo), 'bottom bar is a mobile layout')
    await page.setViewportSize({ width: 375, height: 667 })
    await login(page)
    await expect(page.getByTestId('bottom-tab-bar').getByRole('link')).toHaveCount(6)
    await expectTabsFit(page)
    await expect(page.getByTestId('more-nav-button')).toBeVisible()
  })""", """  test('375px phone: compact bar, labels not truncated, tabs at least 44px wide', async ({
    page,
  }, testInfo) => {
    test.skip(!isMobile(testInfo), 'bottom bar is a mobile layout')
    // Six tabs truncate "Panoramica" at 375px: the compact threshold is 400px.
    await page.setViewportSize({ width: 375, height: 667 })
    await login(page)
    await expect(page.getByTestId('bottom-tab-bar').getByRole('link')).toHaveCount(5)
    await expectTabsFit(page)
  })

  test('400px phone keeps the six tabs, none truncated, each at least 44px wide', async ({
    page,
  }, testInfo) => {
    test.skip(!isMobile(testInfo), 'bottom bar is a mobile layout')
    await page.setViewportSize({ width: 400, height: 800 })
    await login(page)
    await expect(page.getByTestId('bottom-tab-bar').getByRole('link')).toHaveCount(6)
    await expectTabsFit(page)
    await expect(page.getByTestId('more-nav-button')).toBeVisible()
  })""")])
