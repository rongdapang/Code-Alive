import { defineAsyncComponent, type Component } from 'vue'
import type { SceneKind } from './types'

const sequence = defineAsyncComponent(()=>import('./renderers/SequenceScene.vue'))
const graph = defineAsyncComponent(()=>import('./renderers/RouteScene.vue'))

export const sceneRendererRegistry: Record<SceneKind, Component> = {
  queens: defineAsyncComponent(()=>import('../components/QueensBoard.vue')),
  sorting: sequence,
  binary: sequence,
  puzzle: defineAsyncComponent(()=>import('./renderers/PuzzleScene.vue')),
  maze: defineAsyncComponent(()=>import('./renderers/MazeScene.vue')),
  weighted: graph,
  tour: graph,
  automaton: graph,
  hanoi: defineAsyncComponent(()=>import('./renderers/HanoiScene.vue')),
  knapsack: defineAsyncComponent(()=>import('./renderers/KnapsackScene.vue')),
  stairs: defineAsyncComponent(()=>import('./renderers/StaircaseScene.vue')),
  match: defineAsyncComponent(()=>import('./renderers/MatchScene.vue')),
  references: defineAsyncComponent(()=>import('./renderers/ReferenceScene.vue')),
}
