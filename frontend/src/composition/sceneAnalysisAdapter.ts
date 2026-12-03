import { validateScene, type DataBinding, type SceneSchema } from './schema'

export interface SceneAnalysisInput { source:string; description:string; bindings:DataBinding[] }
export interface SceneAnalysisAdapter {
  name:string
  destination:string
  suggest(input:Readonly<SceneAnalysisInput>):Promise<unknown>
}
let adapter:SceneAnalysisAdapter|undefined
export function configureSceneAnalysis(provider:SceneAnalysisAdapter) { adapter=provider }
export function sceneAnalysisAdapter() { return adapter }

export async function requestSceneAnalysis(provider:SceneAnalysisAdapter,input:SceneAnalysisInput,consent:boolean):Promise<SceneSchema> {
  if (!consent) throw new Error('需要同意后才能把代码发送给场景分析服务。')
  // The adapter receives only configuration context. It cannot supply execution events.
  const output=await provider.suggest({source:input.source,description:input.description,bindings:input.bindings})
  const checked=validateScene(output)
  if (!checked.scene) throw new Error(checked.error)
  return checked.scene
}
