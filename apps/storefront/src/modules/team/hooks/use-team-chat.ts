import { OFFLINE_ERROR } from "@lib/constants"
import { answerShop, listOrderTeams } from "@lib/data/team"
import { TeamAnswer, TeamConversation } from "@lib/util/team"
import { useCallback, useEffect, useRef, useState } from "react"

const REFRESH_MS = 30_000

type Mode = "message" | "changes" | "approval"

export type TeamChat = ReturnType<typeof useTeamChat>

/**
 * A team's conversation with the shop. Kept outside the pop-up that shows it,
 * so that closing it loses nothing that was typed, and its button stays up to
 * date.
 */
export function useTeamChat(
  id: string,
  orderId: string,
  loaded: TeamConversation
) {
  const [conversation, setConversation] = useState(loaded)
  const [mode, setMode] = useState<Mode>("message")
  const [text, setText] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()
  const isPending = useRef(false)
  const answers = useRef(0)

  // Not router.refresh(): without a connection that reloads the whole page, and
  // what was typed is lost.
  const refresh = useCallback(async () => {
    if (document.visibilityState !== "visible" || isPending.current) return
    const before = answers.current
    const teams = await listOrderTeams(orderId).catch(() => undefined)
    const team = teams?.find((team) => team.id === id)
    // An answer sent meanwhile knows more than this.
    if (team && before === answers.current) {
      setConversation(team.conversation)
    }
  }, [id, orderId])

  useEffect(() => {
    if (conversation.closed) return
    const timer = setInterval(refresh, REFRESH_MS)
    document.addEventListener("visibilitychange", refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", refresh)
    }
  }, [conversation.closed, refresh])

  // An answer is about the version that was on the page when it was started, so
  // a newer one starts over. What was typed stays.
  useEffect(() => setMode("message"), [conversation.latest_version])

  const send = async (answer: TeamAnswer) => {
    if (isPending.current) return
    isPending.current = true
    answers.current += 1
    setPending(true)
    setError(undefined)
    const result = await answerShop(id, answer).catch(() => ({
      error: OFFLINE_ERROR,
      conversation: undefined,
    }))
    isPending.current = false
    setPending(false)
    if (!result.conversation) {
      setError(result.error)
      // There may be a newer design, or the shop may have closed this.
      refresh()
      return
    }
    setConversation(result.conversation)
    setMode("message")
    if (answer.kind !== "approval") setText("")
  }

  const open = (next: Mode) => {
    setError(undefined)
    setMode(next)
  }

  return { conversation, mode, text, setText, pending, error, send, open }
}
