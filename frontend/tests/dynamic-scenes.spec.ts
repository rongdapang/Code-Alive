import { expect, test, type Page } from '@playwright/test'
import { resolve } from 'node:path'

const program=[
  'allowed = list(map(int, input().split()))',
  'totals = {0: 1}',
  'for rung in range(1, 7):',
  '    totals[rung] = sum(',
  '        totals[rung - step] for step in allowed if step <= rung',
  '    )',
  'print(totals[6])',
].join('\n')
const ring=[
  'from collections import deque',
  'queue = deque(["甲", "乙", "丙", "丁"])',
  'for k in range(3):',
  '    queue.rotate(-1)',
  'print(list(queue))',
].join('\n')

async function paste(page:Page,source:string) {
  const lines=page.locator('.monaco-editor .view-lines')
  await lines.click({position:{x:14,y:10}})
  await page.keyboard.press('Control+a')
  await page.evaluate(content=>{
    const clipboardData=new DataTransfer()
    clipboardData.setData('text/plain',content)
    document.querySelector('.monaco-editor textarea.inputarea')?.dispatchEvent(new ClipboardEvent('paste',{clipboardData,bubbles:true,cancelable:true}))
  },source)
}

test('用户代码通过实际来源生成不同步长，改输入会替换场景事实',async({page})=>{
  await page.goto('/studio?new=1')
  await paste(page,program)
  await page.getByRole('textbox',{name:/这段代码在解决什么问题/}).fill('爬楼梯，步长由输入决定')
  const scene=page.getByRole('region',{name:'台阶与走法'})
  const input=page.getByRole('button',{name:'测试输入',exact:true})
  for(const [steps,total,expected] of [['1 3','6',['4','2','6 种']],['1 2 3','24',['13','7','4','24 种']]] as const){
    await input.click()
    await page.getByRole('textbox',{name:'测试输入内容'}).fill(steps)
    await input.click()
    await page.getByRole('button',{name:'生成演示',exact:true}).click()
    await expect(scene).toBeVisible({timeout:35000})
    const jump=page.getByRole('button',{name:'跳到结果',exact:true})
    if(await jump.isVisible()) await jump.click()
    await expect(scene.getByRole('status')).toContainText(total+' 种走法')
    await expect(scene.getByLabel('这一级的方法数来自哪里').locator('strong')).toHaveText([...expected])
    const paths=scene.locator('path[data-jump]')
    expect(await paths.evaluateAll(arrows=>arrows.map(node=>node.getAttribute('data-jump')))).toEqual(steps.split(' '))
    if (steps==='1 3') {
      await expect(scene.getByText('跨 2 级',{exact:true})).toHaveCount(0)
      await expect(scene.getByText('跨 3 级',{exact:true})).toBeVisible()
    }
  }
  await page.evaluate(()=>{window.scrollTo(0,0);(document.activeElement as HTMLElement|null)?.blur()})
  await page.screenshot({path:resolve('../screenshots/16-输入驱动的三种走法.png'),fullPage:true,animations:'disabled'})
})

test('首页切换实际案例，案例配置与运行不符时重新选场景',async({page})=>{
  await page.goto('/')
  const picker=page.getByRole('combobox',{name:'首页演示案例'})
  await expect(page.locator('.demo [data-item]')).toHaveCount(8,{timeout:35000})
  await picker.selectOption('climbing-stairs')
  await expect(page.getByRole('region',{name:'台阶与走法'})).toBeVisible({timeout:35000})
  await picker.selectOption('maze-bfs')
  await expect(page.getByRole('region',{name:'迷宫搜索地图'})).toBeVisible({timeout:35000})
  await expect(page.getByRole('region',{name:'台阶与走法'})).toHaveCount(0)

  // Change the source response while keeping the original example's scene suggestion.
  await page.route('**/api/algorithms/climbing-stairs',async route=>{
    const response=await route.fetch()
    await route.fulfill({response,json:{...await response.json(),source_code:ring,default_input:''}})
  })
  await page.goto('/explore/climbing-stairs')
  await expect(page.locator('.visual-panel [data-entity-type="ring"]')).toBeVisible({timeout:35000})
  await expect(page.getByText(/已按本次轨迹选择视图/)).toBeVisible()
  await expect(page.getByRole('region',{name:'台阶与走法'})).toHaveCount(0)
})

test('对比页按两份自编程序分别识别场景并切换原始轨迹',async({page})=>{
  await page.goto('/compare')
  const left=page.locator('.pane').first(),right=page.locator('.pane').last()
  await left.getByRole('combobox',{name:'程序 A 算法'}).selectOption('custom')
  await right.getByRole('combobox',{name:'程序 B 算法'}).selectOption('custom')
  await left.getByRole('textbox',{name:'程序 A 代码'}).fill(program)
  await right.getByRole('textbox',{name:'程序 B 代码'}).fill(ring)
  await page.getByRole('textbox',{name:'共享测试输入'}).fill('1 3')
  await page.getByRole('button',{name:'运行两个程序'}).click()
  const recurrence=left.getByRole('region',{name:'递推位置与依赖'})
  await expect(recurrence).toBeVisible({timeout:35000})
  await expect(right.locator('[data-entity-type="ring"]')).toBeVisible()
  await left.getByRole('button',{name:'跳到结果'}).click()
  await expect(recurrence.getByRole('status')).toContainText('实际输出 6')
  const slider=left.getByRole('slider',{name:'执行进度'})
  await left.getByRole('button',{name:'逐行调试'}).click()
  const raw=await slider.inputValue()
  await expect(recurrence).toHaveCount(0)
  await left.getByRole('button',{name:'教学演示'}).click()
  await expect(recurrence.getByRole('status')).toContainText('实际输出 6')
  await left.getByRole('button',{name:'逐行调试'}).click()
  await expect(slider).toHaveValue(raw)
  await expect(right.locator('[data-entity-type="ring"]')).toBeVisible()
})
