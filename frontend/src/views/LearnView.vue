<script setup lang="ts">
import { BookOpen, CircleHelp, CodeXml, Keyboard, Shield } from 'lucide-vue-next'
const steps=[
  ['编辑程序','在实验室的源代码区选择语言，再粘贴或导入代码。选择 Python 即可生成演示，也可以使用「选择示例」。'],
  ['准备输入','打开「测试输入」，按程序读取顺序录入数据。每次 input() 读取一行。'],
  ['生成演示','点击「生成演示」，等待浏览器运行 Python 并采集轨迹。代码或输入变化后，需要重新生成。'],
  ['观察执行','用时间轴定位事件。点击编辑器行号查找重复执行记录，点数据实体定位首次观测或最近变化。'],
  ['检查与保存','展开状态监视器查看变量、调用栈或控制台。登录后可保存项目，也可单独保存演示记录。'],
]
const keys=[['Space','播放或暂停'],['← / →','上一步或下一步'],['Home / End','跳到开始或结尾'],['Esc','退出专注模式'],['Ctrl+S','保存项目'],['F9','设置或清除光标所在行的断点']]
const faq=[
  ['如何处理语法错误或下标越界？','查看异常类型、行号和原始 Python 提示。用时间轴回到错误之前，再查看选定数组长度或变量值。'],
  ['为什么出现 EOFError？','程序继续调用 input() 时已经没有下一行。在测试输入补充一行后重新生成。'],
  ['如何对比两段程序？','选择两个案例或粘贴两段程序。提供同一份输入，分别运行，使用相对进度同步或独立查看。'],
  ['看不到指定结构怎么办？','选择观察变量，并尝试切换通用对象视图。链表和树也可手动填写引用属性。'],
  ['如何设置断点？','点击编辑器最左侧装饰栏，或把光标放在指定行后按 F9。回放经过该行时会暂停。'],
]
const sections=[['start','新手入门'],['shortcuts','快捷键'],['errors','常见问题'],['engine','运行与视图'],['privacy','使用条款与隐私'],['oss','开源组件'],['about','关于项目']]
</script>
<template>
  <div class="wrap page">
    <header class="page-head"><div><h1>学习帮助</h1><p>运行第一段代码，读懂轨迹，找到你需要的操作。</p></div><RouterLink class="button button-primary" to="/studio?example=demo"><CodeXml :size="17" /> 打开示例</RouterLink></header>
    <div class="help-layout">
      <nav class="help-nav surface padded stack compact" aria-label="帮助目录"><a v-for="[id,label] in sections" :key="id" :href="'#'+id">{{ label }}</a></nav>
      <div class="stack">
        <section id="start" class="surface padded stack"><h2 class="row"><BookOpen :size="20" class="blue" /> 新手入门</h2><ol class="start-steps"><li v-for="[title,text] in steps" :key="title"><strong>{{ title }}</strong><p>{{ text }}</p></li></ol></section>
        <section id="shortcuts" class="surface padded stack"><h2 class="row"><Keyboard :size="20" class="blue" /> 快捷键</h2><table class="data-table"><tbody><tr v-for="[key,desc] in keys" :key="key"><td><kbd>{{ key }}</kbd></td><td>{{ desc }}</td></tr></tbody></table><p class="small muted">编辑器、文本输入和互动控件拥有自己的键盘操作。焦点移到工作台空白区域即可使用播放快捷键。</p></section>
        <section id="errors" class="surface padded stack"><h2 class="row"><CircleHelp :size="20" class="blue" /> 常见问题</h2><details v-for="[title,text] in faq" :key="title"><summary>{{ title }}</summary><p>{{ text }}</p></details></section>
        <section id="engine" class="surface padded stack"><h2>运行与视图</h2><p>浏览器 Worker 通过 Pyodide 执行受限 Python，采集行事件、调用、返回、输入输出和运行状态。支持循环、分支、函数、递归、容器和普通类。可使用部分标准库，例如 math、collections、heapq、itertools。</p><p>可观察列表、字典、集合、字符串、调用栈、矩阵及对象引用。链表和树按实际属性建立连接，图支持按邻接表绘制。仅在轨迹观测到比较和交换时展示对应事件。</p><p>源代码、测试输入及输出分别有 64 KB 上限。运行最多 10 秒，受执行步数、快照深度和总轨迹大小限制。到达上限时可回看已采集事件。</p></section>
        <section id="privacy" class="surface padded stack"><h2 class="row"><Shield :size="20" class="blue" /> 使用条款与隐私</h2><p>请仅提交自己的代码或获得授权的教学代码。执行仅在本机地址开放，适用于可信教学程序。浏览器执行限制外部文件、网络和 JavaScript 访问。</p><p>普通运行留在浏览器。保存项目或演示记录时，服务端会将相应代码、输入及轨迹写入 SQLite。登入状态由服务端会话维护，项目和记录由其账户访问。草稿、常用输入和访客偏好保存在当前浏览器。</p><p>个人中心支持导出项目。项目可以软删除和恢复，历史记录可直接删除。请避免在代码和测试输入中填写个人敏感信息。</p></section>
        <section id="oss" class="surface padded stack"><h2>开源组件</h2><p>前端使用 Vue、Vite、Monaco、D3、GSAP 和 Lucide。浏览器 Python 环境来自 Pyodide。服务端使用 FastAPI、SQLAlchemy、Alembic 和 SQLite。</p></section>
        <section id="about" class="surface padded stack"><h2>关于 Code Alive</h2><p>代码生命体是面向大学计算机专业的 Web 界面设计课程项目。通过真实轨迹将源代码、数据实体与时间轴关联，让程序状态的变化可见、可回查。</p><RouterLink to="/explore">浏览算法案例</RouterLink></section>
      </div>
    </div>
  </div>
</template>
<style scoped>.help-layout{display:grid;grid-template-columns:200px minmax(0,1fr);align-items:start;gap:18px}.help-nav{position:sticky;top:16px}.help-nav a{font-size:.9rem;color:var(--muted);padding:4px 0}.help-layout h2{font-size:1.25rem}.help-layout section{scroll-margin-top:14px}.help-layout section p{color:var(--muted)}.start-steps{margin:0;padding-left:24px;display:grid;gap:11px}.start-steps p{font-size:.91rem}.help-layout details{padding:8px 0;border-bottom:1px solid var(--line)}.help-layout details summary{font-weight:650}.help-layout details summary::after{content:"+";float:right;color:var(--muted)}.help-layout details[open] summary::after{content:"−"}.help-layout details p{margin-top:5px}kbd{background:var(--subtle);border:1px solid var(--line);border-radius:5px;padding:2px 6px;white-space:nowrap}@media(max-width:700px){.help-layout{grid-template-columns:1fr}.help-nav{position:static;display:flex;flex-wrap:wrap;gap:5px 14px}}</style>

