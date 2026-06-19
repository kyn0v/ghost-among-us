<template>
  <view class="room-page">
    <!-- Online count badge -->
    <view class="online-badge" v-if="room">
      <text class="online-dot">●</text>
      <text class="online-text">{{ onlineCount }}人在线</text>
    </view>

    <!-- Loading -->
    <view class="center-msg" v-if="!room">
      <text class="loading-text">加载中...</text>
    </view>

    <template v-if="room">
    <!-- WAITING / SEATING -->
    <view class="phase-container" v-if="phase === 'waiting' || phase === 'seating'">
      <!-- 上帝未就位：所有人看到空圆，中间上帝位可点 -->
      <view v-if="!godPlayer">
        <view class="center-msg">
          <text class="ghost-emoji-sm">👻</text>
          <text class="waiting-text">等待上帝入座...</text>
        </view>
        <view class="god-tap-hint">
          <view
            class="seat seat-god seat-god-lg"
            @tap="handleSeatTap(-1)"
          >
            <text class="seat-label-god">上帝</text>
            <text class="seat-hint">点击入座</text>
          </view>
        </view>
      </view>

      <!-- 上帝已就位，但还没初始化座位（waiting阶段始终显示设置） -->
      <view v-else-if="isGod && phase === 'waiting'" class="init-seats-form">
        <text class="phase-title">设置玩家人数</text>
        <view class="form-row">
          <text class="form-label">玩家人数（不含上帝）</text>
          <input class="form-input" type="number" v-model="playerCount" placeholder="如：6" />
        </view>
        <view class="btn btn-primary" @tap="handleInitSeats" :class="{ 'btn-disabled': actionLoading }">
          <text class="btn-text">确认，摆放座位</text>
        </view>
      </view>
      <view v-else-if="!isGod && phase === 'waiting'" class="center-msg">
        <text class="ghost-emoji-sm">⏳</text>
        <text class="waiting-text">等待上帝设置座位...</text>
      </view>

      <!-- 座位已创建，玩家自由入座 -->
      <template v-else>
        <view class="circle-layout" :style="circleContainerStyle">
          <!-- God seat (center) -->
          <view
            class="seat seat-god"
            :class="{ 'seat-taken': godPlayer, 'seat-me': isGodMe }"
            @tap="handleSeatTap(-1)"
          >
            <text class="seat-label-god">上帝</text>
            <text class="seat-name-god" v-if="godPlayer">{{ godPlayer.nickname || '' }}</text>
          </view>
          <!-- Player seats -->
          <view
            v-for="(seat, i) in seats"
            :key="i"
            class="seat seat-player"
            :class="{
              'seat-taken': seat.player,
              'seat-me': seat.isMe,
            }"
            :style="seatPosition(i, seats.length)"
            @tap="handleSeatTap(seat.seat_index)"
          >
            <text class="seat-index">{{ seat.seat_index + 1 }}</text>
            <text class="seat-name-small" v-if="seat.player">{{ seat.player.nickname || '?' }}</text>
          </view>
        </view>

        <view class="bottom-bar">
          <view v-if="isGod" style="display:flex;flex-direction:column;gap:16rpx;width:100%;">
            <view class="btn btn-primary" v-if="allSeated" @tap="handleStartGame" :class="{ 'btn-disabled': actionLoading }">
              <text class="btn-text">开始游戏 ({{ seatedCount }}/{{ seats.length }})</text>
            </view>
            <text class="hint-text">{{ seatedCount }}/{{ seats.length }} 人已入座</text>
            <view class="btn btn-secondary-sm" @tap="handleResetSeats">
              <text class="btn-text-sm">重新设置人数</text>
            </view>
          </view>
          <view v-else style="display:flex;flex-direction:column;gap:8rpx;align-items:center;">
            <text class="hint-text" v-if="!mySeat">点击空位入座</text>
            <text class="hint-text" v-else>已入座 {{ mySeat.seat_index + 1 }} 号，等待开始...</text>
            <text class="hint-text-sub">{{ seatedCount }}/{{ seats.length }} 人已入座</text>
          </view>
        </view>
      </template>
    </view>

    <!-- SETTING -->
    <view class="phase-container" v-else-if="phase === 'setting'">
      <view class="setting-form" v-if="isGod">
        <text class="phase-title">设置词语</text>
        <view class="form-row">
          <text class="form-label">词语字数</text>
          <input class="form-input" type="number" v-model="setupForm.wordLength" placeholder="如：2" />
        </view>
        <view class="form-row">
          <text class="form-label">词语 A（多数派）</text>
          <input class="form-input" v-model="setupForm.wordA" placeholder="多数派词语" />
        </view>
        <view class="form-row">
          <text class="form-label">词语 B（少数派）</text>
          <input class="form-input" v-model="setupForm.wordB" placeholder="少数派词语" />
        </view>
        <view class="form-row-group">
          <view class="form-col">
            <text class="form-label">多数派</text>
            <input class="form-input" type="number" v-model="setupForm.majorityCount" />
          </view>
          <view class="form-col">
            <text class="form-label">少数派</text>
            <input class="form-input" type="number" v-model="setupForm.minorityCount" />
          </view>
          <view class="form-col">
            <text class="form-label">Ghost</text>
            <input class="form-input" type="number" v-model="setupForm.ghostCount" />
          </view>
        </view>
        <view class="btn btn-primary" @tap="handleSetup" :class="{ 'btn-disabled': actionLoading }">
          <text class="btn-text">确认分配</text>
        </view>
      </view>
      <view class="center-msg" v-else>
        <text class="ghost-emoji-sm">🎭</text>
        <text class="waiting-text">等待上帝设置词语...</text>
      </view>
    </view>

    <!-- PLAYING -->
    <view class="phase-container" v-else-if="phase === 'playing'">
      <!-- Preview banner -->
      <view class="preview-banner" v-if="previewSeatIndex != null && previewPlayer">
        <text class="preview-label">👤 {{ (previewPlayer && previewPlayer.nickname) || '' }} 的视角</text>
        <view class="btn-preview-back" @tap="previewSeatIndex = null">
          <text class="btn-text-sm">返回上帝</text>
        </view>
      </view>

      <!-- Circle -->
      <view class="circle-layout circle-layout-sm" :style="circleContainerStyle">
        <view class="seat seat-god seat-god-sm" :class="{ 'seat-me': isGodMe && previewSeatIndex == null }"
          @tap="previewSeatIndex = null">
          <text class="seat-label">上帝</text>
          <text class="seat-name-sm" v-if="godPlayer">{{ godPlayer.nickname || '' }}</text>
          <text class="direction-indicator" v-if="speakOrderConfirmed">{{ speakDirection === 'cw' ? '↻' : '↺' }}</text>
        </view>
        <view
          v-for="(seat, i) in seats"
          :key="i"
          class="seat seat-player seat-player-sm"
          :class="{
            'seat-eliminated': seat.eliminated,
            'seat-me': previewSeatIndex != null ? seat.seat_index === previewSeatIndex : seat.isMe,
            'god-view-majority': godViewOn && seat.role === 'majority',
            'god-view-minority': godViewOn && seat.role === 'minority',
            'god-view-ghost': godViewOn && seat.role === 'ghost',
            'seat-speak-first': speakOrderConfirmed && speakSequence.length > 0 && seat.seat_index === speakSequence[0],
            'seat-speak-last': speakOrderConfirmed && speakSequence.length > 1 && seat.seat_index === speakSequence[speakSequence.length - 1],
          }"
          :style="seatPosition(i, seats.length)"
          @tap="isGod ? handlePreviewTap(seat.seat_index) : null"
        >
          <text class="seat-index">{{ seat.seat_index + 1 }}</text>
          <text class="seat-role-indicator" v-if="godViewOn && seat.role">
            {{ seat.role === 'majority' ? '多' : seat.role === 'minority' ? '少' : 'G' }}
          </text>
          <text class="seat-name-sm">{{ seat.player?.nickname || '' }}</text>
          <text class="vote-tag" v-if="speakOrderConfirmed && speakSequence.length > 1 && seat.seat_index === speakSequence[speakSequence.length - 1]">归票</text>
        </view>
      </view>

      <!-- Preview player's word -->
      <view class="my-word-bar" v-if="previewSeatIndex != null && previewPlayer">
        <text class="my-word-label">{{ (previewPlayer && previewPlayer.nickname) || '?' }}的词：</text>
        <text class="my-word" v-if="!previewPlayer || previewPlayer.role !== 'ghost'">{{ (previewPlayer && previewPlayer.word) || '?' }}</text>
        <text class="my-word ghost-word" v-else>{{ room.word_length || '?' }}个字</text>
      </view>
      <!-- My word (god has no word, show nothing; player sees own word) -->
      <view class="my-word-bar" v-else-if="myRole && previewSeatIndex == null">
        <text class="my-word-label">我的词语：</text>
        <text class="my-word" v-if="!myRole || myRole.role !== 'ghost'">{{ (myRole && myRole.word) || '' }}</text>
        <text class="my-word ghost-word" v-else>{{ (myRole && myRole.wordLength) || '?' }}个字</text>
      </view>

      <!-- God controls -->
      <view class="god-controls" v-if="isGod">
        <view class="god-toggle" @tap="handleToggleGodView">
          <text class="toggle-text">上帝视角 {{ godViewOn ? 'ON' : 'OFF' }}</text>
        </view>

        <view class="words-info" v-if="godViewOn && godWordsInfo">
          <text class="words-info-text">多数派：{{ godWordsInfo.wordA }}（{{ godWordsInfo.majority }}人）</text>
          <text class="words-info-text">少数派：{{ godWordsInfo.wordB }}（{{ godWordsInfo.minority }}人）</text>
          <text class="words-info-text">Ghost：无词（{{ godWordsInfo.ghost }}人）</text>
        </view>

        <!-- 票出玩家 (下拉框) -->
        <view class="eliminate-compact">
          <text class="section-label">票出玩家</text>
          <view class="eliminate-row-compact">
            <picker :value="eliminatePickerIdx" :range="aliveSeatsLabels" @change="(e: any) => eliminatePickerIdx = e.detail.value">
              <view class="picker-btn picker-btn-wide">
                <text class="picker-text">{{ aliveSeatsLabels[eliminatePickerIdx] || '选择玩家' }}</text>
              </view>
            </picker>
            <view class="btn-eliminate" :class="{ 'btn-disabled': actionLoading }" @tap="handleEliminateFromPicker">
              <text class="btn-text-sm">票出</text>
            </view>
          </view>
        </view>

        <!-- 公布结果 -->
        <view class="btn btn-reveal" :class="{ 'btn-disabled': actionLoading }" @tap="handleReveal">
          <text class="btn-text">🎉 公布结果</text>
        </view>
      </view>

      <!-- Player: 等待上帝操作 / 围观 -->
      <view class="center-msg" v-if="!isGod">
        <text class="spectator-badge" v-if="isSpectator">👁 围观中</text>
        <text class="waiting-text" v-else>等待上帝操作...</text>
      </view>

      <!-- Notepad -->
      <textarea
        class="notepad-input"
        v-model="noteContent"
        placeholder="笔记栏"
        placeholder-class="notepad-placeholder"
        :maxlength="500"
        :auto-height="false"
      />
    </view>

    <!-- FINISHED -->
    <view class="phase-container" v-else-if="phase === 'finished'">
      <text class="phase-title">游戏结束</text>

      <view class="words-info" v-if="godWordsInfo">
        <text class="words-info-text">多数派：{{ godWordsInfo.wordA }}（{{ godWordsInfo.majority }}人）</text>
        <text class="words-info-text">少数派：{{ godWordsInfo.wordB }}（{{ godWordsInfo.minority }}人）</text>
        <text class="words-info-text">Ghost：无词（{{ godWordsInfo.ghost }}人）</text>
      </view>

      <view class="circle-layout circle-layout-sm" :style="circleContainerStyle">
        <view class="seat seat-god seat-god-sm">
          <text class="seat-label">上帝</text>
          <text class="seat-name-sm" v-if="godPlayer">{{ godPlayer.nickname || '' }}</text>
        </view>
        <view
          v-for="(seat, i) in seats"
          :key="i"
          class="seat seat-player seat-player-sm seat-finished"
          :class="{
            'seat-eliminated': seat.eliminated,
            'god-view-majority': seat.role === 'majority',
            'god-view-minority': seat.role === 'minority',
            'god-view-ghost': seat.role === 'ghost',
          }"
          :style="seatPosition(i, seats.length)"
        >
          <text class="seat-index">{{ seat.seat_index + 1 }}</text>
          <text class="seat-nickname">{{ seat.player?.nickname || '' }}</text>
          <text class="seat-role-indicator" v-if="seat.role">
            {{ seat.role === 'majority' ? '多' : seat.role === 'minority' ? '少' : 'G' }}
          </text>
          <text class="seat-word-tag">{{ seat.word || (seat.role === 'ghost' ? '无词' : '?') }}</text>
        </view>
      </view>

      <view class="bottom-bar" v-if="isGod">
        <view class="btn btn-primary" @tap="handlePlayAgain" :class="{ 'btn-disabled': actionLoading }">
          <text class="btn-text">再来一局</text>
        </view>
      </view>

      <!-- Notepad -->
      <textarea
        class="notepad-input"
        v-model="noteContent"
        placeholder="笔记栏"
        placeholder-class="notepad-placeholder"
        :maxlength="500"
        :auto-height="false"
      />
    </view>
    </template>

    <!-- 发言顺序弹窗 -->
    <view class="modal-mask" v-if="showSpeakOrderModal" @tap.stop="() => {}">
      <view class="modal-content" @tap.stop="() => {}">
        <text class="modal-title">设置发言顺序</text>
        <view class="speak-modal-body">
          <view class="speak-row">
            <text class="form-label">首发言人</text>
            <picker :value="speakStartPickerIndex" :range="aliveSeatsLabels" @change="(e: any) => speakStartSeat = alivePlayerSeats[e.detail.value]?.seat_index ?? 0">
              <view class="picker-btn picker-btn-wide">
                <text class="picker-text">{{ speakStartLabel }}</text>
              </view>
            </picker>
          </view>
          <view class="direction-row">
            <view class="direction-btn" :class="{ 'direction-active': speakDirection === 'cw' }" @tap="speakDirection = 'cw'">
              <text class="direction-text">顺时针 ↻</text>
            </view>
            <view class="direction-btn" :class="{ 'direction-active': speakDirection === 'ccw' }" @tap="speakDirection = 'ccw'">
              <text class="direction-text">逆时针 ↺</text>
            </view>
          </view>
          <view class="speak-preview" v-if="speakSequence.length > 0">
            <text class="speak-preview-label">发言顺序：</text>
            <text class="speak-preview-text">{{ speakSequence.map(si => (si + 1) + '号').join(' → ') }}</text>
          </view>
        </view>
        <view class="modal-actions">
          <view class="btn btn-primary" @tap="confirmSpeakOrder">
            <text class="btn-text">确认</text>
          </view>
        </view>
      </view>
    </view>

  </view>
</template>

<script setup lang="ts">
import { ref, computed, onUnmounted, reactive } from 'vue'
import { onLoad, onUnload } from '@dcloudio/uni-app'
import {
  getRoom,
  takeSeat,
  startGame,
  setupWords,
  assignRoles,
  eliminateSeat,
  toggleGodView,
  reveal as revealApi,
  restartGame,
  initSeats,
  leaveRoom,
} from '../../api'
import { useSpeakOrder } from '../../composables/useSpeakOrder'
import { useRoomSocket } from '../../composables/useRoomSocket'

const roomCode = ref('')
const room = ref<any>(null)
const myUserId = ref('')
let pollTimer: ReturnType<typeof setInterval> | null = null
let wsHelper: ReturnType<typeof useRoomSocket> | null = null

const godViewOn = ref(false)
const onlineCount = ref(0)
const previewSeatIndex = ref<number | null>(null) // god previews a player's perspective
const noteContent = ref('')
const eliminatePickerIdx = ref(0)
const playerCount = ref('6')  // god sets this before init seats
const actionLoading = ref(false) // prevents double-clicks on async buttons

const setupForm = reactive({
  wordLength: '2',
  wordA: '',
  wordB: '',
  majorityCount: '3',
  minorityCount: '1',
  ghostCount: '1',
})

function calculateDefaultRoles(playerCount: number) {
  const majority = Math.ceil(playerCount / 2)
  const minority = Math.max(1, Math.ceil((playerCount - majority) / 2))
  const ghost = Math.max(1, playerCount - majority - minority)
  return { majority, minority, ghost }
}

onLoad((options: any) => {
  roomCode.value = options?.code || ''
  myUserId.value = uni.getStorageSync('userId') || ''
  if (roomCode.value) {
    fetchRoom()
    // WebSocket for real-time updates
    wsHelper = useRoomSocket(roomCode.value, applyRoomData)
    wsHelper.connect()
    // Fallback polling (slow) in case WS is disconnected
    pollTimer = setInterval(() => {
      if (!wsHelper || !wsHelper.connected.value) fetchRoom()
    }, 5000)
  }
})

onUnload(() => {
  if (pollTimer) clearInterval(pollTimer)
  wsHelper?.close()
  // Leave room if game hasn't started
  if (roomCode.value && room.value && ['waiting', 'seating'].includes(room.value.status)) {
    leaveRoom(roomCode.value).catch(() => {})
  }
})

onUnmounted(() => {
  if (pollTimer) clearInterval(pollTimer)
  wsHelper?.close()
})

function applyRoomData(data: any) {
  const r = data.room || data
  const seatsList = (data.seats || []).filter((s: any) => s.seat_index >= 0).map((s: any) => ({
    ...s,
    player: s.user_id ? { id: s.user_id, nickname: s.nickname, avatar: s.avatar_url } : null,
    eliminated: !!s.is_eliminated,
    role: s.role || null,
    word: s.word || null,
    wordLength: r.word_length,
  }))

  let god = null
  if (r.god_user_id) {
    const godSeat = (data.seats || []).find((s: any) => s.user_id === r.god_user_id)
    god = godSeat ? { id: r.god_user_id, nickname: godSeat.nickname, avatar: godSeat.avatar_url } : { id: r.god_user_id }
  }

  const myId = data.myUserId || myUserId.value
  const mySeatData = seatsList.find((s: any) => s.player?.id === myId)
  const me: any = { id: myId, isGod: r.god_user_id === myId }
  if (mySeatData) {
    me.role = mySeatData.role
    me.word = mySeatData.word
    me.wordLength = r.word_length
  }

  room.value = {
    ...r,
    seats: seatsList,
    god,
    godUserId: r.god_user_id,
    me,
  }

  if (data.myUserId) myUserId.value = data.myUserId
  godViewOn.value = !!r.god_view_on
  if (data.onlineCount != null) onlineCount.value = data.onlineCount

  // Auto-fill role counts when entering setting phase
  if (r.status === 'setting' && seatsList.length > 0) {
    const roles = calculateDefaultRoles(seatsList.length)
    setupForm.majorityCount = String(roles.majority)
    setupForm.minorityCount = String(roles.minority)
    setupForm.ghostCount = String(roles.ghost)
  }
}

async function fetchRoom() {
  try {
    const data = await getRoom(roomCode.value)
    applyRoomData(data)
  } catch {
    // silent
  }
}

// Computed
const phase = computed(() => room.value?.status || '')
const seats = computed(() => {
  if (!room.value?.seats) return []
  return room.value.seats.map((s: any) => ({
    ...s,
    isMe: s.player?.id === myUserId.value,
  }))
})
const godPlayer = computed(() => room.value?.god || null)
const isGodMe = computed(() => godPlayer.value?.id === myUserId.value)
const isGod = computed(() => isGodMe.value || room.value?.godUserId === myUserId.value || room.value?.me?.isGod)
const allSeated = computed(() => {
  if (!room.value?.seats || room.value.seats.length < 3) return false
  return room.value.seats.every((s: any) => s.player) && room.value.godUserId != null
})
const seatedCount = computed(() => {
  if (!room.value?.seats) return 0
  return room.value.seats.filter((s: any) => s.player).length
})
const myRole = computed(() => room.value?.me?.role ? room.value.me : null)
const mySeat = computed(() => seats.value.find((s: any) => s.isMe) || null)
const isSpectator = computed(() => {
  if (!room.value) return false
  if (isGod.value) return false
  if (['waiting', 'seating'].includes(room.value.status)) return false
  return !mySeat.value
})
const alivePlayerSeats = computed(() => seats.value.filter((s: any) => !s.eliminated))

// Speak order composable
const {
  speakStartSeat, speakDirection, speakOrderConfirmed, showSpeakOrderModal,
  speakSequence, speakStartPickerIndex, speakStartLabel,
  confirmSpeakOrder, resetSpeakOrder,
} = useSpeakOrder(alivePlayerSeats)

const previewPlayer = computed(() => {
  if (previewSeatIndex.value == null) return null
  const seat = seats.value.find((s: any) => s.seat_index === previewSeatIndex.value)
  if (!seat) return null
  return {
    nickname: seat.player?.nickname || '?',
    role: seat.role,
    word: seat.word,
  }
})

const aliveSeatsLabels = computed(() =>
  alivePlayerSeats.value.map((s: any) => `${s.seat_index + 1}号 ${s.player?.nickname || ''}`)
)

const godWordsInfo = computed(() => {
  if (!room.value) return null
  const r = room.value
  const wordA = r.word_a || r.wordA
  const wordB = r.word_b || r.wordB
  if (!wordA && !wordB) return null
  return {
    wordA: wordA || '?',
    wordB: wordB || '?',
    majority: r.majority_count || r.majorityCount || 0,
    minority: r.minority_count || r.minorityCount || 0,
    ghost: r.ghost_count || r.ghostCount || 0,
  }
})

const circleContainerStyle = computed(() => {
  const count = seats.value.length || 6
  const isFinished = phase.value === 'finished'
  const base = isFinished ? 380 : 300
  const step = isFinished ? 30 : 20
  const max = isFinished ? 700 : 600
  const size = Math.min(max, base + count * step)
  return { width: size + 'rpx', height: size + 'rpx' }
})

function seatPosition(index: number, total: number) {
  const angle = (360 / total) * index - 90
  const rad = (angle * Math.PI) / 180
  const radius = 42
  const x = 50 + radius * Math.cos(rad)
  const y = 50 + radius * Math.sin(rad)
  return { position: 'absolute', left: x + '%', top: y + '%', transform: 'translate(-50%, -50%)' }
}

// Handlers
function handlePreviewTap(seatIndex: number) {
  if (previewSeatIndex.value === seatIndex) {
    previewSeatIndex.value = null
  } else {
    previewSeatIndex.value = seatIndex
  }
}

async function handleSeatTap(seatIndex: number) {
  if (room.value?.status !== 'waiting' && room.value?.status !== 'seating') return
  try {
    await takeSeat(roomCode.value, seatIndex)
    await fetchRoom()
  } catch {}
}

async function handleResetSeats() {
  if (actionLoading.value) return
  actionLoading.value = true
  try {
    await restartGame(roomCode.value)
    await fetchRoom()
  } catch {} finally { actionLoading.value = false }
}

async function handleInitSeats() {
  if (actionLoading.value) return
  const count = parseInt(playerCount.value)
  if (!count || count < 3) {
    uni.showToast({ title: '至少需要3名玩家', icon: 'none' })
    return
  }
  actionLoading.value = true
  try {
    await initSeats(roomCode.value, count)
    await fetchRoom()
  } catch {} finally { actionLoading.value = false }
}

async function handleStartGame() {
  if (actionLoading.value) return
  actionLoading.value = true
  try {
    await startGame(roomCode.value)
    await fetchRoom()
  } catch {} finally { actionLoading.value = false }
}

async function handleSetup() {
  if (actionLoading.value) return
  actionLoading.value = true
  try {
    await setupWords(roomCode.value, {
      wordLength: parseInt(setupForm.wordLength) || undefined,
      wordA: setupForm.wordA,
      wordB: setupForm.wordB,
      majorityCount: parseInt(setupForm.majorityCount) || 3,
      minorityCount: parseInt(setupForm.minorityCount) || 1,
      ghostCount: parseInt(setupForm.ghostCount) || 1,
    })
    await assignRoles(roomCode.value)
    await fetchRoom()
  } catch {} finally { actionLoading.value = false }
}

async function handleEliminate(seatIndex: number) {
  if (actionLoading.value) return
  uni.showModal({
    title: '确认票出',
    content: `票出 ${seatIndex + 1} 号玩家？`,
    confirmText: '确认',
    cancelText: '取消',
    success: async (res) => {
      if (!res.confirm) return
      actionLoading.value = true
      try {
        const result = await eliminateSeat(roomCode.value, seatIndex)
        eliminatePickerIdx.value = 0
        await fetchRoom()
        // Use server response to decide — more reliable than polling state
        if (result.status === 'playing') {
          const firstAlive = alivePlayerSeats.value.length > 0
            ? alivePlayerSeats.value[0].seat_index : undefined
          resetSpeakOrder(firstAlive)
          showSpeakOrderModal.value = true
        }
      } catch {} finally { actionLoading.value = false }
    }
  })
}

function handleEliminateFromPicker() {
  const seat = alivePlayerSeats.value[eliminatePickerIdx.value]
  if (!seat) return
  handleEliminate(seat.seat_index)
}

async function handleToggleGodView() {
  if (actionLoading.value) return
  actionLoading.value = true
  try {
    await toggleGodView(roomCode.value)
    await fetchRoom()
  } catch {} finally { actionLoading.value = false }
}

async function handleReveal() {
  if (actionLoading.value) return
  actionLoading.value = true
  try {
    await revealApi(roomCode.value)
    await fetchRoom()
  } catch {} finally { actionLoading.value = false }
}

async function handlePlayAgain() {
  if (actionLoading.value) return
  actionLoading.value = true
  try {
    await restartGame(roomCode.value)
    await fetchRoom()
  } catch {} finally { actionLoading.value = false }
}
</script>

<style scoped>
.room-page {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background-color: var(--bg-dark);
  color: var(--text-primary);
  overflow: hidden;
  box-sizing: border-box;
  position: relative;
}

.online-badge {
  position: absolute;
  top: 16rpx;
  right: 24rpx;
  display: flex;
  align-items: center;
  gap: 8rpx;
  background: #0f346099;
  padding: 8rpx 20rpx;
  border-radius: 24rpx;
  z-index: 10;
}
.online-dot { font-size: 20rpx; color: var(--color-success); }
.online-text { font-size: 22rpx; color: var(--text-tertiary); }

.phase-container {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 20rpx 24rpx;
  overflow-y: auto;
}

.phase-title {
  font-size: 36rpx;
  font-weight: 700;
  margin-bottom: 24rpx;
}

.center-msg {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.loading-text, .waiting-text {
  font-size: 30rpx;
  color: var(--text-muted);
}
.spectator-badge {
  font-size: 32rpx;
  color: var(--text-dim);
  background: var(--bg-input);
  padding: 12rpx 32rpx;
  border-radius: 32rpx;
}

.ghost-emoji-sm { font-size: 80rpx; margin-bottom: 20rpx; }
.god-tap-hint {
  display: flex;
  justify-content: center;
  margin-top: 40rpx;
}
.seat-god-lg {
  width: 160rpx;
  height: 160rpx;
}
.seat-hint { font-size: 18rpx; color: var(--text-hint); }
.init-seats-form {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 24rpx;
  padding: 20rpx 0;
}
.btn-secondary-sm {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 64rpx;
  border-radius: 32rpx;
  border: 1rpx solid var(--text-ghost);
  background: transparent;
}
.btn-text-sm { font-size: 24rpx; color: var(--text-muted); }

/* Circle */
.circle-layout {
  position: relative;
  flex-shrink: 0;
  margin: 20rpx auto;
}
.circle-layout-sm { margin: 10rpx auto; }

/* Seats */
.seat {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border-radius: 16rpx;
  border: 2rpx solid var(--bg-input);
  background: var(--bg-card);
}
.seat-god {
  position: absolute;
  left: 50%; top: 50%;
  transform: translate(-50%, -50%);
  width: 100rpx; height: 100rpx;
  border-radius: 50%;
  border-color: #e9456066;
  z-index: 2;
}
.seat-god-sm { width: 72rpx; height: 72rpx; }
.seat-player { width: 90rpx; height: 90rpx; z-index: 1; }
.seat-player-sm { width: 72rpx; height: 72rpx; }
.seat-taken { border-color: var(--color-primary); }
.seat-me { border-color: var(--color-success); box-shadow: 0 0 12rpx #53d76966; }
.seat-eliminated { opacity: 0.3; border-color: #666; }
.seat-finished { width: 110rpx; height: 110rpx; }

.seat-index { font-size: 22rpx; font-weight: 700; color: var(--text-secondary); }
.seat-label { font-size: 22rpx; color: var(--text-muted); }
.seat-label-god { font-size: 20rpx; color: var(--text-muted); }
.seat-name { font-size: 18rpx; color: var(--text-tertiary); max-width: 80rpx; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.seat-name-god { font-size: 18rpx; color: var(--text-secondary); font-weight: 600; max-width: 80rpx; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.seat-name-small { font-size: 16rpx; color: var(--text-tertiary); max-width: 82rpx; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: center; }
.seat-name-sm { font-size: 14rpx; color: var(--text-tertiary); max-width: 68rpx; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.seat-nickname { font-size: 14rpx; color: #ccc; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.seat-avatar-wrap { width: 48rpx; height: 48rpx; border-radius: 50%; overflow: hidden; }
.seat-avatar { width: 48rpx; height: 48rpx; }
.seat-role-indicator { font-size: 18rpx; font-weight: 700; }
.god-view-majority .seat-role-indicator { color: var(--color-success); }
.god-view-minority .seat-role-indicator { color: var(--color-accent); }
.god-view-ghost .seat-role-indicator { color: var(--color-primary); }
.seat-word-tag { font-size: 16rpx; color: #fff; margin-top: 2rpx; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* My word */
.my-word-bar {
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg-card);
  padding: 16rpx 32rpx;
  border-radius: 16rpx;
  margin: 12rpx 0;
  flex-shrink: 0;
}
.my-word-label { font-size: 26rpx; color: var(--text-muted); }
.my-word { font-size: 32rpx; font-weight: 700; color: var(--color-success); }
.ghost-word { color: var(--color-primary); }

/* God controls */
.god-controls {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 16rpx;
  width: 100%;
  padding: 12rpx 0;
}

.god-toggle {
  background: var(--bg-input);
  padding: 12rpx 32rpx;
  border-radius: 24rpx;
  text-align: center;
}
.toggle-text { font-size: 24rpx; color: var(--color-accent); }

.speak-setup {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
  background: var(--bg-card);
  padding: 16rpx 20rpx;
  border-radius: 12rpx;
}
.speak-row {
  display: flex;
  align-items: center;
  gap: 12rpx;
}
.picker-btn {
  background: var(--bg-input);
  padding: 8rpx 20rpx;
  border-radius: 12rpx;
  min-width: 160rpx;
  text-align: center;
}
.picker-text { font-size: 24rpx; color: var(--text-primary); }
.direction-row {
  display: flex;
  gap: 16rpx;
}
.direction-btn {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12rpx 0;
  border-radius: 12rpx;
  border: 2rpx solid var(--bg-input);
  background: transparent;
}
.direction-btn.direction-active {
  border-color: var(--color-accent);
  background: var(--bg-input);
}
.direction-text { font-size: 24rpx; color: var(--text-secondary); }

.words-info {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  background: var(--bg-input);
  padding: 12rpx 24rpx;
  border-radius: 12rpx;
  margin: 8rpx 0;
}
.words-info-text { font-size: 22rpx; color: var(--text-secondary); }

.preview-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: var(--color-primary);
  padding: 12rpx 24rpx;
  border-radius: 12rpx;
  width: 100%;
  margin-bottom: 8rpx;
  box-sizing: border-box;
}
.preview-label { font-size: 26rpx; color: #fff; font-weight: 600; }
.btn-preview-back {
  background: var(--text-ghost);
  padding: 8rpx 20rpx;
  border-radius: 16rpx;
}
.btn-preview-back .btn-text-sm { color: #fff; }

.section-label { font-size: 24rpx; color: var(--text-dim); margin-top: 8rpx; }

.btn-reveal {
  background: var(--bg-card);
  border: 2rpx solid var(--color-success);
  border-radius: 44rpx;
  height: 88rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-top: 8rpx;
}

/* Setting form */
.setting-form {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 24rpx;
  padding: 20rpx 0;
}
.form-row { display: flex; flex-direction: column; gap: 8rpx; }
.form-label { font-size: 24rpx; color: var(--text-muted); }
.form-input { height: 80rpx; background: var(--bg-input); border-radius: 12rpx; padding: 0 24rpx; font-size: 30rpx; color: var(--text-primary); }
.form-row-group { display: flex; gap: 16rpx; }
.form-col { flex: 1; display: flex; flex-direction: column; gap: 8rpx; }

/* Buttons */
.btn {
  display: flex; align-items: center; justify-content: center;
  height: 88rpx; border-radius: 44rpx; width: 100%;
}
.btn-primary { background-color: var(--color-primary); }
.btn-text { font-size: 30rpx; font-weight: 600; color: var(--text-primary); }
.btn:active { opacity: 0.8; }
.btn-disabled { opacity: 0.5; pointer-events: none; }

/* Bottom bar */
.bottom-bar {
  flex-shrink: 0; width: 100%;
  padding: 20rpx 0;
  padding-bottom: env(safe-area-inset-bottom, 20rpx);
}
.hint-text { font-size: 28rpx; color: var(--text-dim); text-align: center; }
.hint-text-sub { font-size: 22rpx; color: var(--text-faint); text-align: center; }

.placeholder { color: var(--text-faint); }

/* Notepad */
.notepad-input {
  flex: 1;
  min-height: 120rpx;
  width: 100%;
  background: var(--bg-card);
  border-radius: 12rpx;
  padding: 12rpx 16rpx;
  font-size: 24rpx;
  color: var(--text-primary);
  box-sizing: border-box;
  margin-top: 12rpx;
}
.notepad-placeholder { color: var(--text-faint); }

/* Compact eliminate */
.eliminate-compact {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}
.eliminate-row-compact {
  display: flex;
  align-items: center;
  gap: 16rpx;
}
.picker-btn-wide {
  min-width: 260rpx;
}
.btn-eliminate {
  background: var(--color-primary);
  padding: 10rpx 28rpx;
  border-radius: 12rpx;
}
.btn-eliminate .btn-text-sm { color: #fff; font-weight: 600; }

/* Speak order modal */
.modal-mask {
  position: fixed;
  top: 0; left: 0; right: 0; bottom: 0;
  background: rgba(0, 0, 0, 0.6);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 999;
}
.modal-content {
  width: 580rpx;
  background: var(--bg-dark);
  border-radius: 24rpx;
  padding: 32rpx;
  display: flex;
  flex-direction: column;
  gap: 24rpx;
}
.modal-title {
  font-size: 32rpx;
  font-weight: 700;
  color: var(--text-primary);
  text-align: center;
}
.speak-modal-body {
  display: flex;
  flex-direction: column;
  gap: 20rpx;
}
.speak-preview {
  background: var(--bg-input);
  border-radius: 12rpx;
  padding: 16rpx;
}
.speak-preview-label { font-size: 22rpx; color: var(--text-muted); }
.speak-preview-text { font-size: 24rpx; color: var(--color-accent); margin-top: 8rpx; }
.modal-actions { margin-top: 8rpx; }

/* Direction indicator on god seat */
.direction-indicator {
  font-size: 32rpx;
  color: var(--color-accent);
  margin-top: 4rpx;
}

/* Speak order seat highlights */
.seat-speak-first {
  border: 3rpx solid var(--color-success) !important;
  box-shadow: 0 0 12rpx #53d76966;
}
.seat-speak-last {
  border: 3rpx solid var(--color-accent) !important;
  box-shadow: 0 0 12rpx #f5a62366;
}
.vote-tag {
  font-size: 18rpx;
  color: var(--color-accent);
  position: absolute;
  bottom: -28rpx;
  white-space: nowrap;
}
</style>

