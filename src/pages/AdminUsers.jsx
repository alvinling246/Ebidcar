import { useCallback, useEffect, useRef, useState } from "react"
import { Search } from "lucide-react"
import { PaginatedList } from "../components/PaginatedList.jsx"
import { Card, Page, Title, btn, cx } from "../components/ui.jsx"
import { fmtEnd } from "../components/trust.jsx"
import { useI18n } from "../i18n/LanguageProvider.jsx"
import { getAdminUsers, updateAdminUserStatus } from "../services/api.js"

function useAdminAccounts() {
  const [data, setData] = useState(null)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(true)
  const request = useRef(null)
  const refresh = useCallback(async () => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setLoading(true)
    setError("")
    try {
      const next = await getAdminUsers({
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(15000),
        ]),
      })
      if (!controller.signal.aborted) setData(next)
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure.message)
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }, [])
  useEffect(() => {
    void refresh()
    return () => request.current?.abort()
  }, [refresh])
  return { data, setData, error, loading, refresh }
}

function accountRole(account) {
  if (account.role === "admin") return "Admin"
  return account.sellerApproved || account.role === "seller"
    ? "Seller"
    : "Buyer"
}

export default function AdminUsers() {
  const { t, locale } = useI18n()
  const { data, setData, error, loading, refresh } = useAdminAccounts()
  const [query, setQuery] = useState("")
  const [role, setRole] = useState("All")
  const [status, setStatus] = useState("All")
  const [target, setTarget] = useState(null)
  const [notice, setNotice] = useState("")
  const search = query.trim().toLowerCase()
  const accounts = (data?.users ?? []).filter(
    (account) =>
      (role === "All" || accountRole(account) === role) &&
      (status === "All" ||
        Boolean(account.suspension) === (status === "Suspended")) &&
      `${account.name} ${account.email}`.toLowerCase().includes(search),
  )

  return (
    <Page wide>
      <Title
        title={t("User management")}
        sub={t(
          "Review registered accounts and manage marketplace suspensions.",
        )}
        right={
          <button
            type="button"
            className={btn.ghost}
            disabled={loading}
            onClick={refresh}
          >
            {t("Refresh")}
          </button>
        }
      />
      {error && (
        <p role="alert" className="mb-4 text-danger">
          {t(error)}
        </p>
      )}
      {notice && (
        <p role="status" className="mb-4 text-fair">
          {t(notice)}
        </p>
      )}
      {loading && !data && (
        <Card>
          <p role="status">{t("Loading accounts…")}</p>
        </Card>
      )}
      {data && (
        <>
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <label className="min-w-48 flex-1 sm:max-w-sm">
              <span className="mb-1 block text-sm font-semibold">
                {t("Search name or email")}
              </span>
              <span className="relative block">
                <Search
                  size={16}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate2"
                />
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  className="h-11 w-full rounded-xl border border-line bg-white pl-10 pr-3 text-sm"
                />
              </span>
            </label>
            <Filter
              label="Role"
              value={role}
              options={["All", "Buyer", "Seller", "Admin"]}
              onChange={setRole}
            />
            <Filter
              label="Account status"
              value={status}
              options={["All", "Active", "Suspended"]}
              onChange={setStatus}
            />
          </div>
          <PaginatedList
            key={JSON.stringify([search, role, status])}
            items={accounts}
            label={t("User accounts pages")}
          >
            {(pageAccounts) => (
              <div className="overflow-x-auto rounded-2xl border border-line bg-white">
                <table
                  className="w-full min-w-[680px] text-left text-sm"
                  aria-label={t("Users")}
                >
                  <thead className="bg-canvas text-xs uppercase tracking-wide text-slate2">
                    <tr>
                      <th scope="col" className="p-4">
                        {t("Account")}
                      </th>
                      <th scope="col" className="px-4">
                        {t("Role")}
                      </th>
                      <th scope="col" className="px-4">
                        {t("Joined")}
                      </th>
                      <th scope="col" className="px-4">
                        {t("Account status")}
                      </th>
                      <th scope="col" className="px-4 text-right">
                        {t("Actions")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageAccounts.map((account) => (
                      <AccountRow
                        key={account.id}
                        account={account}
                        locale={locale}
                        loading={loading}
                        onSelect={() => {
                          setNotice("")
                          setTarget(account)
                        }}
                      />
                    ))}
                    {pageAccounts.length === 0 && (
                      <tr>
                        <td colSpan={5} className="p-8 text-center text-slate2">
                          {t("No accounts match your filters.")}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </PaginatedList>
          <section className="mt-8" aria-labelledby="account-decision-history">
            <h2
              id="account-decision-history"
              className="mb-3 text-lg font-bold"
            >
              {t("Account decision history")}
            </h2>
            <DecisionHistory history={data.history} locale={locale} />
          </section>
        </>
      )}
      {target && (
        <AccountDecision
          target={target}
          onClose={() => setTarget(null)}
          onConflict={refresh}
          onSuccess={(next) => {
            setData(next)
            setNotice(
              target.suspension ? "Account reinstated." : "Account suspended.",
            )
            setTarget(null)
          }}
        />
      )}
    </Page>
  )
}

function Filter({ label, value, options, onChange }) {
  const { t } = useI18n()
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-semibold">{t(label)}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-11 rounded-xl border border-line bg-white px-3 text-sm"
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {t(option)}
          </option>
        ))}
      </select>
    </label>
  )
}

function AccountRow({ account, locale, loading, onSelect }) {
  const { t } = useI18n()
  const suspended = Boolean(account.suspension)
  return (
    <tr className="border-t border-line">
      <th scope="row" className="p-4 font-normal">
        <p className="font-semibold">{account.name}</p>
        <p className="break-all text-xs text-slate2">{account.email}</p>
      </th>
      <td className="p-4">{t(accountRole(account))}</td>
      <td className="p-4 text-slate2">
        {new Date(account.createdAt).toLocaleDateString(locale, {
          timeZone: "Asia/Kuala_Lumpur",
        })}
      </td>
      <td className="max-w-[15rem] p-4">
        <span
          className={cx(
            "rounded-full px-2.5 py-1 text-xs font-bold",
            suspended ? "bg-danger-50 text-danger" : "bg-fair-50 text-fair",
          )}
        >
          {t(suspended ? "Suspended" : "Active")}
        </span>
        {suspended && (
          <p className="mt-2 whitespace-pre-wrap break-words text-xs text-slate2">
            {account.suspension.reason}
          </p>
        )}
      </td>
      <td className="p-4 text-right">
        {account.role === "admin" ? (
          <span className="text-xs text-slate2">{t("Protected")}</span>
        ) : (
          <button
            type="button"
            className={cx(suspended ? btn.ghost : btn.danger, btn.sm)}
            disabled={loading}
            onClick={onSelect}
          >
            {t(suspended ? "Reinstate" : "Suspend")}
          </button>
        )}
      </td>
    </tr>
  )
}

function DecisionHistory({ history, locale }) {
  const { t } = useI18n()
  if (!history.length)
    return (
      <Card>
        <p className="text-sm text-slate2">{t("No account decisions yet.")}</p>
      </Card>
    )
  return (
    <PaginatedList
      items={[...history].sort((a, b) => b.at - a.at)}
      label={t("Account decision history pages")}
    >
      {(pageEntries) => (
        <ol className="divide-y divide-line rounded-2xl border border-line bg-white">
          {pageEntries.map((entry) => (
            <li key={entry.id} className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">
                  {entry.accountName}{" "}
                  <span className="ml-1 text-sm font-normal text-slate2">
                    {t(
                      entry.action === "suspended" ? "Suspended" : "Reinstated",
                    )}
                  </span>
                </p>
                <time
                  className="text-sm text-slate2"
                  dateTime={new Date(entry.at).toISOString()}
                >
                  {fmtEnd(entry.at, locale)}
                </time>
              </div>
              <p className="mt-1 text-sm text-slate2">
                {t("Decided by")} {entry.reviewedBy.name}
              </p>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm">
                {entry.reason}
              </p>
            </li>
          ))}
        </ol>
      )}
    </PaginatedList>
  )
}

function AccountDecision({ target, onClose, onConflict, onSuccess }) {
  const { t } = useI18n()
  const dialog = useRef(null)
  const [reason, setReason] = useState("")
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)
  const [stale, setStale] = useState(false)
  const reinstating = Boolean(target.suspension)
  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])
  const submit = async (event) => {
    event.preventDefault()
    if (!reason.trim() || pending || stale) return
    setPending(true)
    setError("")
    try {
      const next = await updateAdminUserStatus(target.id, {
        action: reinstating ? "reinstate" : "suspend",
        reason: reason.trim(),
        expectedVersion: target.moderationVersion,
      })
      onSuccess(next)
    } catch (failure) {
      setError(failure.message)
      if (failure.status === 409) {
        setStale(true)
        void onConflict()
      }
    } finally {
      setPending(false)
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="account-decision-heading"
      aria-describedby="account-decision-description"
      onCancel={(event) => {
        event.preventDefault()
        if (!pending) onClose()
      }}
      className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl border border-line bg-white p-6 text-ink shadow-2xl backdrop:bg-ink/50"
    >
      <form onSubmit={submit}>
        <h2 id="account-decision-heading" className="text-xl font-extrabold">
          {t(reinstating ? "Reinstate account" : "Suspend account")}
        </h2>
        <p className="mt-1 font-semibold">{target.name}</p>
        <p
          id="account-decision-description"
          className="mt-3 text-sm text-slate2"
        >
          {t(
            reinstating
              ? "Reinstatement restores access to marketplace actions."
              : "Suspension blocks new marketplace activity. Existing transactions and history remain available.",
          )}
        </p>
        <label
          className="mt-4 block text-sm font-semibold"
          htmlFor="account-decision-reason"
        >
          {t("Reason")}
        </label>
        <textarea
          id="account-decision-reason"
          required
          maxLength={500}
          value={reason}
          disabled={pending || stale}
          onChange={(event) => setReason(event.target.value)}
          rows={4}
          className="mt-1 w-full rounded-xl border border-line p-3 text-sm"
        />
        {error && (
          <p role="alert" className="mt-2 text-sm text-danger">
            {t(error)}
          </p>
        )}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            disabled={pending}
            className={btn.ghost}
            onClick={onClose}
          >
            {t("Cancel")}
          </button>
          <button
            type="submit"
            disabled={!reason.trim() || pending || stale}
            className={reinstating ? btn.primary : btn.danger}
          >
            {t(
              pending
                ? "Saving decision…"
                : reinstating
                  ? "Reinstate"
                  : "Suspend",
            )}
          </button>
        </div>
      </form>
    </dialog>
  )
}
