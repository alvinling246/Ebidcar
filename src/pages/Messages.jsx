import { useEffect, useMemo, useRef, useState } from "react"
import { isPublishedListing } from "../../shared/listingReviews.js"
import { Link, useLocation, useNavigate, useParams } from "react-router"
import {
  Send,
  Flag,
  Lock,
  ShieldCheck,
  MessageSquare,
  ChevronLeft,
} from "lucide-react"
import { useI18n } from "../i18n/LanguageProvider.jsx"
import { useApp } from "../hooks/useApp.js"
import { maskName } from "../utils/auction.js"
import { Card, Countdown, Page, Title, btn, cx } from "../components/ui.jsx"
import { Modal, fmtTime } from "../components/trust.jsx"
import { PaginatedList } from "../components/PaginatedList.jsx"
import { REPORT_REASONS, WARNING } from "../../shared/chat.js"
import { img, rm, getSeller } from "../data/demo.js"
const QUICK = [
  "Is the car still available?",
  "Can I arrange an inspection?",
  "Is the service history complete?",
  "Any accident or flood history?",
]

export default function Messages() {
  const { t: tr, locale } = useI18n()
  const { tid } = useParams()
  const { state } = useLocation()
  const { threads, role, cars, ME, unreadFor, listingsLoading } = useApp()
  const active = threads[tid]
  const as = active
    ? active.buyer === ME
      ? "buyer"
      : "seller"
    : role === "seller"
      ? "seller"
      : "buyer"
  const list = Object.values(threads)
    .filter((thread) =>
      as === "seller" ? thread.sellerId === ME : thread.buyer === ME,
    )
    .sort((a, b) => b.msgs.at(-1).at - a.msgs.at(-1).at)
  return (
    <Page wide>
      <Title
        title={tr("Messages")}
        sub={tr(
          as === "seller"
            ? "Private conversations with buyers about your listings."
            : "Private conversations with sellers. Phone numbers stay hidden until you both agree to share them.",
        )}
        right={
          unreadFor(as) > 0 && (
            <span className="rounded-full bg-hot-50 px-3 py-1.5 text-sm font-bold text-hot">
              {unreadFor(as)}
              {tr(" unread")}
            </span>
          )
        }
      />
      <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
        <div className={cx(tid && "hidden lg:block")}>
          {list.length ? (
            <PaginatedList
              key={as}
              items={list}
              label={tr("Conversation pages")}
              initialItemIndex={list.findIndex(
                (thread) => thread.id === (tid ?? state?.threadId),
              )}
            >
              {(pageThreads) => (
                <ul className="space-y-2.5">
                  {pageThreads.map((thread) => {
                    const car =
                      cars.find((c) => c.id === thread.carId) ?? thread.car
                    const last = thread.msgs.at(-1),
                      unread = thread.unread[as]
                    return (
                      <li key={thread.id}>
                        <Link
                          to={`/messages/${thread.id}`}
                          className={cx(
                            "flex items-center gap-3 rounded-2xl border bg-white p-3.5 hover:border-navy",
                            tid === thread.id
                              ? "border-navy bg-navy-50/60"
                              : "border-line",
                          )}
                        >
                          <img
                            src={img(car.photos[0], 160, 120)}
                            alt=""
                            className="h-14 w-[72px] shrink-0 rounded-xl object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <p
                                className={cx(
                                  "truncate text-sm font-bold",
                                  unread && "font-extrabold",
                                )}
                              >
                                {as === "seller"
                                  ? maskName(thread.buyer, ME).replace(
                                      "You",
                                      tr("Buyer"),
                                    )
                                  : getSeller(car).name}
                              </p>
                              <span className="shrink-0 text-[11px] text-slate2">
                                {fmtTime(last.at, locale)}
                              </span>
                            </div>
                            <p className="truncate text-xs text-slate2">
                              {car.year} {car.brand} {car.model}
                            </p>
                            <p
                              className={cx(
                                "truncate text-[13px]",
                                unread
                                  ? "font-semibold text-ink"
                                  : "text-slate2",
                              )}
                            >
                              {last.from === "system"
                                ? tr("Conversation started")
                                : last.text}
                            </p>
                          </div>
                          {unread > 0 && (
                            <span className="grid h-5 min-w-5 place-items-center rounded-full bg-hot px-1.5 text-[11px] font-bold text-white">
                              {unread}
                            </span>
                          )}
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              )}
            </PaginatedList>
          ) : (
            <Card className="py-14 text-center text-slate2">
              <MessageSquare className="mx-auto mb-3" />
              <p>
                {tr(
                  listingsLoading
                    ? "Loading messages"
                    : "No conversations yet.",
                )}
              </p>
              {as === "buyer" && (
                <Link to="/browse" className={cx(btn.primary, "mt-5")}>
                  {tr("Browse cars")}
                </Link>
              )}
            </Card>
          )}
        </div>
        <div className={cx(!tid && "hidden lg:block")}>
          {active ? (
            <Chat key={active.id} thread={active} as={as} />
          ) : (
            <Card className="grid min-h-[420px] place-items-center text-center text-slate2">
              <div>
                <MessageSquare size={32} className="mx-auto mb-3 text-navy" />
                <p className="font-semibold text-ink">
                  {tr(
                    tid ? "Conversation unavailable" : "Select a conversation",
                  )}
                </p>
                <Link to="/messages" className={cx(btn.ghost, "mt-3")}>
                  {tr("Back to inbox")}
                </Link>
              </div>
            </Card>
          )}
        </div>
      </div>
    </Page>
  )
}
function Chat({ thread, as }) {
  const { t: tr } = useI18n()
  const {
    cars,
    rooms,
    ME,
    sendMessage,
    reportMessage,
    contactUnlocked,
    chatLocked,
    chatLockUntil,
    now,
    orders,
  } = useApp()
  const navigate = useNavigate()
  const listing = cars.find(
      (car) => car.id === thread.carId && isPublishedListing(car),
    ),
    car = listing ?? thread.car
  const room = rooms[car.id],
    seller = getSeller(car)
  const [text, setText] = useState("")
  const [sending, setSending] = useState(false)
  const [error, setError] = useState("")
  const [note, setNote] = useState("")
  const [report, setReport] = useState(null)
  const [reporting, setReporting] = useState(false)
  const [reportError, setReportError] = useState("")
  const [reason, setReason] = useState(REPORT_REASONS[0])
  const [historyVersion, setHistoryVersion] = useState(0)
  const pending = useRef(null)
  const newestFirst = useMemo(
    () => thread.msgs.slice().reverse(),
    [thread.msgs],
  )
  const unlocked = contactUnlocked(car.id, thread.buyer)
  const themName =
    as === "buyer"
      ? seller.name
      : maskName(thread.buyer, ME).replace("You", tr("Buyer"))
  const send = async (value = text) => {
    const message = value.trim()
    if (!message || sending || chatLocked) return
    if (pending.current?.text !== message)
      pending.current = { text: message, id: crypto.randomUUID() }
    setSending(true)
    setError("")
    setNote("")
    try {
      const result = await sendMessage(thread.id, message, pending.current.id)
      if (result.ok) {
        setText("")
        pending.current = null
        setHistoryVersion((version) => version + 1)
        if (result.flagged)
          setNote("Sent. Please keep the conversation on Ebidcar.")
      } else
        setError(
          tr("Message not sent") + ": " + tr(result.label) + ". " + tr(WARNING),
        )
    } catch (failure) {
      setError(failure.message)
    } finally {
      setSending(false)
    }
  }
  return (
    <Card className="flex h-[min(720px,calc(100vh-180px))] min-h-[520px] flex-col !p-0 overflow-hidden">
      <div className="border-b border-line p-4">
        <div className="flex items-center gap-3">
          <button
            onClick={() =>
              navigate("/messages", { state: { threadId: thread.id } })
            }
            aria-label={tr("Back to inbox")}
            className="grid h-9 w-9 place-items-center rounded-full hover:bg-canvas lg:hidden"
          >
            <ChevronLeft size={20} />
          </button>
          <span className="grid h-10 w-10 place-items-center rounded-full bg-navy text-white">
            {themName[0]?.toUpperCase()}
          </span>
          <p className="truncate font-bold">{themName}</p>
        </div>
        <Link
          to={
            listing
              ? as === "seller"
                ? `/seller/manage/${car.id}`
                : `/car/${car.id}`
              : "/messages"
          }
          className="mt-3 flex items-center gap-3 rounded-2xl bg-canvas p-2.5"
        >
          <img
            src={img(car.photos[0], 200, 140)}
            alt=""
            className="h-14 w-20 rounded-xl object-cover"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold">
              {car.year} {car.brand} {car.model} {car.variant}
            </p>
            <p className="text-xs text-slate2">
              {tr("Asking ")}
              {rm(car.price)}
            </p>
          </div>
          {!room || room.ended ? (
            <span className="text-xs text-slate2">{tr("Ended")}</span>
          ) : (
            <Countdown endsAt={room.endsAt} />
          )}
        </Link>
      </div>
      <p
        className={cx(
          "flex gap-2.5 px-4 py-2.5 text-[13px]",
          unlocked ? "bg-fair-50 text-fair" : "bg-navy-50 text-navy",
        )}
      >
        {unlocked ? (
          <ShieldCheck size={17} className="shrink-0" />
        ) : (
          <Lock size={17} className="shrink-0" />
        )}
        {tr(
          unlocked
            ? "Deposit paid and both sides agreed to share contact details. You may now exchange them in this chat."
            : "Keep the conversation on Ebidcar. Phone numbers, emails and external links unlock after the deposit is paid and both sides consent.",
        )}
      </p>
      <div className="flex min-h-0 flex-1 flex-col [&>nav]:shrink-0 [&>nav]:px-3 [&>nav]:pb-2">
        <PaginatedList
          key={historyVersion}
          items={newestFirst}
          label={tr("Chat history pages")}
        >
          {(messages, page) => (
            <ChatHistory
              messages={messages}
              page={page}
              as={as}
              threadId={thread.id}
              unread={thread.unread[as]}
              empty={thread.msgs.length === 1}
              onReadError={setError}
              onReport={(id) => {
                setReport(id)
                setReason(REPORT_REASONS[0])
                setReportError("")
              }}
            />
          )}
        </PaginatedList>
      </div>
      <div className="border-t border-line p-4">
        {error && (
          <p
            role="alert"
            className="mb-3 rounded-xl bg-danger-50 p-3 text-sm text-danger"
          >
            {tr(error)}
          </p>
        )}
        {note && (
          <p role="status" className="mb-3 text-sm text-hot">
            {tr(note)}
          </p>
        )}
        {!listing ? (
          <p className="text-sm text-slate2">
            {tr("This listing is no longer available for messaging.")}
          </p>
        ) : chatLocked ? (
          <p
            role="status"
            className="rounded-xl bg-danger-50 p-3 text-sm text-danger"
          >
            {tr("Chat paused for ")}
            {Math.max(0, Math.ceil((chatLockUntil - now) / 1000))}
            {tr("s")}
          </p>
        ) : (
          <>
            {thread.msgs.length < 4 && !text && (
              <div className="mb-3 flex flex-wrap gap-2">
                {QUICK.map((question) => (
                  <button
                    key={question}
                    disabled={sending}
                    onClick={() => send(tr(question))}
                    className="rounded-full border border-line px-3 py-1.5 text-[13px] disabled:opacity-50"
                  >
                    {tr(question)}
                  </button>
                ))}
              </div>
            )}
            <form
              className="flex gap-2"
              onSubmit={(event) => {
                event.preventDefault()
                void send()
              }}
            >
              <input
                value={text}
                onChange={(event) => setText(event.target.value)}
                disabled={sending}
                maxLength={2000}
                placeholder={tr("Write a message")}
                aria-label={tr("Message")}
                className="h-12 min-w-0 flex-1 rounded-xl border border-line bg-white px-4 text-[15px]"
              />
              <button
                disabled={!text.trim() || sending}
                className={cx(btn.primary, "!px-5")}
              >
                <Send size={16} />
                <span className="hidden sm:inline">
                  {tr(sending ? "Sending..." : "Send")}
                </span>
              </button>
            </form>
          </>
        )}
        {orders[car.id]?.status === "paid" && (
          <Link
            to={`/transaction/${car.id}`}
            className="mt-3 inline-block text-xs font-semibold text-navy hover:underline"
          >
            {tr("Transaction progress")}
          </Link>
        )}
      </div>
      {report && (
        <Modal
          onClose={() => {
            if (!reporting) setReport(null)
          }}
        >
          <h2 className="text-xl font-extrabold">
            {tr("Report this message")}
          </h2>
          <p className="mt-1 text-sm text-slate2">
            {tr(
              "Tell us what is wrong. Our team reviews every report, and the other person is not told who reported.",
            )}
          </p>
          <div className="mt-4 space-y-2">
            {REPORT_REASONS.map((item) => (
              <label
                key={item}
                className="flex items-center gap-3 rounded-xl border border-line px-4 py-3 text-sm"
              >
                <input
                  type="radio"
                  name="reason"
                  checked={reason === item}
                  disabled={reporting}
                  onChange={() => setReason(item)}
                />
                {tr(item)}
              </label>
            ))}
          </div>
          {reportError && (
            <p role="alert" className="mt-3 text-sm text-danger">
              {tr(reportError)}
            </p>
          )}
          <div className="mt-5 flex justify-end gap-2">
            <button
              disabled={reporting}
              onClick={() => setReport(null)}
              className={btn.ghost}
            >
              {tr("Cancel")}
            </button>
            <button
              disabled={reporting}
              onClick={async () => {
                setReporting(true)
                try {
                  await reportMessage(thread.id, report, reason)
                  setReport(null)
                } catch (failure) {
                  setReportError(failure.message)
                } finally {
                  setReporting(false)
                }
              }}
              className={btn.danger}
            >
              {tr(reporting ? "Submitting..." : "Submit report")}
            </button>
          </div>
        </Modal>
      )}
    </Card>
  )
}

function ChatHistory({
  messages,
  page,
  as,
  threadId,
  unread,
  empty,
  onReadError,
  onReport,
}) {
  const { t: tr, locale } = useI18n()
  const { markRead } = useApp()
  const log = useRef(null)
  const reading = useRef(null)
  const readThrough = page === 1 ? messages[0]?.sequence : null
  useEffect(() => {
    if (readThrough == null) return
    const readVisible = () => {
      if (
        document.visibilityState !== "visible" ||
        !unread ||
        reading.current === readThrough
      )
        return
      reading.current = readThrough
      void markRead(threadId, readThrough).catch((failure) => {
        if (reading.current === readThrough) reading.current = null
        onReadError(failure.message)
      })
    }
    readVisible()
    document.addEventListener("visibilitychange", readVisible)
    window.addEventListener("focus", readVisible)
    return () => {
      document.removeEventListener("visibilitychange", readVisible)
      window.removeEventListener("focus", readVisible)
    }
  }, [threadId, unread, readThrough, markRead, onReadError])
  useEffect(() => {
    const pane = log.current
    pane.scrollTop = page === 1 ? pane.scrollHeight : 0
  }, [page, readThrough])
  return (
    <div
      ref={log}
      className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-canvas/60 p-4"
      role="log"
      aria-label={tr("Messages")}
      aria-live="polite"
    >
      {empty && (
        <p className="py-10 text-center text-sm text-slate2">
          {tr("No messages yet. Say hello and ask about the car.")}
        </p>
      )}
      {messages
        .slice()
        .reverse()
        .map((message) =>
          message.from === "system" ? (
            <p key={message.id} className="text-center text-xs text-slate2">
              {tr("Conversation started")} - {fmtTime(message.at, locale)}
            </p>
          ) : (
            <div
              key={message.id}
              className={cx(
                "group flex",
                message.from === as ? "justify-end" : "justify-start",
              )}
            >
              <div className="max-w-[82%]">
                <p
                  className={cx(
                    "whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-[15px]",
                    message.from === as
                      ? "rounded-br-md bg-navy text-white"
                      : "rounded-bl-md border border-line bg-white",
                  )}
                >
                  {message.text}
                </p>
                <div className="mt-1 flex items-center gap-2 text-[11px] text-slate2">
                  <span>{fmtTime(message.at, locale)}</span>
                  {message.flag && (
                    <span className="text-hot">{tr("Flagged")}</span>
                  )}
                  {message.reported && (
                    <span className="text-danger">{tr("Reported")}</span>
                  )}
                  {message.from !== as && !message.reported && (
                    <button
                      onClick={() => onReport(message.id)}
                      className="inline-flex items-center gap-1 hover:text-danger"
                    >
                      <Flag size={12} />
                      {tr("Report")}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ),
        )}
    </div>
  )
}
