import { expect, test } from '@playwright/test'
import { resolve } from 'node:path'

test('爬楼梯用两条走法解释实际递推并定位源码',async({page})=>{
  await page.goto('/explore/climbing-stairs')
  const scene=page.getByRole('region',{name:'台阶与走法'})
  await expect(scene.getByRole('button',{name:'起点，1 种走法'})).toBeVisible({timeout:35000})
  expect(await scene.locator('[data-step="0"]').evaluate(node=>{
    const count=node.querySelector('.step-count')!
    return count.getBoundingClientRect().bottom<=node.getBoundingClientRect().bottom
  })).toBe(true)
  await expect(scene.getByRole('button',{name:'第 5 级，终点，待计算'})).toBeVisible()
  await page.getByRole('button',{name:'下一步',exact:true}).click()
  await expect(scene.locator('[data-step="2"]')).toHaveAccessibleName('第 2 级，2 种走法')
  await expect(scene.locator('path[data-jump]')).toHaveCount(2)
  await expect(scene.getByLabel('这一级的方法数来自哪里')).toContainText('从起点跨 2 级')
  await expect(page.locator('.snippet .current-line code')).toContainText('ways[i] = ways[i - 1] + ways[i - 2]')
  await scene.getByRole('button',{name:'重看走法'}).click()
  await expect(scene.locator('.feet .foot')).toHaveCount(2)
  await page.getByRole('button',{name:'上一步',exact:true}).click()
  await expect(scene.locator('[data-step="2"]')).toHaveAccessibleName('第 2 级，待计算')
  await page.getByRole('button',{name:'跳到结果',exact:true}).click()
  const equation=scene.getByLabel('这一级的方法数来自哪里')
  await expect(equation.locator('strong')).toHaveText(['5','3','8 种'])
  await expect(scene.getByRole('status')).toContainText('到达终点共有 8 种走法')
  await expect(page.locator('.snippet .current-line code')).toContainText('print(ways[n])')
  await page.evaluate(()=>{window.scrollTo(0,0);(document.activeElement as HTMLElement|null)?.blur()})
  await page.screenshot({path:resolve('../screenshots/15-爬楼梯两条走法.png'),fullPage:true,animations:'disabled'})
  await page.getByRole('button',{name:'逐行调试',exact:true}).click()
  const slider=page.getByRole('slider',{name:'执行进度'})
  const source=await slider.inputValue()
  await page.getByRole('button',{name:'教学演示',exact:true}).click()
  await expect(scene.getByRole('status')).toContainText('8 种走法')
  await page.getByRole('button',{name:'逐行调试',exact:true}).click()
  await expect(slider).toHaveValue(source)
})

test('爬楼梯按修改的输入重建移动窗口与零级楼梯',async({page})=>{
  await page.setViewportSize({width:390,height:844})
  await page.goto('/studio?example=climbing-stairs')
  const scene=page.getByRole('region',{name:'台阶与走法'})
  for (const [input,result] of [['12','233'],['0','1']]) {
    await page.getByRole('button',{name:'代码',exact:true}).click()
    const button=page.getByRole('button',{name:'测试输入',exact:true})
    if ((await button.getAttribute('aria-expanded'))==='false') await button.click()
    await page.getByRole('textbox',{name:'测试输入内容'}).fill(input)
    await button.click()
    await page.getByRole('button',{name:'生成演示',exact:true}).click()
    await expect(scene).toBeVisible({timeout:35000})
    const jump=page.getByRole('button',{name:'跳到结果',exact:true})
    if (await jump.isVisible()) await jump.click()
    await expect(scene.getByRole('status')).toContainText(result+' 种走法')
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(391)
    if(input==='12') {
      await expect(scene.locator('.tread')).toHaveCount(6)
      await expect(scene.locator('[data-step="12"]')).toHaveAccessibleName('第 12 级，终点，233 种走法')
    } else {
      await expect(scene.locator('.tread')).toHaveCount(1)
      await expect(scene.locator('path[data-jump]')).toHaveCount(0)
    }
  }
})
