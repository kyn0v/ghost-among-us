<script setup lang="ts">
import { onLaunch, onShow, onHide } from '@dcloudio/uni-app'
import { login, isH5 } from './api'

onLaunch(async () => {
  // H5: wait for user to enter nickname on the index page
  if (isH5()) return
  try {
    await login()
  } catch (e) {
    console.warn('Auto login failed', e)
  }
})
onShow(() => {})
onHide(() => {})
</script>

<style>
page {
  /* Color palette */
  --bg-dark: #1a1a2e;
  --bg-card: #16213e;
  --bg-input: #0f3460;
  --color-primary: #e94560;
  --color-accent: #f5a623;
  --color-success: #53d769;
  --text-primary: #ffffff;
  --text-secondary: #ffffffcc;
  --text-tertiary: #ffffffaa;
  --text-muted: #ffffff88;
  --text-dim: #ffffff66;
  --text-hint: #ffffff55;
  --text-faint: #ffffff44;
  --text-ghost: #ffffff33;

  background-color: var(--bg-dark);
  color: var(--text-primary);
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  height: 100%;
  overflow: hidden;
}
</style>
