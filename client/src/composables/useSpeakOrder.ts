import { ref, computed, type Ref, type ComputedRef } from 'vue'

export interface SpeakOrderState {
  speakStartSeat: Ref<number>
  speakDirection: Ref<'cw' | 'ccw'>
  speakOrderConfirmed: Ref<boolean>
  showSpeakOrderModal: Ref<boolean>
  speakSequence: ComputedRef<number[]>
  speakStartPickerIndex: ComputedRef<number>
  speakStartLabel: ComputedRef<string>
  confirmSpeakOrder: () => void
  resetSpeakOrder: (firstAliveSeatIndex?: number) => void
}

export function useSpeakOrder(
  alivePlayerSeats: ComputedRef<any[]>
): SpeakOrderState {
  const speakStartSeat = ref(0)
  const speakDirection = ref<'cw' | 'ccw'>('cw')
  const speakOrderConfirmed = ref(false)
  const showSpeakOrderModal = ref(false)

  const speakSequence = computed(() => {
    const alive = alivePlayerSeats.value
    if (alive.length === 0) return []
    const indices = alive.map((s: any) => s.seat_index).sort((a: number, b: number) => a - b)
    const startIdx = indices.indexOf(speakStartSeat.value)
    if (startIdx < 0) return indices
    if (speakDirection.value === 'cw') {
      return [...indices.slice(startIdx), ...indices.slice(0, startIdx)]
    } else {
      const reversed = [indices[startIdx]]
      for (let i = 1; i < indices.length; i++) {
        const idx = (startIdx - i + indices.length) % indices.length
        reversed.push(indices[idx])
      }
      return reversed
    }
  })

  const speakStartPickerIndex = computed(() => {
    const idx = alivePlayerSeats.value.findIndex((s: any) => s.seat_index === speakStartSeat.value)
    return idx >= 0 ? idx : 0
  })

  const speakStartLabel = computed(() => {
    const seat = alivePlayerSeats.value.find((s: any) => s.seat_index === speakStartSeat.value)
    return seat ? `${seat.seat_index + 1}号 ${seat.player?.nickname || ''}` : '选择'
  })

  function confirmSpeakOrder() {
    speakOrderConfirmed.value = true
    showSpeakOrderModal.value = false
  }

  function resetSpeakOrder(firstAliveSeatIndex?: number) {
    speakOrderConfirmed.value = false
    if (firstAliveSeatIndex !== undefined) {
      speakStartSeat.value = firstAliveSeatIndex
    }
  }

  return {
    speakStartSeat,
    speakDirection,
    speakOrderConfirmed,
    showSpeakOrderModal,
    speakSequence,
    speakStartPickerIndex,
    speakStartLabel,
    confirmSpeakOrder,
    resetSpeakOrder,
  }
}
