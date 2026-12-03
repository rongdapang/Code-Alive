import { sceneCatalog } from './scenes/sceneCatalog'

export type Theme = 'light' | 'dark' | 'system'
export interface Preferences {
  theme: Theme
  editor_font_size: number
  playback_speed: number
  auto_save: boolean
  auto_scroll: boolean
  reduced_motion: boolean
  show_explanation: boolean
  default_view: string
  show_tips: boolean
}
export const defaults: Preferences = {
  theme: 'light', editor_font_size: 14, playback_speed: 1, auto_save: true,
  auto_scroll: true, reduced_motion: false, show_explanation: true,
  default_view: 'auto', show_tips: true,
}
export interface Account {
  id: number
  username: string
  email: string
  nickname: string
  avatar: string | null
  role: 'user' | 'admin'
  status: 'active' | 'disabled'
  created_at: string
}
export const codeLanguages = {
  python: { label: 'Python', extension: '.py', files: ['.py', '.pyw'] },
  c: { label: 'C', extension: '.c', files: ['.c', '.h'] },
  cpp: { label: 'C++', extension: '.cpp', files: ['.cpp', '.cc', '.cxx', '.hpp', '.hh', '.hxx'] },
  java: { label: 'Java', extension: '.java', files: ['.java'] },
  javascript: { label: 'JavaScript', extension: '.js', files: ['.js', '.mjs', '.cjs'] },
}
export type CodeLanguage = keyof typeof codeLanguages
export const languageChoices = Object.keys(codeLanguages) as CodeLanguage[]
export const codeFileExtensions = languageChoices.flatMap(language => codeLanguages[language].files)
export function languageFromFile(filename: string) {
  const extension = filename.toLowerCase().match(/\.[^.]+$/)?.[0]
  return languageChoices.find(language => extension && codeLanguages[language].files.includes(extension))
}
export interface ProjectDraft {
  name: string
  description: string
  language: CodeLanguage
  source_code: string
  test_input: string
  visualization_config: Record<string, unknown>
  is_favorite: boolean
}
export interface Project extends ProjectDraft {
  id: number
  user_id: number
  created_at: string
  updated_at: string
  deleted_at: string | null
}
export interface CatalogGroup {
  id: string
  name: string
  description: string
  sort_order: number
}
export interface Algorithm {
  id: string
  name: string
  category_id: string
  description: string
  difficulty: 'beginner' | 'intermediate' | 'advanced'
  language: 'python'
  source_code: string
  default_input: string
  time_complexity: string
  space_complexity: string
  explanation: string
  visualization_type: string
  status: 'published' | 'hidden'
  scenario: string
  steps: string[]
  is_favorite: boolean
}
export interface HistorySummary {
  id: number
  project_id: number | null
  source_snapshot?: string
  input_snapshot?: string
  stdout?: string
  trace_version: number
  execution_status: string
  error_type: string | null
  error_message?: string | null
  error_line?: number | null
  step_count: number
  created_at: string
}
export interface Collection<T> { items: T[]; total: number }
export const speeds = [0.25, 0.5, 1, 1.5, 2, 4]
export const viewOptions = [
  ['auto', '自动识别'], ['array', '列表柱形'], ['cells', '列表单元格'],
  ['custom', '自定义实体场景'],
  ['matrix', '矩阵'], ['stack', '栈'], ['queue', '队列'], ['linked', '链表'],
  ['tree', '二叉树'], ['graph', '邻接表'], ['call', '调用栈'], ['generic', '通用对象'],
  ...Object.entries(sceneCatalog).map(([key,scene])=>[key,scene.label]),
]
export const difficultyNames = { beginner: '入门', intermediate: '进阶', advanced: '高级' }
export const resultNames: Record<string, string> = { success: '执行完成', error: '运行异常', timeout: '运行超时', stopped: '已停止', running: '正在运行', limited: '达到限制' }
export const bubbleSource = [
  'numbers = [42, 17, 64, 26, 53, 32, 75, 45]',
  'for i in range(len(numbers) - 1):',
  '    for j in range(len(numbers) - 1 - i):',
  '        if numbers[j] > numbers[j + 1]:',
  '            numbers[j], numbers[j + 1] = numbers[j + 1], numbers[j]',
  'print(numbers)',
].join('\n')
export function draft(source = '', name = '未命名实验', input = '', view = 'auto'): ProjectDraft {
  return { name, description: '', language: 'python', source_code: source, test_input: input, visualization_config: { view }, is_favorite: false }
}
export function projectData(project: ProjectDraft): ProjectDraft {
  const { name, description, language, source_code, test_input, visualization_config, is_favorite } = project
  return { name, description, language, source_code, test_input, visualization_config, is_favorite }
}
export function readLocal<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback } catch { return fallback }
}
export function writeLocal(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* Browser storage is optional. */ }
}
export function dateText(value: string) {
  return new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}
export function download(name: string, data: string, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([data], { type: type + ';charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
export function exportJson(name: string, data: unknown) {
  download(name + '.json', JSON.stringify(data, null, 2), 'application/json')
}

