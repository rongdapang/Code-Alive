import { test, expect } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'

test('棋盘预览按原理步进，展示冲突、撤回与解', async ({ page }) => {
  await page.goto('/explore/eight-queens')
  const lesson = page.getByRole('region', { name: '八皇后棋盘演示' })
  const board = lesson.getByRole('img', { name: /8×8 皇后棋盘/ })
  await expect(board.locator('.square')).toHaveCount(64, { timeout: 35000 })
  await expect(lesson.getByRole('heading', { name: '同列冲突' })).toBeVisible()
  const line = board.locator('.conflict-overlay line').first()
  expect(await line.getAttribute('x1')).toBe(await line.getAttribute('x2'))

  await page.getByRole('button', { name: '下一步', exact: true }).click()
  await expect(lesson.getByRole('heading', { name: /尝试/ })).toBeVisible()
  await page.getByRole('button', { name: '下一步', exact: true }).click()
  await expect(lesson.getByRole('heading', { name: '斜线冲突' })).toBeVisible()
  const change = async (axis: 'x' | 'y') => Math.abs(
    Number(await line.getAttribute(axis + '1')) - Number(await line.getAttribute(axis + '2')),
  )
  expect(await change('x')).toBe(await change('y'))
  expect(await change('x')).toBeGreaterThan(0)
  const squareSizes = await board.locator('.square').evaluateAll(cells =>
    cells.map(cell => Math.round(cell.getBoundingClientRect().height * 10)),
  )
  expect(Math.max(...squareSizes) - Math.min(...squareSizes)).toBeLessThanOrEqual(1)
  await expect(page.locator('.snippet .current-line code')).toContainText('"diagonal"')
  const shots = resolve('../screenshots')
  await mkdir(shots, { recursive: true })
  await page.screenshot({ path:resolve(shots,'08-八皇后棋盘.png'), fullPage:true, animations:'disabled' })

  await lesson.getByRole('button', { name: '看第一次回溯' }).click()
  await expect(lesson.getByRole('heading', { name: /回溯，撤回/ })).toBeVisible()
  await expect(board.locator('.square.removed .queen-piece')).toHaveCount(0)
  await expect(page.locator('.snippet .current-line code')).toContainText('"backtrack"')
  await lesson.getByRole('button', { name: '查看结果' }).click()
  await expect(lesson.getByRole('heading', { name: '找到一个解' })).toBeVisible()
  await expect(board.locator('.queen-piece')).toHaveCount(8)
  const coordinates = await board.locator('.square:has(.queen-piece)').evaluateAll(cells => cells.map(cell => {
    const [col, row] = (cell.getAttribute('title') ?? '').split(' · ')[0].split('')
    return [Number(row), col.charCodeAt(0) - 65]
  }))
  expect(new Set(coordinates.map(([,col]) => col)).size).toBe(8)
  expect(new Set(coordinates.map(([row,col]) => row-col)).size).toBe(8)
  expect(new Set(coordinates.map(([row,col]) => row+col)).size).toBe(8)

  await lesson.getByRole('button', { name: '从空盘开始' }).click()
  await expect(board.locator('.queen-piece')).toHaveCount(0)
})

test('实验室按实际输入重跑棋盘', async ({ page }) => {
  await page.goto('/studio?example=eight-queens')
  await expect(page.getByRole('combobox', { name:'可视化视图' })).toHaveValue('queens')
  await page.getByRole('button', { name:'测试输入', exact:true }).click()
  await page.getByRole('textbox', { name:'测试输入内容' }).fill('3')
  await page.getByRole('button', { name:'生成演示', exact:true }).click()
  const lesson = page.getByRole('region', { name:'八皇后棋盘演示' })
  const board = lesson.getByRole('img', { name:/3×3 皇后棋盘/ })
  await expect(board.locator('.square')).toHaveCount(9, { timeout: 35000 })
  await lesson.getByRole('button', { name:'查看结果' }).click()
  await expect(lesson.getByRole('heading', { name:'棋盘没有可行摆法' })).toBeVisible()
  await expect(board.locator('.queen-piece')).toHaveCount(0)
  await expect(page.locator('.ca-executing').first()).toBeVisible()
})
