"use client";

import { isAmount, splitAmount, sumAmounts } from "@podium/core";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { f } from "@/i18n";
import { useI18n } from "@/i18n/client";
import { post } from "@/lib/client";

interface L {
  id: number;
  name: string;
  team: string;
  amount: string;
}

let nextId = 1;
const blank = (): L => ({ id: nextId++, name: "", team: "", amount: "" });

export function RunEditor({ orgId, balance }: { orgId: string; balance: string }) {
  const router = useRouter();
  const t = useI18n().t.runEditor;
  const [title, setTitle] = useState("");
  const [lines, setLines] = useState<L[]>(() => [blank()]);
  const [team, setTeam] = useState({ name: "", amount: "", members: "", shares: "" });
  const [hours, setHours] = useState(72);
  const [days, setDays] = useState(30);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const set = (i: number, p: Partial<L>) =>
    setLines(lines.map((l, j) => (i === j ? { ...l, ...p } : l)));
  const valid = lines.filter((l) => l.name.trim() && isAmount(l.amount));
  const total = valid.length ? sumAmounts(valid.map((l) => l.amount)) : "0";

  function addTeam() {
    setErr(null);
    const members = team.members
      .split(/[,\n]/)
      .map((m) => m.trim())
      .filter(Boolean);
    if (!team.name.trim() || !isAmount(team.amount) || members.length < 2) {
      setErr(t.errTeam);
      return;
    }
    const shares = team.shares.trim()
      ? team.shares.split(/[,\s/]+/).map(Number)
      : members.map(() => 1);
    if (shares.length !== members.length || shares.some((s) => !Number.isInteger(s) || s <= 0)) {
      setErr(t.errShares);
      return;
    }
    const parts = splitAmount(team.amount, shares);
    const kept = lines.filter((l) => l.name || l.amount);
    setLines([
      ...kept,
      ...members.map((m, i) => ({
        id: nextId++,
        name: m,
        team: team.name.trim(),
        amount: parts[i] as string,
      })),
    ]);
    setTeam({ name: "", amount: "", members: "", shares: "" });
  }

  async function submit() {
    setBusy(true);
    setErr(null);
    try {
      const r = await post<{ id: string }>(`/api/orgs/${orgId}/runs`, {
        title,
        approvalHours: hours,
        claimDays: days,
        lines: valid.map((l) => ({
          name: l.name.trim(),
          team: l.team.trim() || undefined,
          amount: l.amount,
        })),
      });
      router.push(`/r/${r.id}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <div className="stack" style={{ "--gap": "20px" } as React.CSSProperties}>
      <div className="card card-pad stack">
        <div>
          <label htmlFor="title">{t.title}</label>
          <input
            id="title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t.titlePlaceholder}
            maxLength={80}
          />
        </div>
        <div className="stack" style={{ "--gap": "8px" } as React.CSSProperties}>
          <div className="edit-row edit-head small muted" aria-hidden="true">
            <span>{t.person}</span>
            <span>{t.teamOptional}</span>
            <span>{t.usdc}</span>
            <span />
          </div>
          {lines.map((l, i) => (
            <div key={l.id} className="edit-row">
              <input
                aria-label={t.name}
                className="edit-name"
                value={l.name}
                onChange={(e) => set(i, { name: e.target.value })}
                placeholder={t.namePlaceholder}
              />
              <input
                aria-label={t.team}
                value={l.team}
                onChange={(e) => set(i, { team: e.target.value })}
                placeholder={t.teamOptional}
              />
              <input
                aria-label={t.amount}
                className="mono"
                value={l.amount}
                onChange={(e) => set(i, { amount: e.target.value.trim() })}
                inputMode="decimal"
                placeholder={t.usdc}
              />
              <button
                type="button"
                className="link-btn small edit-remove"
                onClick={() => setLines(lines.length > 1 ? lines.filter((_, j) => j !== i) : lines)}
              >
                {t.remove}
              </button>
            </div>
          ))}
          <button
            type="button"
            className="link-btn small"
            style={{ alignSelf: "start" }}
            onClick={() => setLines([...lines, blank()])}
          >
            {t.addPerson}
          </button>
        </div>
        <div className="total" style={{ padding: "14px 0 0" }}>
          <span>{t.total}</span>
          <span className="mono">{total} USDC</span>
        </div>
      </div>

      <details className="card card-pad">
        <summary style={{ fontWeight: 600, cursor: "pointer" }}>{t.split}</summary>
        <div className="stack" style={{ marginTop: 16 }}>
          <div className="row" style={{ flexWrap: "nowrap" }}>
            <input
              aria-label={t.teamName}
              value={team.name}
              onChange={(e) => setTeam({ ...team, name: e.target.value })}
              placeholder={t.teamName}
            />
            <input
              aria-label={t.teamPrize}
              className="mono"
              value={team.amount}
              onChange={(e) => setTeam({ ...team, amount: e.target.value.trim() })}
              placeholder="600"
              style={{ maxWidth: 140 }}
            />
          </div>
          <textarea
            aria-label={t.members}
            rows={3}
            value={team.members}
            onChange={(e) => setTeam({ ...team, members: e.target.value })}
            placeholder={t.membersPlaceholder}
          />
          <input
            aria-label={t.shares}
            value={team.shares}
            onChange={(e) => setTeam({ ...team, shares: e.target.value })}
            placeholder={t.sharesPlaceholder}
          />
          <p className="field-help">{t.teamHelp}</p>
          <div>
            <button type="button" className="btn btn-quiet" onClick={addTeam}>
              {t.addTeam}
            </button>
          </div>
        </div>
      </details>

      <div className="card card-pad row">
        <div style={{ maxWidth: 240 }}>
          <label htmlFor="hours">{t.approveWithin}</label>
          <select id="hours" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
            {[24, 72, 168].map((h) => (
              <option key={h} value={h}>
                {h === 24 ? t.day1 : f(t.days, { n: h / 24 })}
              </option>
            ))}
          </select>
        </div>
        <div style={{ maxWidth: 240 }}>
          <label htmlFor="days">{t.claimFor}</label>
          <select id="days" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            {[7, 30, 90].map((d) => (
              <option key={d} value={d}>
                {f(t.days, { n: d })}
              </option>
            ))}
          </select>
        </div>
      </div>
      {valid.length && Number(total) > Number(balance) ? (
        <p className="notice">{f(t.overBalance, { balance, total })}</p>
      ) : null}
      {!busy && (title.trim().length < 2 || !valid.length) ? (
        <p className="field-help">{title.trim().length < 2 ? t.needTitle : t.needPerson}</p>
      ) : null}
      {err ? (
        <p className="error" role="alert">
          {err}
        </p>
      ) : null}
      <div>
        <button
          type="button"
          className="btn"
          disabled={busy || !valid.length || title.trim().length < 2}
          onClick={submit}
        >
          {busy ? t.opening : t.create}
        </button>
      </div>
    </div>
  );
}
