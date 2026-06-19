<template>
  <view class="home">
    <!-- Hero -->
    <view class="hero">
      <text class="ghost-emoji">👻</text>
      <text class="title">Ghost Among Us</text>
    </view>

    <!-- Nickname input -->
    <view class="nickname-bar">
      <text class="nickname-label">昵称</text>
      <input
        class="nickname-input"
        v-model="nickname"
        placeholder="输入你的昵称"
        placeholder-class="placeholder"
        maxlength="8"
      />
    </view>

    <!-- Actions -->
    <view class="actions">
      <view class="btn btn-primary" :class="{ 'btn-disabled': loading }" @tap="handleJoin">
        <text class="btn-text">{{ loading ? '请稍候...' : '加入游戏' }}</text>
      </view>
      <view class="btn btn-test" v-if="nickname.trim() === '测试'" :class="{ 'btn-disabled': loading }" @tap="handleTest">
        <text class="btn-text">🧪 测试模式</text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { createTestRoom, joinRoom, getMe, login, loginWeb, updateMe, isH5 } from '../../api'

const nickname = ref(uni.getStorageSync('nickname') || '')
const loading = ref(false)
let navigating = false

// Pre-login in background so the token is ready when user taps join
const ensureToken = async () => {
  if (isH5()) return // H5: login happens when user taps join
  const token = uni.getStorageSync('token')
  if (!token) {
    await login()
    return
  }
  try {
    const me = await getMe()
    if (me?.user?.nickname) nickname.value = me.user.nickname
  } catch {
    await login()
  }
}

onShow(() => {
  navigating = false // reset on return to this page
  ensureToken() // fire-and-forget
})

const ensureNickname = async () => {
  const name = nickname.value.trim()
  if (!name) {
    uni.showToast({ title: '请输入昵称', icon: 'none' })
    return false
  }
  uni.setStorageSync('nickname', name)
  return true
}

// Ensure we have a valid token — handles both H5 and mini-program
const ensureLoggedIn = async () => {
  const name = nickname.value.trim()
  if (isH5()) {
    if (!uni.getStorageSync('token')) {
      await loginWeb(name)
    } else {
      // Update nickname if changed
      try { await updateMe({ nickname: name }) } catch {}
    }
  } else {
    if (!uni.getStorageSync('token')) await login()
    try { await updateMe({ nickname: name }) } catch {}
  }
}

const handleJoin = async () => {
  if (loading.value || navigating) return
  if (!(await ensureNickname())) return
  loading.value = true
  try {
    await ensureLoggedIn()
    uni.showLoading({ title: '加入中...' })
    const data = await joinRoom('default')
    uni.hideLoading()
    const code = data.room?.code || data.roomCode || 'default'
    navigating = true
    uni.navigateTo({ url: `/pages/room/room?code=${code}` })
  } catch (e: any) {
    uni.hideLoading()
    uni.showToast({ title: e?.message || '加入失败', icon: 'none' })
  } finally {
    loading.value = false
  }
}

const handleTest = async () => {
  if (loading.value || navigating) return
  if (!(await ensureNickname())) return
  loading.value = true
  try {
    await ensureLoggedIn()
    uni.showLoading({ title: '创建测试房间...' })
    const data = await createTestRoom()
    uni.hideLoading()
    const code = data.room?.code || data.code
    navigating = true
    uni.navigateTo({ url: `/pages/room/room?code=${code}` })
  } catch {
    uni.hideLoading()
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.home {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100vh;
  background-color: var(--bg-dark);
  padding: 40rpx;
  box-sizing: border-box;
}

.hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-bottom: 60rpx;
}

.ghost-emoji {
  font-size: 120rpx;
  animation: pulse 2s ease-in-out infinite;
}

@keyframes pulse {
  0%, 100% { transform: scale(1); opacity: 1; }
  50% { transform: scale(1.15); opacity: 0.8; }
}

.title {
  font-size: 48rpx;
  font-weight: 700;
  color: var(--text-primary);
  margin-top: 16rpx;
}

.nickname-bar {
  display: flex;
  align-items: center;
  gap: 16rpx;
  width: 100%;
  max-width: 560rpx;
  margin-bottom: 60rpx;
}

.nickname-label {
  font-size: 28rpx;
  color: var(--text-tertiary);
  flex-shrink: 0;
}

.nickname-input {
  flex: 1;
  height: 80rpx;
  background: var(--bg-input);
  border-radius: 16rpx;
  padding: 0 24rpx;
  font-size: 32rpx;
  color: var(--text-primary);
  text-align: center;
}

.actions {
  display: flex;
  flex-direction: column;
  gap: 32rpx;
  width: 100%;
  max-width: 560rpx;
}

.btn {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 96rpx;
  border-radius: 48rpx;
}

.btn-primary {
  background-color: var(--color-primary);
}

.btn-test {
  background-color: transparent;
  border: 2rpx solid var(--text-faint);
}

.btn-text {
  font-size: 32rpx;
  font-weight: 600;
  color: var(--text-primary);
}

.btn:active { opacity: 0.8; }
.btn-disabled { opacity: 0.5; pointer-events: none; }

.placeholder { color: var(--text-hint); }
</style>
