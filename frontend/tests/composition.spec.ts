import { expect, test, type Page } from '@playwright/test'
import { mkdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const assets=resolve('../examples/custom-scenes')
function requireText(filename:string) { return readFile(resolve(assets,filename),'utf8') }
const canvas=(page:Page)=>page.locator('.visual-panel [aria-label="组合画布"]')
const part=(page:Page,type:string)=>canvas(page).locator('[data-entity-type="'+type+'"]').first()
const editor=(page:Page)=>page.getByRole('region',{name:'自定义演示编辑器'})

async function code(page:Page,source:string) {
  await expect(page.locator('.monaco-editor')).toBeVisible()
  await page.locator('.monaco-editor .view-lines').click({position:{x:10,y:9}})
  await page.keyboard.press('Control+a')
  await page.evaluate(content=>{
    const clipboardData=new DataTransfer()
    clipboardData.setData('text/plain',content)
    document.querySelector('.monaco-editor textarea.inputarea')?.dispatchEvent(new ClipboardEvent('paste',{clipboardData,bubbles:true,cancelable:true}))
  },source)
}
async function load(page:Page,filename:string,input='',description='',transform=(value:string)=>value) {
  await page.goto('/studio?new=1')
  await code(page,transform(await requireText(filename)))
  if (description) await page.getByRole('textbox',{name:/这段代码在解决什么问题/}).fill(description)
  if (input) {
    await page.getByRole('button',{name:'测试输入',exact:true}).click()
    await page.getByRole('textbox',{name:'测试输入内容'}).fill(input)
    await page.getByRole('button',{name:'测试输入',exact:true}).click()
  }
  await run(page)
}
async function run(page:Page) {
  await page.getByRole('button',{name:'生成演示',exact:true}).click()
  await expect(page.getByText('执行完成',{exact:true})).toBeVisible({timeout:35000})
  const pause=page.getByRole('button',{name:'暂停',exact:true})
  if (await pause.isVisible()) await pause.click()
}
async function go(page:Page,where:'跳到开始'|'跳到结尾') {
  const button=page.getByRole('button',{name:where,exact:true})
  if (await button.isEnabled()) await button.click()
}
async function capture(page:Page,name:string) {
  const shots=resolve('../screenshots')
  await mkdir(shots,{recursive:true})
  await page.evaluate(()=>{window.scrollTo(0,0);(document.activeElement as HTMLElement|null)?.blur()})
  await page.screenshot({path:resolve(shots,name),fullPage:true,animations:'disabled'})
}
async function importConfig(page:Page,filename:string) {
  await editor(page).getByLabel('导入场景 JSON 文件').setInputFiles(resolve(assets,filename))
  await expect(editor(page).getByText('已导入配置，可先预览再应用。')).toBeVisible()
}
const ids=(page:Page,type:string)=>part(page,type).locator('[data-entity-id]').evaluateAll(elements=>elements.map(node=>node.getAttribute('data-entity-id')))

test('陌生的约瑟夫环通过实际取模和删除构建环形，变量改名与改规模后继续可用',async({page})=>{
  await load(page,'josephus.py','7 3','环形队伍中的参与者依次报数',value=>value.replaceAll('circle','seats').replaceAll('cursor','offset'))
  await go(page,'跳到开始')
  await expect(part(page,'ring').locator('[data-entity-id]')).toHaveCount(7)
  await expect(part(page,'ring')).toHaveClass(/skin-person/)
  await page.getByRole('button',{name:'下一步',exact:true}).click()
  await expect(part(page,'ring').locator('[data-entity-id]')).toHaveCount(6)
  await expect(part(page,'ring').getByRole('button',{name:'3',exact:true})).toHaveCount(0)
  await go(page,'跳到结尾')
  await expect(part(page,'ring').getByRole('button',{name:'4',exact:true})).toBeVisible()
  await page.getByRole('button',{name:'测试输入',exact:true}).click()
  await page.getByRole('textbox',{name:'测试输入内容'}).fill('5 2')
  await expect(canvas(page)).toHaveCount(0)
  await page.getByRole('button',{name:'测试输入',exact:true}).click()
  await run(page)
  await go(page,'跳到结尾')
  await expect(part(page,'ring').getByRole('button',{name:'3',exact:true})).toBeVisible()
  await go(page,'跳到开始')
  await expect(part(page,'ring').locator('[data-entity-id]')).toHaveCount(5)
  await capture(page,'12-陌生算法约瑟夫环.png')
})

test('轮转调度的图形编辑器预览、导出、SQLite 保存、重新加载和历史回放',async({page})=>{
  const user='compose'+Date.now()
  const password='Composition-Testing-7!'
  const signed=await page.request.post('/api/auth/register',{headers:{'X-Code-Alive':'1'},data:{username:user,email:user+'@example.com',password,confirm_password:password,accept_terms:true}})
  expect(signed.ok(),await signed.text()).toBeTruthy()
  await load(page,'round_robin.py','2','按时间片轮流服务待运行任务')
  await expect(part(page,'ring')).toBeVisible()
  await go(page,'跳到结尾')
  await page.getByRole('button',{name:'自定义演示',exact:true}).click()
  await expect(editor(page).getByText('实时预览')).toBeVisible()
  await expect(editor(page).getByText('使用推荐',{exact:true})).toBeVisible()
  await importConfig(page,'round-robin.scene.json')
  const times=editor(page).getByRole('region',{name:'已经运行的时间片'})
  await expect(times.locator('.time-line')).toHaveCount(7)
  await expect(times.getByText('11 → 12',{exact:true})).toBeVisible()
  await expect(editor(page).getByRole('region',{name:'等待调度'})).toBeVisible()
  const preview=editor(page).getByRole('slider',{name:'预览位置'})
  await preview.fill(String(Math.floor(Number(await preview.getAttribute('max'))*.57)))
  await expect(editor(page).getByRole('region',{name:'等待调度'}).locator('[data-entity-id]').first()).toBeVisible()
  await expect(times.locator('.time-line').first()).toBeVisible()
  await capture(page,'13-自定义调度场景编辑器.png')
  const exported=page.waitForEvent('download')
  await editor(page).getByRole('button',{name:'导出 JSON',exact:true}).click()
  expect((await exported).suggestedFilename()).toBe('code-alive-scene.json')
  await editor(page).getByRole('textbox',{name:'场景名称',exact:true}).fill('已保存的队列与时间片')
  await editor(page).getByRole('button',{name:'保存场景到项目',exact:true}).click()
  await expect(page).toHaveURL(/\/studio\/\d+$/)
  const projectUrl=page.url()
  await expect(page.getByText('已保存',{exact:true}).first()).toBeVisible()
  await expect(canvas(page).locator('[data-component]')).toHaveCount(2)
  await page.getByRole('button',{name:'保存演示记录',exact:true}).first().click()
  await expect(page.getByRole('button',{name:'记录已保存',exact:true}).first()).toBeVisible()
  const history=await page.request.get('/api/history')
  const record=(await history.json()).items[0].id
  await page.goto('/studio?record='+record)
  await expect(page.getByRole('heading',{name:'已保存的队列与时间片'})).toBeVisible()
  await go(page,'跳到结尾')
  await expect(part(page,'timeline').locator('.time-line')).toHaveCount(7)
  await page.goto(projectUrl)
  await page.getByRole('button',{name:'自定义演示',exact:true}).click()
  await editor(page).getByRole('textbox',{name:'场景名称',exact:true}).fill('临时改名')
  await editor(page).getByRole('button',{name:'重新加载已保存配置'}).click()
  await expect(editor(page).getByRole('textbox',{name:'场景名称',exact:true})).toHaveValue('已保存的队列与时间片')
})

test('资源一增一减来自同一步快照，拖动和切换模式不改变原始位置',async({page})=>{
  await load(page,'resource_allocation.py','5','给两个批次分配有限资源')
  await expect(part(page,'resource')).toBeVisible()
  await go(page,'跳到结尾')
  await expect(part(page,'resource').locator('[data-value="2"]')).toHaveCount(1)
  await expect(part(page,'resource').locator('[data-value="3"]')).toHaveCount(1)
  await page.getByRole('button',{name:/跳转到 资源一增一减/}).last().click()
  await expect(page.getByText(/两个资源值等量一增一减/)).toBeVisible()
  await capture(page,'14-资源分配场景.png')
  const slider=page.getByRole('slider',{name:'执行进度'})
  await slider.fill('1')
  await expect(part(page,'resource').locator('[data-value="2"]')).toHaveCount(1)
  await page.getByRole('button',{name:'逐行调试',exact:true}).click()
  const position=await slider.inputValue()
  await expect(canvas(page)).toHaveCount(0)
  await page.getByRole('button',{name:'教学演示',exact:true}).click()
  await expect(part(page,'resource').locator('[data-value="2"]')).toHaveCount(1)
  await page.getByRole('button',{name:'逐行调试',exact:true}).click()
  await expect(slider).toHaveValue(position)
  await page.getByRole('button',{name:'教学演示',exact:true}).click()
  await page.getByText(/程序依据 · 第/).click()
  await page.locator('.composition-evidence .raw-link').last().click()
  await expect(page.getByText('原始代码事件',{exact:true})).toBeVisible()
  await expect(page.locator('.ca-executing').first()).toBeVisible()
})

test('二维移动组合实际网格和坐标，改输入后按实际尺寸和终点重建',async({page})=>{
  await load(page,'grid_motion.py','4')
  await expect(part(page,'grid')).toBeVisible()
  await expect(part(page,'plane')).toBeVisible()
  await go(page,'跳到结尾')
  await expect(part(page,'grid').getByRole('button',{name:'●',exact:true})).toHaveAttribute('data-x','3')
  await expect(part(page,'plane').locator('[data-entity-id]')).toHaveAttribute('data-y','1')
  await expect(part(page,'grid').locator('[data-entity-id]')).toHaveCount(12)
  await page.getByRole('button',{name:'测试输入',exact:true}).click()
  await page.getByRole('textbox',{name:'测试输入内容'}).fill('2')
  await page.getByRole('button',{name:'测试输入',exact:true}).click()
  await run(page)
  await go(page,'跳到结尾')
  await expect(part(page,'grid').locator('[data-entity-id]')).toHaveCount(6)
  await expect(part(page,'grid').getByRole('button',{name:'●',exact:true})).toHaveAttribute('data-x','1')
})

test('任务依赖和自定义对象用真实关系，支持层级组合与引用断开',async({page})=>{
  await load(page,'dependencies.py','','逐步解决任务依赖')
  await expect(part(page,'graph')).toBeVisible()
  await go(page,'跳到开始')
  await expect(part(page,'graph').locator('[data-edge]')).toHaveCount(4)
  await go(page,'跳到结尾')
  await expect(part(page,'graph').locator('[data-edge]')).toHaveCount(0)
  await page.getByRole('button',{name:'自定义演示',exact:true}).click()
  await importConfig(page,'dependencies.scene.json')
  await editor(page).getByRole('button',{name:'应用到演示',exact:true}).click()
  await expect(part(page,'hierarchy')).toBeVisible()
  await expect(part(page,'sequence').locator('[data-entity-id]')).toHaveCount(4)
  await load(page,'object_relations.py','4','使用对象引用连接不同物品')
  await go(page,'跳到结尾')
  await expect(part(page,'graph').locator('[data-edge]')).toHaveCount(2)
  await expect(part(page,'graph').locator('[data-entity-id]')).toHaveCount(4)
  await expect(part(page,'graph').locator('svg title').first()).toHaveText('toward')
})

test('重复序列值保持不同身份，配置非法时拒绝，缺失数据时降级',async({page})=>{
  await load(page,'josephus.py','5 2','参与者的显示名称可能相同',()=>[
    'from collections import deque','n, k = map(int, input().split())',
    'entries = deque(["甲", "甲", "乙", "丙", "丁"][:n])','for i in range(k):','    entries.popleft()',
    '    entries.append("甲")','print(list(entries))',
  ].join('\n'))
  await go(page,'跳到开始')
  await expect(part(page,'sequence').getByRole('button',{name:/值 甲$/})).toHaveCount(2)
  const start=await ids(page,'sequence')
  expect(new Set(start).size).toBe(5)
  await go(page,'跳到结尾')
  const end=await ids(page,'sequence')
  expect(new Set(end).size).toBe(5)
  expect(end).not.toEqual(start)
  await page.getByRole('button',{name:'自定义演示',exact:true}).click()
  await editor(page).getByLabel('导入场景 JSON 文件').setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('{"version":1,"title":"不可执行","components":[],"eval":"1+1"}')})
  await expect(editor(page).getByRole('status')).toContainText(/格式无效|不支持字段/)
  await editor(page).getByRole('combobox',{name:'组件 1 实体类型'}).selectOption('grid')
  await expect(editor(page).getByText(/网格需要.*矩形序列/)).toBeVisible()
  await editor(page).getByRole('button',{name:'应用到演示'}).click()
  await expect(page.getByText(/当前轨迹没有可展示的绑定实体或变化/)).toBeVisible()
  await expect(canvas(page)).toHaveCount(0)
  await load(page,'josephus.py','','一局棋盘和网格步行',()=> 'board = 9\npath = "some text"\nprint(board, path)')
  await expect(canvas(page)).toHaveCount(0)
  await expect(page.getByRole('combobox',{name:'观察变量'})).toBeVisible()
})

test('编辑器组件与观测行为可组合，合并拆分与比较均有程序证据',async({page})=>{
  await load(page,'josephus.py','','',()=>[
    'packs = [[1, 2], [3, 4]]',
    'weights = [8, 2]',
    'packs[:] = [[1, 2, 3, 4]]',
    'packs[:] = [[1, 2], [3, 4]]',
    'if weights[0] > weights[1]:',
    '    weights[0], weights[1] = weights[1], weights[0]',
    'if weights[0] > weights[1]:',
    '    print("different")',
    'print(weights, packs)',
  ].join('\n'))
  await page.getByRole('button',{name:'自定义演示',exact:true}).click()
  const panel=editor(page)
  await panel.getByRole('button',{name:'添加组件',exact:true}).click()
  await panel.getByRole('combobox',{name:'组件 1 数据变量'}).selectOption({label:'packs · 全局'})
  await panel.getByRole('combobox',{name:'组件 1 实体类型'}).selectOption('sequence')
  await panel.getByRole('combobox',{name:'组件 2 数据变量'}).selectOption({label:'weights · 全局'})
  await panel.getByText('属性、身份与行为',{exact:true}).nth(1).click()
  const behavior=panel.getByRole('combobox',{name:'组件 2 行为'})
  for (const action of ['select','reject']) {
    await behavior.selectOption(action)
    await panel.getByRole('button',{name:'添加规则',exact:true}).click()
  }
  await panel.getByRole('combobox',{name:'强调色'}).last().selectOption('red')
  await panel.getByRole('button',{name:'应用到演示',exact:true}).click()
  await go(page,'跳到开始')
  const slider=page.getByRole('slider',{name:'执行进度'})
  const max=Number(await slider.getAttribute('max'))
  const seen=new Set<string>()
  let rejectedInRed=false
  for(let i=0;i<=max;i++){
    await slider.fill(String(i))
    const captions=await canvas(page).locator('.action-caption').allTextContents()
    captions.forEach(caption=>seen.add(caption))
    if(captions.includes('拒绝')) rejectedInRed=await canvas(page).locator('.color-red').count()>0
  }
  for(const action of ['合并分组','拆分分组','选中','拒绝','交换']) expect(seen.has(action),[...seen].join('、')).toBeTruthy()
  expect(rejectedInRed).toBeTruthy()
  await page.setViewportSize({width:390,height:844})
  await page.getByRole('button',{name:'动画',exact:true}).click()
  await expect(canvas(page)).toBeVisible()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(391)
})
