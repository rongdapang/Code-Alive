import { expect, test, type Page } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'

const screenshots = resolve('../screenshots')
async function capture(page:Page, filename:string) {
  await mkdir(screenshots,{recursive:true})
  await page.evaluate(()=>{ window.scrollTo(0,0); (document.activeElement as HTMLElement | null)?.blur() })
  await page.screenshot({path:resolve(screenshots,filename),fullPage:true,animations:'disabled'})
}

async function code(page:Page, source:string) {
  await expect(page.locator('.monaco-editor')).toBeVisible()
  await page.locator('.monaco-editor .view-lines').click({position:{x:14,y:10}})
  await page.keyboard.press('Control+a')
  await page.evaluate(source=>{
    const clipboardData=new DataTransfer()
    clipboardData.setData('text/plain',source)
    document.querySelector('.monaco-editor textarea.inputarea')?.dispatchEvent(new ClipboardEvent('paste',{clipboardData,bubbles:true,cancelable:true}))
  },source)
}

test('场景目录中各类专用渲染器接收真实执行事件',async({page})=>{
  test.setTimeout(150000)
  const samples=[
    ['quick-sort','排序实体队列'],['merge-sort','排序实体队列'],
    ['binary-search','二分查找区间'],['eight-puzzle','八数码九宫格'],
    ['maze-bfs','迷宫搜索地图'],['maze-dfs','迷宫搜索地图'],['maze-astar','迷宫搜索地图'],
    ['dijkstra','带权节点图'],['linked-list','节点与真实引用'],['binary-tree','节点与真实引用'],
    ['linked-edit','节点与真实引用'],['tree-rotation','节点与真实引用'],
    ['hanoi','汉诺塔三根柱子'],['tsp','城市路线图'],['knapsack','背包与动态规划状态'],
    ['kmp','文本与模式串对齐'],['dfa','状态转换图'],
  ]
  for (const [id,region] of samples) {
    await page.goto('/explore/'+id)
    await expect(page.locator('.scene-stage')).toBeVisible({timeout:35000})
    await expect(page.getByRole('region',{name:region,exact:true})).toBeVisible()
    await expect(page.getByRole('button',{name:'逐行调试',exact:true})).toBeVisible()
    if(id==='binary-search'){
      await page.getByRole('button',{name:'下一步',exact:true}).click()
      await page.getByRole('button',{name:'下一步',exact:true}).click()
      await expect(page.locator('.value-cell.excluded')).not.toHaveCount(0)
      await capture(page,'09-二分查找场景.png')
    }
    if(id==='eight-puzzle'){
      await page.getByRole('button',{name:'回放最终解路径'}).click()
      await expect(page.getByText('正在回放最终解路径')).toBeVisible()
      await expect(page.getByRole('button',{name:'数字 7',exact:true})).toBeVisible()
    }
    if(id==='maze-astar'){
      await page.getByRole('button',{name:'跳到结果',exact:true}).click()
      await expect(page.locator('.maze-path polyline.final')).toBeVisible()
      await expect(page.getByText(/g 4 · h 0 · f 4/)).toBeVisible()
      await capture(page,'10-A星迷宫场景.png')
    }
    if(id==='hanoi'){
      await page.getByRole('button',{name:'跳到结果',exact:true}).click()
      await expect(page.getByRole('button',{name:'圆盘 3 在柱 C'})).toBeVisible()
      await capture(page,'11-汉诺塔场景.png')
    }
    if(id==='knapsack'){
      await page.getByRole('button',{name:'跳到结果',exact:true}).click()
      await expect(page.getByText('已回溯确认',{exact:true})).toHaveCount(2)
    }
    if(id==='dfa'){
      await page.getByRole('button',{name:'跳到结果',exact:true}).click()
      await expect(page.locator('.scene-status')).toHaveText('接受')
    }
  }
})

test('教学时间轴和原始时间轴共享位置，专注时可以隐藏源码',async({page})=>{
  await page.goto('/studio?example=eight-queens')
  await page.getByRole('button',{name:'生成演示',exact:true}).click()
  await expect(page.getByRole('region',{name:'八皇后棋盘演示'})).toBeVisible({timeout:35000})
  await page.getByRole('button',{name:'看第一次回溯'}).click()
  await page.getByRole('button',{name:'逐行调试',exact:true}).click()
  const slider=page.getByRole('slider',{name:'执行进度'})
  const raw=await slider.inputValue()
  await expect(page.getByText('原始代码事件',{exact:true})).toBeVisible()
  await page.getByRole('button',{name:'教学演示',exact:true}).click()
  await expect(page.getByText('算法事件',{exact:true})).toBeVisible()
  expect(await slider.inputValue()).not.toBe(raw)
  await page.getByRole('button',{name:'逐行调试',exact:true}).click()
  await expect(slider).toHaveValue(raw)
  await page.getByRole('button',{name:'教学演示',exact:true}).click()
  await page.getByText(/程序依据 · 第/).click()
  const evidence=page.locator('.raw-steps button').first()
  await expect(evidence).toBeVisible()
  await evidence.click()
  await expect(page.locator('.ca-executing').first()).toBeVisible()
  await page.getByRole('button',{name:'专注模式',exact:true}).click()
  await expect(page.locator('.monaco-editor')).toBeHidden()
  await expect(page.getByRole('region',{name:'八皇后棋盘演示'})).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.monaco-editor')).toBeVisible()
})

test('自写皇后程序通过真实变量映射生成棋盘',async({page})=>{
  await page.goto('/studio?new=1')
  await code(page,[
    'width = 4',
    'positions = [-1] * width',
    'def safe(r, c):',
    '    for p in range(r):',
    '        if positions[p] == c or abs(positions[p]-c) == r-p:',
    '            return False',
    '    return True',
    'def search(r):',
    '    if r == width:',
    '        return True',
    '    for c in range(width):',
    '        if safe(r,c):',
    '            positions[r] = c',
    '            if search(r+1):',
    '                return True',
    '            positions[r] = -1',
    '    return False',
    'search(0)',
    'print(positions)',
  ].join('\n'))
  await page.getByRole('button',{name:'生成演示',exact:true}).click()
  await expect(page.getByText('执行完成',{exact:true})).toBeVisible({timeout:35000})
  await page.getByRole('combobox',{name:'可视化视图'}).selectOption('queens')
  await expect(page.getByText(/当前轨迹缺少这个场景需要的数据/)).toBeVisible()
  await page.getByText('映射到我的变量',{exact:true}).click()
  await page.getByRole('combobox',{name:'棋盘大小变量'}).selectOption('width')
  await page.getByRole('combobox',{name:'当前搜索行'}).selectOption('r')
  await page.getByRole('combobox',{name:'当前候选列'}).selectOption('c')
  await page.getByRole('combobox',{name:'安全检测函数'}).selectOption('safe')
  await page.getByRole('combobox',{name:'皇后位置数组'}).selectOption('positions')
  await page.getByRole('button',{name:'跳到结果',exact:true}).click()
  const board=page.getByRole('img',{name:/4×4 皇后棋盘/})
  await expect(board.locator('.queen-piece')).toHaveCount(4)
  await expect(page.getByRole('heading',{name:'找到一个解',exact:true})).toBeVisible()
})

test('自动建议需要用户确认，普通程序保留通用视图',async({page})=>{
  await page.goto('/studio?new=1')
  await code(page,[
    'custom = [7,2,3]',
    'for end in range(2,0,-1):',
    '    for j in range(end):',
    '        if custom[j] > custom[j+1]:',
    '            custom[j], custom[j+1] = custom[j+1], custom[j]',
    'print(custom)',
  ].join('\n'))
  await page.getByRole('button',{name:'生成演示',exact:true}).click()
  const confirm=page.getByRole('button',{name:'确认使用排序队列'})
  await expect(confirm).toBeVisible({timeout:35000})
  await expect(page.locator('.scene-stage')).toHaveCount(0)
  await confirm.click()
  await page.getByRole('button',{name:'跳到结尾',exact:true}).click()
  await expect(page.getByRole('region',{name:'排序实体队列'})).toBeVisible()
  await code(page,'ticket = 42\nprint(ticket)')
  await page.getByRole('combobox',{name:'可视化视图'}).selectOption('auto')
  await page.getByRole('button',{name:'生成演示',exact:true}).click()
  await expect(page.getByText('执行完成',{exact:true})).toBeVisible()
  await expect(page.locator('.scene-stage')).toHaveCount(0)
})
