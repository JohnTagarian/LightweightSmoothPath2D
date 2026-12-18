import {test, expect} from '@playwright/test'

test('run, seek and change the curve', async ({page}) => {
  await page.goto('./')
  await page.locator("#duration").fill("6")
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

test('preview a waypoint edit without overwriting comments or expressions', async ({page}) => {
  await page.goto('./')
  const editor = page.locator('.cm-content')
  const source = 'SmoothPath path(1.0f);\nvoid setup(){ path.follow({{1,/*keep*/1},{2,5}}); }'
  async function edit(code:string) {
    await editor.focus()
    await page.keyboard.press('Control+a')
    await page.keyboard.insertText(code)
  }
  await edit(source)
  const canvas = page.locator('#xy')
  const point = await canvas.evaluate((el:HTMLCanvasElement) => {
    for(let y=8; y<el.clientHeight; y+=12) {
      for(let x=8; x<el.clientWidth; x+=12) {
        const r=el.getBoundingClientRect()
        el.dispatchEvent(new PointerEvent('pointermove',{clientX:x+r.x,clientY:y+r.y}))
        if(el.style.cursor === 'grab') return {x:x+r.x,y:y+r.y}
      }
    }
    throw Error('No editable point')
  })
  await page.mouse.move(point.x,point.y)
  await page.mouse.down()
  await page.mouse.move(point.x+20,point.y+15)
  await page.mouse.up()
  await expect(page.locator('#apply')).toBeVisible()
  await expect(editor).toContainText('{2,5}')
  await page.locator('#apply').click()
  await expect(editor).toContainText('/*keep*/')
  await expect(page.locator('#seek')).toBeEnabled({timeout:30000})
  await page.locator('#undo').click()
  await expect(editor).toContainText('{2,5}')
  await edit(source.replace('{2,5}','{2+1,5}'))
  await page.mouse.move(point.x,point.y)
  await page.mouse.down()
  await page.mouse.move(point.x+20,point.y+15)
  await page.mouse.up()
  await expect(page.locator('#apply')).toBeHidden()
  await expect(editor).toContainText('{2+1,5}')
})

test('compare keeps the longer run on the timeline and handles a compile error', async ({page}) => {
  await page.goto('./')
  const seek = page.locator('#seek')
  await page.locator('#run').click()
  await expect(seek).toBeEnabled({timeout:60000})
  const duration = await seek.getAttribute('max')
  await page.locator('#compare').click()
  await page.locator('#duration').fill('1')
  await page.locator('#run').click()
  await expect(seek).toBeEnabled({timeout:30000})
  await expect(seek).toHaveAttribute('max',duration!)
  await seek.evaluate((el:HTMLInputElement)=>{
    el.value = el.max
    el.dispatchEvent(new Event('input'))
  })
  await expect(page.locator('#done')).toHaveText('false')
  await page.locator('#compare').click()
  await expect(seek).toHaveAttribute('max','1000')
  await page.locator('.cm-content').focus()
  await page.keyboard.press('Control+a')
  await page.keyboard.insertText('SmoothPath path(1);\nvoid setup() { invalid(); }')
  await page.locator('#run').click()
  await expect(page.locator('#console')).toContainText('sketch.ino:2:',{timeout:30000})
  await expect(page.locator('.cm-content')).toContainText('invalid')
})
