<script setup lang="ts">
import { ChevronLeft, ChevronRight, Maximize, Pause, Play, RotateCcw, SkipBack, SkipForward, Square } from 'lucide-vue-next'
import { speeds } from '../domain'
defineProps<{ index: number; max: number; speed: number; line?: number; playing: boolean; running?: boolean; compact?: boolean; fullscreen?: boolean }>()
defineEmits<{ seek: [number, boolean?]; speed: [number]; toggle: []; restart: []; stop: []; fullscreen: [] }>()
</script>
<template>
  <div class="playback" :class="{ mini: compact }" aria-label="执行时间轴">
    <div class="play-timeline">
      <input type="range" min="0" :max="max || 1" :value="index" :disabled="!max" aria-label="执行进度" :aria-valuetext="max ? '事件 ' + (index+1) + ' / ' + (max+1) : '无执行轨迹'" @input="$emit('seek', Number(($event.target as HTMLInputElement).value))" />
      <span v-if="!compact" class="tiny-stat">{{ max || line ? index + 1 : 0 }} / {{ max || line ? max + 1 : 0 }} 个事件</span>
    </div>
    <div class="controls">
      <div class="row compact">
        <button v-if="!compact" class="icon-button" aria-label="从头播放" title="从头播放" :disabled="!max" @click="$emit('restart')"><RotateCcw :size="17" /></button>
        <button v-if="!compact" class="icon-button" aria-label="跳到开始" title="跳到开始 (Home)" :disabled="!index" @click="$emit('seek', 0)"><SkipBack :size="17" /></button>
        <button class="icon-button" aria-label="上一步" title="上一步 (←)" :disabled="!index" @click="$emit('seek', index-1, true)"><ChevronLeft :size="20" /></button>
        <button class="play-main" :aria-label="playing ? '暂停' : '播放'" :title="playing ? '暂停' : '播放'" :disabled="!max" @click="$emit('toggle')"><Pause v-if="playing" :size="16" fill="currentColor" /><Play v-else :size="16" fill="currentColor" /></button>
        <button class="icon-button" aria-label="下一步" title="下一步 (→)" :disabled="index>=max" @click="$emit('seek', index+1, true)"><ChevronRight :size="20" /></button>
        <button v-if="!compact" class="icon-button" aria-label="跳到结尾" title="跳到结尾 (End)" :disabled="index>=max" @click="$emit('seek', max)"><SkipForward :size="17" /></button>
      </div>
      <span class="tiny-stat grow">{{ line ? '第 ' + line + ' 行' : max ? '程序事件' : '等待执行' }}<template v-if="compact && max"> · {{ index + 1 }} / {{ max + 1 }}</template></span>
      <select v-if="!compact" aria-label="播放速度" class="speed-select" :value="speed" @change="$emit('speed', Number(($event.target as HTMLSelectElement).value))"><option v-for="option in speeds" :key="option" :value="option">{{ option }}×</option></select>
      <button v-if="running" class="icon-button" aria-label="停止执行" title="停止执行" @click="$emit('stop')"><Square :size="16" fill="currentColor" /></button>
      <button v-if="fullscreen" class="icon-button" aria-label="全屏" title="全屏" @click="$emit('fullscreen')"><Maximize :size="17" /></button>
    </div>
  </div>
</template>
<style scoped>
.playback{background:var(--surface);padding:10px 17px 12px;display:grid;gap:3px}.play-timeline,.controls{display:flex;align-items:center;gap:11px}.tiny-stat{font: .74rem var(--mono);color:var(--muted);white-space:nowrap}.play-timeline input{margin:0;width:100%;cursor:ew-resize;min-height:18px}.controls .grow{text-align:right}.play-main{display:grid;place-items:center;border:0;border-radius:50%;width:37px;height:37px;background:var(--blue);color:#fff}.play-main:hover{background:#0063c8}.speed-select{font-size:.81rem;padding-block:5px;min-height:32px}.mini{padding:8px 14px 10px}.mini .controls>.row{gap:3px}.mini .play-main{width:31px;height:31px}.mini .icon-button{width:30px;height:30px;min-width:30px}
@media(max-width:490px){.playback{padding:8px 10px}.controls{gap:5px}.controls .icon-button{width:28px;min-width:28px}.controls>.row{gap:2px}.tiny-stat{font-size:.69rem}.speed-select{padding-left:6px}}
</style>

