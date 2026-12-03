import { onScopeDispose, ref, shallowRef, watch, type WatchSource } from 'vue'
import type { Collection } from '../domain'
import { api, errorText } from '../services'
export function useCollection<T>(path: () => string, sources: WatchSource<unknown>[] = []) {
  const items=shallowRef<T[]>([]), total=ref(0), loading=ref(true), problem=ref('')
  let counter=0
  let timer: ReturnType<typeof setTimeout> | undefined
  async function refresh() {
    const id=++counter
    loading.value=true; problem.value=''
    try {
      const result=await api<Collection<T>>(path())
      if (id!==counter) return
      items.value=result.items; total.value=result.total
    } catch(error) { if(id===counter) problem.value=errorText(error) }
    finally { if(id===counter) loading.value=false }
  }
  if (sources.length) watch(sources,()=>{ clearTimeout(timer); counter++; timer=setTimeout(refresh,170) })
  void refresh()
  onScopeDispose(()=>{clearTimeout(timer);counter++})
  return { items,total,loading,problem,refresh }
}

