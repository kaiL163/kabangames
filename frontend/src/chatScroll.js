import {useLayoutEffect, useRef} from 'react'

// Keeps a chat list scrolled to the newest message. It follows new messages while the reader is at the
// bottom, and jumps down whenever `sent` changes (pass a counter bumped after the reader sends a message).
export function useChatScroll(lastId, sent = 0) {
  const ref = useRef(null)
  const pinned = useRef(true)
  const down = () => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight
  }
  useLayoutEffect(() => {
    if (pinned.current) down()
  }, [lastId])
  useLayoutEffect(() => {
    if (!sent) return
    pinned.current = true
    down()
  }, [sent])
  const onScroll = event => {
    const list = event.currentTarget
    pinned.current = list.scrollHeight - list.scrollTop - list.clientHeight < 32
  }
  return {ref, onScroll}
}
