<script setup lang="ts">
import { ref, watch } from 'vue'
import { RotateCcw, Save } from 'lucide-vue-next'
import { defaults, speeds, viewOptions } from '../domain'
import { useAuth, useNotices } from '../stores'
import { errorText } from '../services'
const auth=useAuth(), notice=useNotices()
const prefs=ref({...auth.prefs}), saving=ref(false), error=ref('')
watch(()=>auth.prefs, updated=>{prefs.value={...updated}})
const toggles=[
  ['auto_save','自动保存','已创建的项目在编辑后自动保存。'],
  ['auto_scroll','跟随执行行','播放时让当前执行行保持可见。'],
  ['show_explanation','显示代码解释','在画布和时间轴之间显示当前事件说明。'],
  ['reduced_motion','减少动态效果','省略实体移动动画，直接显示目标状态。'],
  ['show_tips','显示新手提示','首次进入实验室时显示可跳过的引导入口。'],
] as const
async function save() {
  saving.value=true;error.value=''
  try{await auth.savePrefs(prefs.value);notice.show('设置已保存')}
  catch(errorValue){error.value=errorText(errorValue)}
  finally{saving.value=false}
}
</script>
<template>
  <div class="wrap page settings-page"><header class="page-head"><div><h1>设置</h1><p>{{ auth.user?'偏好与账户关联，登录后自动加载。':'访客偏好保存在当前浏览器。' }}</p></div></header>
    <form class="surface padded stack" @submit.prevent="save">
      <div class="settings-grid">
        <label class="field"><span>界面主题</span><select v-model="prefs.theme"><option value="light">浅色</option><option value="dark">深色</option><option value="system">跟随系统</option></select></label>
        <label class="field"><span>代码字体大小</span><select v-model.number="prefs.editor_font_size"><option v-for="font in [12,13,14,15,16,17,18,19,20,21,22,23,24]" :key="font" :value="font">{{ font }} px</option></select></label>
        <label class="field"><span>默认播放速度</span><select v-model.number="prefs.playback_speed"><option v-for="speed in speeds" :key="speed" :value="speed">{{ speed }}×</option></select></label>
        <label class="field"><span>默认数据结构视图</span><select v-model="prefs.default_view"><option v-for="[key,label] in viewOptions" :key="key" :value="key">{{ label }}</option></select></label>
      </div>
      <div class="setting-toggles"><label v-for="[key,label,desc] in toggles" :key="key" class="row between"><span><strong>{{ label }}</strong><small>{{ desc }}</small></span><input v-model="prefs[key]" type="checkbox" /></label></div>
      <p v-if="error" class="feedback error" role="alert">{{ error }}</p>
      <div class="row wrap-row"><button class="button button-primary" :disabled="saving"><Save :size="16" /> {{ saving?'正在保存…':'保存设置' }}</button><button type="button" class="button button-outline" @click="prefs={...defaults}"><RotateCcw :size="16" /> 恢复默认值</button></div>
    </form>
  </div>
</template>
<style scoped>.settings-page{max-width:760px}.settings-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}.setting-toggles label{border-top:1px solid var(--line);padding:13px 0;font-size:.93rem}.setting-toggles small{display:block;color:var(--muted)}@media(max-width:480px){.settings-grid{grid-template-columns:1fr}}</style>

