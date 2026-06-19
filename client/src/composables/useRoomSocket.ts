import { ref } from 'vue'

const BASE_URL = import.meta.env.VITE_API_BASE_URL as string

// Derive WS URL: https://... → wss://..., http://... → ws://...
function getWsUrl(roomCode: string): string {
  const token = uni.getStorageSync('token') || ''
  const wsBase = BASE_URL.replace(/^https:/, 'wss:').replace(/^http:/, 'ws:')
  return `${wsBase}/ws?code=${roomCode}&token=${encodeURIComponent(token)}`
}

export function useRoomSocket(
  roomCode: string,
  onRoomState: (data: any) => void
) {
  const connected = ref(false)
  let socketTask: UniApp.SocketTask | null = null
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null
  let reconnectDelay = 1000
  let closed = false // manually closed

  function connect() {
    if (closed || socketTask) return

    const url = getWsUrl(roomCode)
    socketTask = uni.connectSocket({ url, complete: () => {} }) as unknown as UniApp.SocketTask
    if (!socketTask) return

    socketTask.onOpen(() => {
      connected.value = true
      reconnectDelay = 1000 // reset backoff
    })

    socketTask.onMessage((res: { data: string | ArrayBuffer }) => {
      try {
        const msg = JSON.parse(res.data as string)
        if (msg.type === 'room_state' && msg.data) {
          onRoomState(msg.data)
        }
      } catch { /* ignore malformed */ }
    })

    socketTask.onClose(() => {
      connected.value = false
      socketTask = null
      if (!closed) scheduleReconnect()
    })

    socketTask.onError(() => {
      connected.value = false
      socketTask = null
      if (!closed) scheduleReconnect()
    })
  }

  function scheduleReconnect() {
    if (reconnectTimer || closed) return
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null
      connect()
    }, reconnectDelay)
    reconnectDelay = Math.min(reconnectDelay * 2, 10000)
  }

  function close() {
    closed = true
    if (reconnectTimer) {
      clearTimeout(reconnectTimer)
      reconnectTimer = null
    }
    if (socketTask) {
      socketTask.close({ code: 1000, reason: 'unmount' })
      socketTask = null
    }
    connected.value = false
  }

  return { connected, connect, close }
}
