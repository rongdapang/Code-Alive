<script setup lang="ts">
import { computed, ref } from 'vue'
import { Check, CornerUpLeft, Play } from 'lucide-vue-next'
import { queenSquare } from '../visualization/queens'
import type { SceneProps } from '../scenes/types'

const props = defineProps<SceneProps>()
const emit = defineEmits<{ seek: [number]; entity: [string] }>()
const step = computed(() => props.semantic.frame.queen!)
const coordinates = computed(() => Array.from({ length: step.value.size }, (_, index) => index))
const pieces = computed(() => step.value.queens.flatMap((col, row) => col >= 0 ? [{row, col}] : []))
const candidate = computed(() => step.value.col >= 0 && step.value.row >= 0 ? queenSquare(step.value.row, step.value.col) : '')
const checking = computed(() => ['try','row','column','diagonal','blocked','checked'].includes(step.value.phase))
const threats = computed(() => pieces.value.filter(piece => piece.row !== step.value.row || piece.col !== step.value.col))
const conflicts = computed(() => {
  const {phase,row,col} = step.value
  if (phase === 'row') return threats.value.filter(piece=>piece.row===row)
  if (phase === 'column') return threats.value.filter(piece=>piece.col===col)
  if (phase === 'diagonal') return threats.value.filter(piece=>Math.abs(piece.col-col)===Math.abs(piece.row-row))
  return []
})
const isConflict = computed(() => ['row', 'column', 'diagonal', 'blocked'].includes(step.value.phase))
const firstBacktrack = computed(() => props.timeline.find(entry=>entry.frame.action==='backtrack'))
const outcome = computed(() => props.timeline.find(entry=>['solved','exhausted'].includes(entry.frame.action)))
const count = computed(() => {
  const seen = props.timeline.slice(0,props.semanticIndex+1)
  return {
    attempts:seen.filter(entry=>entry.frame.action==='try').length,
    backtracks:seen.filter(entry=>entry.frame.action==='backtrack').length,
    solutions:new Set(seen.filter(entry=>entry.frame.action==='solved').map(entry=>entry.frame.queen?.queens.join(','))).size,
  }
})
const caption = computed(() => {
  const square = candidate.value
  const found = conflicts.value.map(piece => queenSquare(piece.row,piece.col)).join('、')
  switch (step.value.phase) {
    case 'ready': return { title: '从棋盘开始', text: '每行最多放一枚皇后。先试一个格子，再检查已放的皇后。' }
    case 'try': return { title: '尝试 ' + square, text: '阴影表示已有皇后的攻击范围。搜索行内的圆点表示未受这些皇后攻击的格子。' }
    case 'row': return { title:'同行冲突', text:square+' 与 '+found+' 在同一行，检测函数拒绝了当前格。' }
    case 'column': return { title: '同列冲突', text: found ? square+' 与 '+found+' 在同一列。跳过这个格子，继续试本行的其他列。' : '安全检测返回失败，当前格被拒绝。' }
    case 'diagonal': return { title: '斜线冲突', text: found ? square+' 与 '+found+' 的行距和列距相等。跳过这个格子。' : '安全检测返回失败，当前格被拒绝。' }
    case 'checked': return { title: '安全检测通过', text: '所映射的检测函数返回 True。实际是否落子取决于接下来的程序操作。' }
    case 'blocked': return { title: '检测函数拒绝此格', text: '函数返回 False。当前棋盘信息不足以确认具体原因。' }
    case 'place': return { title: '在 '+square+' 放下皇后', text: props.semantic.frame.data.mapped ? '映射的皇后位置发生了写入。' : '同列与斜线都安全。保留这个位置，继续搜索下一行。' }
    case 'backtrack': return { title: '回溯，撤回 '+square, text: props.semantic.frame.data.mapped ? '位置数组撤回了这枚皇后。接下来可以查看实际执行的候选位置。' : '这个分支走不通。撤掉这一枚，返回本行，继续尝试尚未检查的列。' }
    case 'solved': return { title: '找到一个解', text: '每行有一枚皇后，列与两条斜线方向均无冲突。当前统计仅计入实际记录的解。' }
    case 'exhausted': return { title: '棋盘没有可行摆法', text: '程序遍历了所有候选分支，最后回到了空棋盘。' }
    default: return { title: '棋盘位置更新', text: '位置数组的多个格子发生了改变。' }
  }
})
const treeOpen = ref(false)
const tree = computed(() => {
  const active = step.value.queens
  const ancestors = active.map((_,i)=>active.slice(0,i+1).join(','))
  const nodes = props.timeline.slice(0,props.semanticIndex+1).flatMap(entry=>{
    const queen = entry.frame.queen
    if (!queen || !['place','backtrack','solved'].includes(queen.phase)) return []
    const prefix = queen.phase === 'backtrack' ? [...queen.queens, queen.col] : queen.queens
    if (prefix.some(col=>col<0)) return []
    return [{key:prefix.join(','),label:prefix.map((col,row)=>queenSquare(row,col)).join(' → '),phase:queen.phase,anchor:entry.anchor,depth:prefix.length}]
  })
  const path = ancestors.flatMap(key => {
    const entry = [...nodes].reverse().find(node=>node.key===key && node.phase!=='backtrack')
    return entry ? [entry] : []
  })
  return [...path, ...nodes.filter(node=>node.phase==='backtrack').slice(-5)]
})

function attacked(row:number,col:number) {
  return checking.value && threats.value.some(piece =>
    piece.row===row || piece.col===col || Math.abs(piece.row-row)===Math.abs(piece.col-col))
}
function squareLabel(row:number,col:number) {
  return queenSquare(row,col)+(step.value.queens[row]===col?' · 皇后':'')
}
const boardLabel = computed(() => step.value.size+'×'+step.value.size+' 皇后棋盘。'+caption.value.title+'。'+
  (pieces.value.length ? '已放在 '+pieces.value.map(piece=>queenSquare(piece.row,piece.col)).join('、') : '空棋盘'))
</script>

<template>
  <section class="queens-lesson" aria-label="八皇后棋盘演示">
    <div class="queens-layout">
      <div class="queens-figure">
        <div class="board-columns" :style="{ '--size': step.size }" aria-hidden="true">
          <span v-for="col in coordinates" :key="col">{{ queenSquare(0,col).slice(0,1) }}</span>
        </div>
        <div class="board-row">
          <div class="board-rows" aria-hidden="true"><span v-for="row in coordinates" :key="row">{{ row + 1 }}</span></div>
          <div class="queen-board" role="img" :aria-label="boardLabel" :style="{ '--size': step.size }">
            <template v-for="row in coordinates" :key="row">
              <div v-for="col in coordinates" :key="col" class="square"
                :class="{ shaded:(row+col)%2, attacked:attacked(row,col), 'search-row':step.row===row && checking,
                  target:step.row===row && step.col===col, conflict:isConflict && step.row===row && step.col===col,
                  removed:step.phase==='backtrack' && step.row===row && step.col===col }"
                :title="squareLabel(row,col)">
                <button v-if="step.queens[row]===col" type="button" class="queen-piece"
                  :aria-label="squareLabel(row,col)" @click="emit('entity', 'queen:'+row+':'+col)">♛</button>
                <span v-else-if="checking && step.row===row && !attacked(row,col)" class="available" aria-hidden="true">·</span>
              </div>
            </template>
            <div v-if="candidate && step.phase!=='place'" class="ghost" :class="{ moving:animated && !reduced, rejected:isConflict, lifted:step.phase==='backtrack' }"
              :style="{ transform:'translate('+step.col*100+'%,'+step.row*100+'%)' }" aria-hidden="true">
              <span>{{ isConflict ? '×' : '♛' }}</span>
            </div>
            <svg v-if="conflicts.length" class="conflict-overlay" :viewBox="'0 0 '+step.size+' '+step.size" aria-hidden="true">
              <line v-for="piece in conflicts" :key="piece.row" :x1="piece.col+.5" :y1="piece.row+.5" :x2="step.col+.5" :y2="step.row+.5" />
            </svg>
          </div>
        </div>
      </div>
      <div class="lesson-caption" :data-phase="step.phase">
        <span class="small muted">原理步骤 {{ semanticIndex+1 }} / {{ timeline.length }}</span>
        <h3>{{ caption.title }}</h3>
        <p>{{ caption.text }}</p>
        <p><strong>{{ pieces.length }}</strong> / {{ step.size }} 枚皇后 <template v-if="step.row>=0 && step.row<step.size">· 第 {{ step.row+1 }} 行</template></p>
        <p v-if="step.phase==='solved'||step.phase==='exhausted'">记录 {{ count.attempts }} 次尝试 · {{ count.backtracks }} 次撤回 · {{ count.solutions }} 个解</p>
        <div class="lesson-shortcuts" aria-label="演示跳转">
          <button v-if="semanticIndex>0" class="button button-outline" @click="emit('seek', timeline[0].anchor)"><Play :size="14" /> 从空盘开始</button>
          <button v-if="firstBacktrack && firstBacktrack.anchor!==semantic.anchor" class="button button-outline" @click="emit('seek', firstBacktrack.anchor)"><CornerUpLeft :size="15" /> 看第一次回溯</button>
          <button v-if="outcome && outcome.anchor!==semantic.anchor" class="button button-quiet" @click="emit('seek', outcome.anchor)"><Check :size="15" /> 查看结果</button>
        </div>
      </div>
    </div>
    <p class="board-legend small muted">半透明皇后为候选 · 阴影为攻击范围 · 红线连接冲突位置</p>
    <details class="queen-tree" @toggle="treeOpen=($event.currentTarget as HTMLDetailsElement).open">
      <summary>当前搜索树</summary>
      <p class="small muted">根节点为空盘。只显示当前路径与最近撤回的分支。</p>
      <ul v-if="treeOpen"><li v-for="node in tree" :key="node.anchor" :style="{'--depth': Math.min(node.depth,6)}">
        <button class="button button-quiet" @click="emit('seek',node.anchor)">{{ node.label }}
          <span class="small" :class="node.phase">{{ node.phase==='backtrack'?'已撤回':node.phase==='solved'?'一个解':'已放置' }}</span>
        </button>
      </li></ul>
    </details>
  </section>
</template>

<style scoped>
.queens-lesson { width:100%; container-type:inline-size; }
.queens-layout { display:grid; grid-template-columns:minmax(0,350px) minmax(165px,1fr); align-items:center; gap:clamp(12px,3cqw,25px); }
.queens-figure { width:min(100%,46vh); min-width:0; justify-self:center; }
.board-columns { display:grid; grid-template-columns:repeat(var(--size),minmax(0,1fr)); margin-left:21px; padding-bottom:3px; text-align:center; }
.board-columns,.board-rows { color:var(--muted); font:650 .7rem var(--mono); }
.board-row { display:grid; grid-template-columns:21px minmax(0,1fr); }
.board-rows { display:grid; grid-auto-rows:1fr; align-items:center; }
.queen-board { display:grid; grid-template:repeat(var(--size),minmax(0,1fr))/repeat(var(--size),minmax(0,1fr)); aspect-ratio:1; position:relative; isolation:isolate; overflow:hidden; border:1px solid #90a6be; border-radius:9px; }
.square { display:grid; place-items:center; min-width:0; min-height:0; position:relative; background:#f4f7fc; color:#17324e; }
.square.shaded { background:#becfe4; }
.square.attacked { background:#d9cfd4; }
.square.search-row:not(.attacked) { background:#d7ecff; }
.square.target::after { content:''; position:absolute; inset:2px; border:2px solid #0071e3; border-radius:4px; }
.square.conflict::after,.square.removed::after { border-color:#b41c25; border-style:dashed; }
.square.removed::after { border-color:#875008; }
.queen-piece,.ghost,.available { z-index:3; font:500 clamp(.68rem,calc(min(62cqw,350px) / var(--size) * .74),1.95rem)/1 'Segoe UI Symbol',sans-serif; }
.queen-piece { border:0; background:none; color:#17324e; padding:0; height:100%; width:100%; }
.queen-piece:focus-visible { outline-offset:-3px; }
.available { color:#0064ba; }
.ghost { position:absolute; z-index:4; inset:0 auto auto 0; width:calc(100% / var(--size)); height:calc(100% / var(--size)); display:grid; place-items:center; opacity:.62; color:#005bab; pointer-events:none; }
.ghost.moving { transition:transform .22s ease-out,opacity .2s ease; }
.ghost.rejected { opacity:1; color:#a41c2d; font-weight:750; }
.ghost.lifted { color:#875008; }
.ghost.moving.lifted span { animation:lift-queen .32s ease both; }
@keyframes lift-queen { to { transform:translateY(-14%); opacity:.42; } }
.conflict-overlay { position:absolute; width:100%; height:100%; inset:0; z-index:2; pointer-events:none; }
.conflict-overlay line { stroke:#b41c25; stroke-width:.065; stroke-dasharray:.16 .095; }
.lesson-caption { display:grid; align-content:center; gap:7px; }
.lesson-caption h3 { font-size:clamp(1rem,3.4cqw,1.35rem); margin:0; }
.lesson-caption p { color:var(--muted); font-size:.86rem; margin:0; }
.lesson-caption[data-phase=column] h3,.lesson-caption[data-phase=diagonal] h3 { color:var(--red); }
.lesson-caption[data-phase=backtrack] h3,.backtrack { color:var(--amber); }
.lesson-caption[data-phase=solved] h3,.solved { color:var(--green); }
.lesson-shortcuts { display:flex; flex-wrap:wrap; gap:6px; }
.lesson-shortcuts .button,.queen-tree .button { min-height:30px; padding:4px 8px; font-size:.78rem; }
 .board-legend { margin:9px 0 0 20px; font-size:.72rem; }
.queen-tree { margin:10px 0 0 20px; font-size:.82rem; }
.queen-tree ul { padding:0; list-style:none; }
.queen-tree li { margin-left:calc(var(--depth) * .45rem); border-left:1px solid var(--strong-line); }
@container (max-width:460px) { .queens-layout{ grid-template-columns:minmax(0,1fr); }.queens-figure{width:min(100%,285px,42vh);} }
@media(prefers-reduced-motion:reduce) { .ghost.moving {transition:none}.ghost.moving.lifted span{animation:none} }
</style>
