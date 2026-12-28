import type { FormEvent } from 'react'

export function formEvent(): FormEvent<HTMLFormElement> {
  const nativeEvent = new Event('submit', { cancelable: true })
  const form = document.createElement('form')
  return {
    nativeEvent,
    currentTarget: form,
    target: form,
    bubbles: nativeEvent.bubbles,
    cancelable: nativeEvent.cancelable,
    defaultPrevented: nativeEvent.defaultPrevented,
    eventPhase: nativeEvent.eventPhase,
    isTrusted: nativeEvent.isTrusted,
    preventDefault: () => undefined,
    isDefaultPrevented: () => nativeEvent.defaultPrevented,
    stopPropagation: () => undefined,
    isPropagationStopped: () => false,
    persist: () => undefined,
    timeStamp: nativeEvent.timeStamp,
    type: nativeEvent.type,
  }
}
