import { defineStore } from 'pinia'
import { api, ApiError } from './services'
import { defaults, readLocal, writeLocal, type Account, type Preferences } from './domain'
export const useAuth = defineStore('auth', {
  state: () => ({
    user: null as Account | null,
    prefs: { ...defaults, ...readLocal('ca-preferences', {}) } as Preferences,
    ready: false, unavailable: false,
  }),
  actions: {
    async refresh() {
      try {
        this.user = await api<Account>('/auth/me')
        this.unavailable = false
        await this.fetchPreferences().catch(() => {})
      } catch (error) {
        this.user = null
        this.unavailable = !(error instanceof ApiError && error.status === 401)
      } finally { this.ready = true }
    },
    async fetchPreferences() {
      if (this.user) this.prefs = { ...defaults, ...await api<Preferences>('/settings') }
    },
    async identify(path: 'login' | 'register', credentials: unknown) {
      this.user = await api<Account>('/auth/' + path, 'POST', credentials)
      this.unavailable = false
      await this.fetchPreferences().catch(() => {})
    },
    async logout() {
      await api('/auth/logout', 'POST')
      this.expire()
    },
    expire() {
      this.user = null
      this.prefs = { ...defaults, ...readLocal('ca-preferences', {}) }
    },
    async savePrefs(prefs: Preferences) {
      this.prefs = this.user ? await api<Preferences>('/settings', 'PUT', prefs) : { ...prefs }
      if (!this.user) writeLocal('ca-preferences', this.prefs)
    },
  },
})
export const useNotices = defineStore('notices', {
  state: () => ({ text: '', kind: 'success' as 'success' | 'error', serial: 0 }),
  actions: {
    show(text: string, kind: 'success' | 'error' = 'success') {
      this.text = text
      this.kind = kind
      const serial = ++this.serial
      setTimeout(() => { if (serial === this.serial) this.text = '' }, 4200)
    },
  },
})

