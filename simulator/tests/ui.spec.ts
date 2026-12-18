import {test, expect} from '@playwright/test'

test('run, seek and change the curve', async ({page}) => {
  await page.goto('./')
  await page.locator('.cm-content').focus()
  await page.keyboard.press('Control+Enter')
  const seek = page.locator('#seek')
  await expect(seek).toBeEnabled({timeout:60000})
  const midpoint = async () => {
    await seek.evaluate((el:HTMLInputElement) => {
      el.value = String(Number(el.max)/2)
      el.dispatchEvent(new Event('input',{bubbles:true}))
    })
    return page.locator('#x').innerText()
  }
  const x = await midpoint()
  await page.locator('#step').click()
  expect(await midpoint()).toBe(x)
  await page.locator('.cm-content').focus()
  await page.keyboard.press('Control+a')
  await page.keyboard.insertText('SmoothPath path(1.0f);\nvoid setup(){ path.setCornerRadius(0.1f); path.follow({{1,1},{2,5}}); }')
  await page.locator('#run').click()
  await expect(seek).toBeEnabled({timeout:30000})
  expect(await midpoint()).not.toBe(x)
})
