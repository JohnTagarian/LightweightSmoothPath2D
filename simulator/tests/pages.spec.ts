import {expect, test} from '@playwright/test'

test('production build runs edited C++ using only project assets', async ({page,baseURL}) => {
  const bad: string[] = []
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('request', req => {
    if (!req.url().startsWith(baseURL!) || req.method() !== 'GET') bad.push(req.url())
  })
  page.on('response', res => { if (res.status() >= 400) bad.push(res.url()) })
  const start = Date.now()
  await page.goto('./')
  const run = page.locator('#run')
  const seek = page.locator('#seek')
  await run.click()
  await expect(seek).toBeEnabled({timeout:60000})
  console.log('Cold navigation to trace (ms)', Date.now()-start)
  await page.locator('.cm-content').focus()
  await page.keyboard.press('Control+a')
  await page.keyboard.insertText(`SmoothPath path(1.0f);
void setup() {
  int n = 0;
  for(int i=1; i<=6; ++i) n += i;
  Serial.printf("calculated=%d\\n", n);
  path.moveTo({float(n)/10, 0});
}`)
  const warm = Date.now()
  await run.click()
  await expect(page.locator('#console')).toContainText('calculated=21',{timeout:30000})
  console.log('Warm edit to trace (ms)',Date.now()-warm)
  expect(bad).toEqual([])
  expect(errors).toEqual([])
})
