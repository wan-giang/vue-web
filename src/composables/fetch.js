// import { useAuthStore } from '@/stores/auth'
// import { storeToRefs } from 'pinia'

// 后端 API 地址（图片等非 JSON 资源也会用到）
export const API_BASE = 'https://zty0322.top/api'

export function useApi() {

  // const baseUrl = 'http://118.196.20.148:5000/api'
  const baseUrl = API_BASE
  // const auth = useAuthStore()
  // const { token } = storeToRefs(auth)

  const apiFetch = async (path, options = {}) => {
    const headers = options.headers || {}
    // if (token.value) {
    //   headers['Authorization'] = `Bearer ${token.value}`
    // }

    const res = await fetch(`${baseUrl}${path}`, {
      ...options,
      credentials: 'include',
      headers
    })

    const data = await res.json().catch(() => ({}))  // 防止空响应体时报错
    return { ok: res.ok, status: res.status, data }
  }

  return { apiFetch }
}