import { useState, useEffect, useMemo } from 'react'

const LS_TRADES = 'td_trades'
const LS_PROFILE = 'td_profile'

function load(key, fallback) {
  try {
    const v = localStorage.getItem(key)
    return v ? JSON.parse(v) : fallback
  } catch {
    return fallback
  }
}
function save(key, value) {
  localStorage.setItem(key, JSON.stringify(value))
}

// --- helpers ---
function calcPL(trade) {
  const entry = parseFloat(trade.entry)
  const exit = parseFloat(trade.exit)
  if (!entry || !exit) return { plPct: 0, plUsd: null }
  let raw = ((exit - entry) / entry) * 100
  if (trade.direction === 'short') raw = -raw
  const lev = trade.noLeverage ? 1 : (parseFloat(trade.leverage) || 1)
  const plPct = raw * lev
  let plUsd = null
  const riskUsd = parseFloat(trade.riskUsd)
  if (!isNaN(riskUsd) && riskUsd > 0) {
    const sl = parseFloat(trade.sl)
    const tp = parseFloat(trade.tp)
    // расчёт через RR: сколько прибыли на 1 единицу риска
    if (trade.direction === 'long' && entry && exit && entry !== sl) {
      const rr = (exit - entry) / (entry - sl)
      plUsd = rr * riskUsd
    } else if (trade.direction === 'short' && entry && exit && sl !== entry) {
      const rr = (entry - exit) / (sl - entry)
      plUsd = rr * riskUsd
    }
  }
  return { plPct, plUsd }
}

function detectResult(trade) {
  const entry = parseFloat(trade.entry)
  const exit = parseFloat(trade.exit)
  const sl = parseFloat(trade.sl)
  const tp = parseFloat(trade.tp)
  if (isNaN(exit)) return 'Открыта'
  const dir = trade.direction
  if (!isNaN(tp)) {
    if (dir === 'long' && exit >= tp) return 'Тейк-профит'
    if (dir === 'short' && exit <= tp) return 'Тейк-профит'
  }
  if (!isNaN(sl)) {
    if (dir === 'long' && exit <= sl) return 'Стоп-лосс'
    if (dir === 'short' && exit >= sl) return 'Стоп-лосс'
  }
  return 'Закрыта вручную'
}

function fmt(n, d = 2) {
  if (n === null || n === undefined || isNaN(n)) return '—'
  return Number(n).toFixed(d)
}

function weekStart(date) {
  const d = new Date(date)
  const day = d.getDay() || 7
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - day + 1)
  return d
}

// --- main ---
export default function App() {
  const [trades, setTrades] = useState(() => load(LS_TRADES, []))
  const [profile, setProfile] = useState(() => load(LS_PROFILE, { name: '' }))
  const [tab, setTab] = useState('trades') // trades | report | profile
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)

  useEffect(() => save(LS_TRADES, trades), [trades])
  useEffect(() => save(LS_PROFILE, profile), [profile])

  const openNew = () => { setEditing(null); setModalOpen(true) }
  const openEdit = (t) => { setEditing(t); setModalOpen(true) }

  const saveTrade = (data) => {
    if (editing) {
      setTrades(trades.map(t => t.id === editing.id ? { ...data, id: editing.id } : t))
    } else {
      setTrades([...trades, { ...data, id: Date.now().toString() }])
    }
    setModalOpen(false)
  }

  const deleteTrade = (id) => {
    if (confirm('Удалить сделку?')) setTrades(trades.filter(t => t.id !== id))
  }

  return (
    <div className="min-h-screen bg-bg text-text">
      <Header name={profile.name} onNew={openNew} />
      <nav className="max-w-6xl mx-auto px-4 pt-6 flex gap-2">
        <TabBtn active={tab === 'trades'} onClick={() => setTab('trades')}>Сделки</TabBtn>
        <TabBtn active={tab === 'report'} onClick={() => setTab('report')}>Отчёты</TabBtn>
        <TabBtn active={tab === 'profile'} onClick={() => setTab('profile')}>Профиль</TabBtn>
      </nav>

      <main className="max-w-6xl mx-auto px-4 py-6">
        {tab === 'trades' && (
          <TradesView trades={trades} onEdit={openEdit} onDelete={deleteTrade} />
        )}
        {tab === 'report' && <ReportView trades={trades} />}
        {tab === 'profile' && (
          <ProfileView profile={profile} setProfile={setProfile} />
        )}
      </main>

      {modalOpen && (
        <TradeModal
          initial={editing}
          onClose={() => setModalOpen(false)}
          onSave={saveTrade}
        />
      )}
    </div>
  )
}

function Header({ name, onNew }) {
  return (
    <header className="border-b border-border bg-bg2">
      <div className="max-w-6xl mx-auto px-4 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="text-xl font-semibold tracking-tight">Дневник трейдера</div>
          {name && <span className="text-muted text-sm">· {name}</span>}
        </div>
        <button
          onClick={onNew}
          className="px-4 py-2 rounded-md border border-border bg-panel hover:bg-border/40 transition text-sm"
        >
          + Записать сделку
        </button>
      </div>
    </header>
  )
}

function TabBtn({ active, onClick, children }) {
  return (
    <button
      onClick={onClick}
      className={`px-4 py-2 rounded-md text-sm transition border ${
        active
          ? 'bg-panel border-border text-accent'
          : 'bg-transparent border-transparent text-muted hover:text-text hover:border-border'
      }`}
    >
      {children}
    </button>
  )
}

// --- trades view ---
function TradesView({ trades, onEdit, onDelete }) {
  const [filterMarket, setFilterMarket] = useState('all')
  const [filterResult, setFilterResult] = useState('all')
  const [filterDate, setFilterDate] = useState('all')

  const filtered = useMemo(() => {
    return trades.filter(t => {
      if (filterMarket !== 'all' && t.market !== filterMarket) return false
      const res = detectResult(t)
      if (filterResult !== 'all' && res !== filterResult) return false
      if (filterDate !== 'all' && t.date) {
        const d = new Date(t.date)
        const now = new Date()
        const diff = (now - d) / (1000 * 60 * 60 * 24)
        if (filterDate === 'week' && diff > 7) return false
        if (filterDate === 'month' && diff > 31) return false
      }
      return true
    }).sort((a, b) => (b.date || '').localeCompare(a.date || ''))
  }, [trades, filterMarket, filterResult, filterDate])

  return (
    <div>
      <div className="flex flex-wrap gap-3 mb-4">
        <Select value={filterMarket} onChange={setFilterMarket}>
          <option value="all">Все рынки</option>
          <option value="crypto">Крипта</option>
          <option value="forex">Форекс</option>
          <option value="bonds">Облигации</option>
        </Select>
        <Select value={filterResult} onChange={setFilterResult}>
          <option value="all">Все результаты</option>
          <option value="Тейк-профит">Тейк-профит</option>
          <option value="Стоп-лосс">Стоп-лосс</option>
          <option value="Закрыта вручную">Закрыта вручную</option>
          <option value="Открыта">Открыта</option>
        </Select>
        <Select value={filterDate} onChange={setFilterDate}>
          <option value="all">Всё время</option>
          <option value="week">Последняя неделя</option>
          <option value="month">Последний месяц</option>
        </Select>
      </div>

      {filtered.length === 0 ? (
        <Empty>Сделок пока нет. Нажми «+ Записать сделку».</Empty>
      ) : (
        <div className="overflow-x-auto rounded-md border border-border">
          <table className="w-full text-sm">
            <thead className="bg-panel text-muted">
              <tr>
                <th className="text-left px-3 py-2 font-medium">Дата</th>
                <th className="text-left px-3 py-2 font-medium">Актив</th>
                <th className="text-left px-3 py-2 font-medium">Рынок</th>
                <th className="text-left px-3 py-2 font-medium">Напр.</th>
                <th className="text-right px-3 py-2 font-medium">Вход</th>
                <th className="text-right px-3 py-2 font-medium">Выход</th>
                <th className="text-right px-3 py-2 font-medium">SL</th>
                <th className="text-right px-3 py-2 font-medium">TP</th>
                <th className="text-right px-3 py-2 font-medium">Плечо</th>
                <th className="text-right px-3 py-2 font-medium">P/L %</th>
                <th className="text-right px-3 py-2 font-medium">P/L $</th>
                <th className="text-left px-3 py-2 font-medium">Результат</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(t => {
                const { plPct, plUsd } = calcPL(t)
                const res = detectResult(t)
                const cls = plPct > 0 ? 'text-profit' : plPct < 0 ? 'text-loss' : 'text-muted'
                return (
                  <tr key={t.id} className="border-t border-border hover:bg-panel/40 transition">
                    <td className="px-3 py-2 text-muted">{t.date}</td>
                    <td className="px-3 py-2">{t.asset}</td>
                    <td className="px-3 py-2 text-muted">{marketLabel(t.market)}</td>
                    <td className="px-3 py-2">{t.direction === 'long' ? 'Long' : 'Short'}</td>
                    <td className="px-3 py-2 text-right">{t.entry}</td>
                    <td className="px-3 py-2 text-right">{t.exit}</td>
                    <td className="px-3 py-2 text-right">{t.sl}</td>
                    <td className="px-3 py-2 text-right">{t.tp}</td>
                    <td className="px-3 py-2 text-right">{t.noLeverage ? '—' : `x${t.leverage}`}</td>
                    <td className={`px-3 py-2 text-right ${cls}`}>{fmt(plPct)}%</td>
                    <td className={`px-3 py-2 text-right ${cls}`}>{plUsd !== null ? `$${fmt(plUsd)}` : '—'}</td>
                    <td className="px-3 py-2 text-muted">{res}</td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      <button onClick={() => onEdit(t)} className="text-muted hover:text-accent mr-3 text-xs">ред.</button>
                      <button onClick={() => onDelete(t.id)} className="text-muted hover:text-loss text-xs">уд.</button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function marketLabel(m) {
  return { crypto: 'Крипта', forex: 'Форекс', bonds: 'Облигации' }[m] || m
}

function Select({ value, onChange, children }) {
  return (
    <select
      value={value}
      onChange={e => onChange(e.target.value)}
      className="bg-panel border border-border text-text rounded-md px-3 py-2 text-sm outline-none focus:border-accent"
    >
      {children}
    </select>
  )
}

function Empty({ children }) {
  return (
    <div className="border border-border rounded-md p-10 text-center text-muted">
      {children}
    </div>
  )
}

// --- profile view ---
function ProfileView({ profile, setProfile }) {
  const [name, setName] = useState(profile.name)
  return (
    <div className="max-w-md">
      <h2 className="text-lg mb-4">Профиль</h2>
      <label className="block text-sm text-muted mb-1">Имя</label>
      <input
        value={name}
        onChange={e => setName(e.target.value)}
        className="w-full bg-panel border border-border rounded-md px-3 py-2 text-sm outline-none focus:border-accent mb-4"
        placeholder="Введите имя"
      />
      <button
        onClick={() => setProfile({ ...profile, name })}
        className="px-4 py-2 rounded-md border border-border bg-panel hover:bg-border/40 transition text-sm"
      >
        Сохранить
      </button>
    </div>
  )
}

// --- trade modal ---
function TradeModal({ initial, onClose, onSave }) {
  const empty = {
    asset: '', market: 'crypto', direction: 'long',
    entry: '', exit: '', sl: '', tp: '',
    riskPct: '', riskUsd: '',
    noLeverage: true, leverage: '',
    date: new Date().toISOString().slice(0, 10),
  }
  const [f, setF] = useState(initial || empty)
  const set = (k, v) => setF(prev => ({ ...prev, [k]: v }))

  const submit = (e) => {
    e.preventDefault()
    if (!f.asset.trim()) return
    onSave(f)
  }

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50" onClick={onClose}>
      <form
        onSubmit={submit}
        onClick={e => e.stopPropagation()}
        className="w-full max-w-lg bg-bg2 border border-border rounded-lg p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base">{initial ? 'Редактировать сделку' : 'Новая сделка'}</h3>
          <button type="button" onClick={onClose} className="text-muted hover:text-accent text-sm">✕</button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Актив" className="col-span-2">
            <input value={f.asset} onChange={e => set('asset', e.target.value)} required
              className={inputCls} placeholder="BTCUSDT / EURUSD / ОФЗ" />
          </Field>
          <Field label="Тип рынка">
            <select value={f.market} onChange={e => set('market', e.target.value)} className={inputCls}>
              <option value="crypto">Крипта</option>
              <option value="forex">Форекс</option>
              <option value="bonds">Облигации</option>
            </select>
          </Field>
          <Field label="Направление">
            <select value={f.direction} onChange={e => set('direction', e.target.value)} className={inputCls}>
              <option value="long">Long</option>
              <option value="short">Short</option>
            </select>
          </Field>
          <Field label="Цена входа">
            <input type="number" step="any" value={f.entry} onChange={e => set('entry', e.target.value)} className={inputCls} />
          </Field>
          <Field label="Цена выхода">
            <input type="number" step="any" value={f.exit} onChange={e => set('exit', e.target.value)} className={inputCls} />
          </Field>
          <Field label="Стоп-лосс">
            <input type="number" step="any" value={f.sl} onChange={e => set('sl', e.target.value)} className={inputCls} />
          </Field>
          <Field label="Тейк-профит">
            <input type="number" step="any" value={f.tp} onChange={e => set('tp', e.target.value)} className={inputCls} />
          </Field>
          <Field label="Риск, %">
            <input type="number" step="any" value={f.riskPct} onChange={e => set('riskPct', e.target.value)} className={inputCls} />
          </Field>
          <Field label="Риск, $">
            <input type="number" step="any" value={f.riskUsd} onChange={e => set('riskUsd', e.target.value)} className={inputCls} />
          </Field>
          <Field label="Плечо" className="col-span-2">
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 text-sm text-muted">
                <input type="checkbox" checked={f.noLeverage}
                  onChange={e => set('noLeverage', e.target.checked)}
                  className="accent-accent" />
                Без плеча
              </label>
              {!f.noLeverage && (
                <input type="number" step="any" value={f.leverage}
                  onChange={e => set('leverage', e.target.value)}
                  className={inputCls + ' w-24'} placeholder="x" />
              )}
            </div>
          </Field>
          <Field label="Дата" className="col-span-2">
            <input type="date" value={f.date} onChange={e => set('date', e.target.value)} className={inputCls} />
          </Field>
        </div>

        <div className="flex gap-3 pt-2">
          <button type="submit"
            className="px-4 py-2 rounded-md border border-border bg-panel hover:bg-border/40 transition text-sm">
            {initial ? 'Сохранить изменения' : 'Записать сделку'}
          </button>
          <button type="button" onClick={onClose}
            className="px-4 py-2 rounded-md border border-transparent text-muted hover:text-text text-sm">
            Отмена
          </button>
        </div>
      </form>
    </div>
  )
}

const inputCls = 'w-full bg-panel border border-border rounded-md px-3 py-2 text-sm text-text outline-none focus:border-accent'

function Field({ label, children, className = '' }) {
  return (
    <div className={className}>
      <label className="block text-xs text-muted mb-1">{label}</label>
      {children}
    </div>
  )
}

// --- report ---
function ReportView({ trades }) {
  const [offset, setOffset] = useState(0) // 0 — текущая неделя, -1 — прошлая и т.д.

  const { start, end, list } = useMemo(() => {
    const now = new Date()
    const base = weekStart(now)
    const start = new Date(base)
    start.setDate(base.getDate() + offset * 7)
    const end = new Date(start)
    end.setDate(start.getDate() + 7)
    const list = trades.filter(t => {
      if (!t.date) return false
      const d = new Date(t.date)
      return d >= start && d < end
    })
    return { start, end, list }
  }, [trades, offset])

  const stats = useMemo(() => {
    let totalUsd = 0, totalPct = 0, winners = 0, losers = 0, tpCount = 0, slCount = 0
    let best = null, worst = null
    let riskSum = 0, riskN = 0
    for (const t of list) {
      const { plPct, plUsd } = calcPL(t)
      totalPct += plPct
      if (plUsd !== null) totalUsd += plUsd
      if (plPct > 0) winners++
      else if (plPct < 0) losers++
      const res = detectResult(t)
      if (res === 'Тейк-профит') tpCount++
      if (res === 'Стоп-лосс') slCount++
      if (!best || plPct > best.plPct) best = { ...t, plPct }
      if (!worst || plPct < worst.plPct) worst = { ...t, plPct }
      const r = parseFloat(t.riskPct)
      if (!isNaN(r)) { riskSum += r; riskN++ }
    }
    const total = winners + losers
    const winrate = total ? (winners / total) * 100 : 0
    return {
      totalUsd, totalPct, trades: list.length,
      winners, losers, tpCount, slCount, winrate,
      avgRisk: riskN ? riskSum / riskN : null,
      best, worst,
    }
  }, [list])

  const fmtDate = d => d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' })

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <button onClick={() => setOffset(o => o - 1)}
            className="px-3 py-1.5 rounded-md border border-border bg-panel hover:bg-border/40 transition text-sm">←</button>
          <span className="text-sm text-muted">
            {fmtDate(start)} — {fmtDate(new Date(end.getTime() - 86400000))}
          </span>
          <button onClick={() => setOffset(o => Math.min(0, o + 1))}
            disabled={offset === 0}
            className="px-3 py-1.5 rounded-md border border-border bg-panel hover:bg-border/40 transition text-sm disabled:opacity-30">→</button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <Stat label="Сделок" value={stats.trades} />
        <Stat label="P/L, $" value={`$${fmt(stats.totalUsd)}`}
          cls={stats.totalUsd > 0 ? 'text-profit' : stats.totalUsd < 0 ? 'text-loss' : ''} />
        <Stat label="P/L, %" value={`${fmt(stats.totalPct)}%`}
          cls={stats.totalPct > 0 ? 'text-profit' : stats.totalPct < 0 ? 'text-loss' : ''} />
        <Stat label="Винрейт" value={`${fmt(stats.winrate, 1)}%`} />
        <Stat label="Прибыльных" value={stats.winners} cls="text-profit" />
        <Stat label="Убыточных" value={stats.losers} cls="text-loss" />
        <Stat label="Тейк-профитов" value={stats.tpCount} />
        <Stat label="Стоп-лоссов" value={stats.slCount} />
        <Stat label="Средний риск" value={stats.avgRisk !== null ? `${fmt(stats.avgRisk)}%` : '—'} />
        <Stat label="Лучшая сделка" value={stats.best ? `${stats.best.asset} ${fmt(stats.best.plPct)}%` : '—'} cls="text-profit" />
        <Stat label="Худшая сделка" value={stats.worst ? `${stats.worst.asset} ${fmt(stats.worst.plPct)}%` : '—'} cls="text-loss" />
      </div>

      <div>
        <div className="text-xs text-muted mb-2">Прибыльные / убыточные</div>
        <Bar winners={stats.winners} losers={stats.losers} />
      </div>
    </div>
  )
}

function Stat({ label, value, cls = '' }) {
  return (
    <div className="bg-panel border border-border rounded-md p-3">
      <div className="text-xs text-muted mb-1">{label}</div>
      <div className={`text-lg ${cls}`}>{value}</div>
    </div>
  )
}

function Bar({ winners, losers }) {
  const total = winners + losers
  if (!total) return <div className="text-muted text-sm">Нет закрытых сделок</div>
  const wp = (winners / total) * 100
  return (
    <div className="h-3 w-full rounded-md overflow-hidden border border-border flex bg-panel">
      <div style={{ width: `${wp}%` }} className="bg-profit/60" />
      <div style={{ width: `${100 - wp}%` }} className="bg-loss/60" />
    </div>
  )
}