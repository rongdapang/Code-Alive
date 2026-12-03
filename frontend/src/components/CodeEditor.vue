<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api'
import 'monaco-editor/esm/vs/basic-languages/python/python.contribution'
import 'monaco-editor/esm/vs/basic-languages/cpp/cpp.contribution'
import 'monaco-editor/esm/vs/basic-languages/java/java.contribution'
import 'monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution'
import { codeLanguages, type CodeLanguage } from '../domain'
import 'monaco-editor/esm/vs/editor/contrib/find/browser/findController'
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker'
const props = defineProps<{ source: string; language: CodeLanguage; line?: number; errorLine?: number; errorMessage?: string; font: number; autoScroll: boolean; dark: boolean; breakpoints: Set<number>; readOnly?: boolean }>()
const emit = defineEmits<{ source: [string]; line: [number]; breakpoint: [number] }>()
const host = ref<HTMLElement>()
let editor: monaco.editor.IStandaloneCodeEditor | undefined
let decorations: monaco.editor.IEditorDecorationsCollection | undefined
let external = false
const changed: monaco.IDisposable[] = []
function mark() {
  if (!editor || !decorations) return
  const model = editor.getModel()
  if (!model) return
  const valid = (line?: number): line is number => !!line && line<=model.getLineCount()
  const range = (line: number) => new monaco.Range(line,1,line,1)
  const updates: monaco.editor.IModelDeltaDecoration[] = Array.from(props.breakpoints).filter(valid).map(line=>({
    range:range(line),options:{ glyphMarginClassName:'ca-breakpoint', glyphMarginHoverMessage:{value:'断点 · 点击移除'} },
  }))
  if (valid(props.line)) {
    updates.push({range:range(props.line),options:{isWholeLine:true,className:'ca-executing',linesDecorationsClassName:'ca-line-edge'}})
    if (props.autoScroll) editor.revealLineInCenterIfOutsideViewport(props.line,monaco.editor.ScrollType.Immediate)
  }
  if (valid(props.errorLine)) updates.push({range:range(props.errorLine),options:{isWholeLine:true,className:'ca-error-line',glyphMarginClassName:'ca-error-glyph',hoverMessage:{value:props.errorMessage || '此行发生异常'}}})
  decorations.set(updates)
  monaco.editor.setModelMarkers(model,'execution',valid(props.errorLine) ? [{startLineNumber:props.errorLine,startColumn:1,endLineNumber:props.errorLine,endColumn:model.getLineMaxColumn(props.errorLine),severity:monaco.MarkerSeverity.Error,message:props.errorMessage||'程序异常'}] : [])
}
onMounted(() => {
  if (!host.value) return
  ;(globalThis as typeof globalThis & { MonacoEnvironment: { getWorker: () => Worker } }).MonacoEnvironment = { getWorker: () => new EditorWorker() }
  editor = monaco.editor.create(host.value, {
    value: props.source, language: props.language, theme: props.dark ? 'vs-dark' : 'vs',
    ariaLabel: codeLanguages[props.language].label + ' 代码编辑器', fontSize: props.font, fontFamily: 'Cascadia Mono, JetBrains Mono, Consolas, monospace',
    automaticLayout:true,minimap:{enabled:false},glyphMargin:props.language==='python',lineDecorationsWidth:8,lineNumbersMinChars:3,
    renderLineHighlight:'none',roundedSelection:false,wordWrap:'off',scrollBeyondLastLine:false,tabSize:4,insertSpaces:true,
    padding:{ top:12,bottom:12 },readOnly:props.readOnly,overviewRulerLanes:0, fixedOverflowWidgets:true,
  })
  decorations = editor.createDecorationsCollection()
  changed.push(editor.onDidChangeModelContent(() => { if (!external && editor) emit('source',editor.getValue()) }))
  changed.push(editor.onMouseDown(event => {
    const line=event.target.position?.lineNumber
    if (!line) return
    if (event.target.type===monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN) emit('breakpoint',line)
    if (event.target.type===monaco.editor.MouseTargetType.GUTTER_LINE_NUMBERS) emit('line',line)
  }))
  editor.addCommand(monaco.KeyCode.F9,()=>{ const line=editor?.getPosition()?.lineNumber; if(line) emit('breakpoint',line) })
  mark()
})
watch(() => props.source, value => {
  if (editor && editor.getValue() !== value) {
    external = true
    editor.setValue(value)
    external = false
  }
})
watch(() => props.language, language => {
  const model = editor?.getModel()
  if (model) monaco.editor.setModelLanguage(model, language)
  editor?.updateOptions({
    ariaLabel: codeLanguages[language].label + ' 代码编辑器',
    glyphMargin: language === 'python',
  })
})
watch(() => [props.line,props.errorLine,props.errorMessage,props.breakpoints,props.autoScroll],mark)
watch(() => [props.font,props.readOnly], () => editor?.updateOptions({fontSize:props.font,readOnly:props.readOnly}))
watch(() => props.dark, value => monaco.editor.setTheme(value ? 'vs-dark':'vs'))
onBeforeUnmount(() => { const model = editor?.getModel(); changed.forEach(item=>item.dispose()); editor?.dispose(); model?.dispose() })
defineExpose({ focus: () => editor?.focus() })
</script>
<template><div ref="host" class="editor-host"></div></template>
<style>
.editor-host{height:100%;width:100%;min-height:255px;min-width:0}.ca-executing{background:#e5f1ff}.vs-dark .ca-executing{background:#153854}.ca-line-edge{border-left:3px solid #0071e3}.ca-error-line{background:#fff0f2}.vs-dark .ca-error-line{background:#562d32}.ca-breakpoint::after{background:#d70015;border-radius:50%;content:"";position:absolute;width:9px;height:9px;left:5px;top:5px}.ca-error-glyph::after{content:"!";color:#d70015;font-weight:800;display:grid;place-items:center;font-size:14px}
</style>

