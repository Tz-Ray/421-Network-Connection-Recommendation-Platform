// experimental/sql-insights/InsightsScreen.tsx
//
// EXPERIMENTAL (feature key `sql-insights`). Loaded only through the
// React.lazy import in App.tsx that exists when VITE_EXPERIMENTAL=on, so the
// production build contains none of this screen, sql.js or its .wasm.
//
// Runs SQL (sql.js: SQLite compiled to WebAssembly) over the signed-in user's
// own saved connections, entirely in this tab: the database lives in a Web
// Worker (insights.worker.ts), so a runaway query cannot freeze the page; it is
// stopped after a timeout and the worker is rebuilt (insightsClient.ts). It
// reads Firestore through the store (read-only) and writes nothing anywhere:
// no Firestore, no sessionStorage, no IndexedDB, no network.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Icon } from '../../components/Icon';
import { useAuth } from '../../lib/AuthContext';
import { auth } from '../../firebase';
import { loadConnections, loadNetworkContext } from '../../lib/connectionsStore';
import { CARDS, FUNCTIONS_ABOUT, MAX_ROWS, SCHEMA, type InsightCard } from './insightsDb';
import { CELL_CHARS, RESULT_CHARS, TITLE_CHARS, cellDisplay, type Cell } from './resultLimits';
import { InsightsClient, type ClientStatus, type QueryOutcome } from './insightsClient';
import type { LimitedResult } from './workerCore';
import { loadSqlWasm } from './loadSqlJs';
// Inlined into this lazy chunk (no separate worker file), so a build without
// VITE_EXPERIMENTAL=on emits nothing for it.
import InsightsWorker from './insights.worker?worker&inline';
import './insights.css';

/** Time one editor query may run before its worker is stopped and rebuilt. */
const EDITOR_TIMEOUT_MS = 5_000;
/** Time all ready-made cards together may run. */
const CARDS_BUDGET_MS = 15_000;

/** Exactly one of `result` / `error` is set; `refused` marks a guard refusal, `stopped` a timeout. */
type Outcome = QueryOutcome;

type Phase =
  | { kind: 'loading'; step: string }
  | { kind: 'empty' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; rows: number; buildMs: number; hasContext: boolean };

function errorText(e: unknown): string {
  if (e instanceof Error && e.message) return e.message;
  return String(e);
}

/** Says when values or rows were cut; nothing when the result is complete. */
const ClipNote: React.FC<{ result: LimitedResult }> = ({ result }) => {
  if (!result.clippedTotal && result.clippedCells === 0) return null;
  return (
    <p className="ins-clip" data-testid="sql-result-truncated">
      {result.clippedTotal &&
        `Truncated: results are limited to ${RESULT_CHARS.toLocaleString()} characters, so only the first ${result.rows.length.toLocaleString()} row${result.rows.length === 1 ? '' : 's'} are shown. `}
      {result.clippedCells > 0 &&
        `Long values are cut to ${CELL_CHARS} characters (hover a cell for up to ${TITLE_CHARS.toLocaleString()}).`}
    </p>
  );
};

const ResultTable: React.FC<{ result: LimitedResult; maxHeight?: number }> = ({
  result,
  maxHeight = 420,
}) => {
  if (result.rows.length === 0) {
    return <p className="muted">No rows.</p>;
  }
  return (
    <div className="tbl-wrap ins-table-wrap" style={{ maxHeight }}>
      <table className="tbl ins-table">
        <thead>
          <tr>
            {result.columns.map((c, i) => (
              <th key={i}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {result.rows.map((row, i) => (
            <tr key={i}>
              {row.map((v, j) => {
                if (v === null) {
                  return (
                    <td key={j}>
                      <span className="muted">—</span>
                    </td>
                  );
                }
                const d = cellDisplay(v);
                return (
                  <td key={j} title={d.title}>
                    {d.text}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const BarView: React.FC<{ result: LimitedResult }> = ({ result }) => {
  const data = result.rows.map((r) => ({
    label: r[0] === null ? '(none)' : cellDisplay(r[0], 60).text,
    value: Number(r[1]) || 0,
  }));
  if (data.length === 0) return <p className="muted">No rows.</p>;
  const height = Math.max(140, data.length * 30 + 20);
  return (
    <div style={{ height }} className="ins-chart">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, left: 0, bottom: 0 }}>
          <XAxis type="number" hide />
          <YAxis
            type="category"
            dataKey="label"
            width={130}
            axisLine={false}
            tickLine={false}
            interval={0}
            tick={{ fill: 'var(--muted)', fontSize: 11 }}
            // Short enough for one line in the 130 px axis (longer names wrapped onto two cramped lines).
            tickFormatter={(v: string) => (v.length > 15 ? `${v.slice(0, 14)}…` : v)}
          />
          <Tooltip
            cursor={{ fill: 'var(--surface-2)' }}
            contentStyle={{
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              borderRadius: 6,
            }}
            labelStyle={{ color: 'var(--text)' }}
            itemStyle={{ color: 'var(--accent-text)' }}
            formatter={(v: number) => [v.toLocaleString(), result.columns[1] ?? 'value']}
          />
          <Bar dataKey="value" fill="var(--accent)" radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

const CardView: React.FC<{
  card: InsightCard;
  outcome: Outcome | undefined;
  onRunInEditor: (card: InsightCard) => void;
}> = ({ card, outcome, onRunInEditor }) => (
  <section data-card={card.id} className="panel ins-card">
    <div className="panel-h ins-card-h">
      <div className="ins-heading-copy">
        <h4>{card.title}</h4>
        <p className="hint">{card.about}</p>
      </div>
      <button onClick={() => onRunInEditor(card)} className="btn sm ins-action">
        <Icon name="pencil" />
        <span>Run in editor</span>
      </button>
    </div>

    <div className="panel-b ins-card-body">
      {!outcome ? (
        <p className="muted">Running…</p>
      ) : outcome.error !== undefined || !outcome.result ? (
        <p data-card-error data-stopped={outcome.stopped ? 'true' : 'false'} className="err ins-error">
          {outcome.error}
        </p>
      ) : card.view === 'bar' ? (
        <BarView result={outcome.result} />
      ) : (
        <div className="ins-card-result">
          <ClipNote result={outcome.result} />
          <ResultTable result={outcome.result} maxHeight={300} />
        </div>
      )}

      <details className="ins-sql">
        <summary>
          <Icon name="chev" className="chev" />
          Show SQL{outcome?.result ? ` · ${outcome.result.ms.toFixed(1)} ms` : ''}
        </summary>
        <pre className="mono ins-sql-code">{card.sql}</pre>
      </details>
    </div>
  </section>
);

const InsightsScreen: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [phase, setPhase] = useState<Phase>({ kind: 'loading', step: 'Loading your saved connections…' });
  const [cardOutcomes, setCardOutcomes] = useState<Record<string, Outcome>>({});
  const [editorSql, setEditorSql] = useState<string>(CARDS[0].sql);
  const [editorOutcome, setEditorOutcome] = useState<Outcome | null>(null);
  const [editorBusy, setEditorBusy] = useState(false);
  const [dbStatus, setDbStatus] = useState<ClientStatus>('starting');

  const clientRef = useRef<InsightsClient | null>(null);
  const editorBusyRef = useRef(false);
  const alive = useRef(true);
  const editorRef = useRef<HTMLDivElement | null>(null);

  // Terminate the worker (and its database) when the screen really unmounts.
  // StrictMode's simulated unmount runs before the worker exists, so it stops nothing.
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      clientRef.current?.dispose();
      clientRef.current = null;
    };
  }, []);

  // StrictMode mounts effects twice in dev: the ref alone guards the load (a
  // cleanup `cancelled` flag would discard the only fetch). See CLAUDE.md.
  const loadStarted = useRef(false);
  useEffect(() => {
    if (loadStarted.current || !user) return;
    loadStarted.current = true;
    const uid = user.uid;

    void (async () => {
      try {
        const [docs, ctx] = await Promise.all([
          loadConnections(uid),
          loadNetworkContext(uid).catch(() => null),
        ]);
        if (!alive.current || auth.currentUser?.uid !== uid) return;
        if (docs.length === 0) {
          setPhase({ kind: 'empty' });
          return;
        }

        setPhase({
          kind: 'loading',
          step: `Building the database from ${docs.length.toLocaleString()} connections…`,
        });
        const client = new InsightsClient({
          createWorker: () => new InsightsWorker(),
          onStatus: (s) => {
            if (alive.current) setDbStatus(s);
          },
        });
        clientRef.current = client;
        const { buildMs } = await client.init({ wasm: loadSqlWasm(), docs, ctx });
        if (!alive.current) return;
        setPhase({ kind: 'ready', rows: docs.length, buildMs, hasContext: ctx != null });

        // All cards share one time budget; each renders as soon as its answer arrives.
        const deadline = performance.now() + CARDS_BUDGET_MS;
        const stoppedMessage = `Stopped: the cards ran for more than ${CARDS_BUDGET_MS / 1000} s together.`;
        for (const c of CARDS) {
          void client.query(c.sql, { deadline, stoppedMessage }).then((o) => {
            if (alive.current) setCardOutcomes((prev) => ({ ...prev, [c.id]: o }));
          });
        }
      } catch (e) {
        if (alive.current) setPhase({ kind: 'error', message: `Could not load Insights: ${errorText(e)}` });
      }
    })();
  }, [user]);

  const runEditor = useCallback((sql: string) => {
    const client = clientRef.current;
    if (!client || editorBusyRef.current) return;
    editorBusyRef.current = true;
    setEditorBusy(true);
    void client
      .query(sql, {
        timeoutMs: EDITOR_TIMEOUT_MS,
        stoppedMessage: `Query stopped after ${EDITOR_TIMEOUT_MS / 1000} s. The database is being rebuilt in the background; you can run another query.`,
      })
      .then((o) => {
        editorBusyRef.current = false;
        if (!alive.current) return;
        setEditorBusy(false);
        setEditorOutcome(o);
      });
  }, []);

  const runInEditor = useCallback(
    (card: InsightCard) => {
      setEditorSql(card.sql);
      runEditor(card.sql);
      editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    [runEditor],
  );

  const ready = phase.kind === 'ready';

  return (
    <section className="view on" id="v-insights" data-experimental="sql-insights">
      <div className="page ins-page">
        <div className="page-h ins-intro">
          <div className="ins-heading-copy">
            <div className="ins-title">
              <h2>Insights</h2>
              <span className="chip ins-experimental">Experimental</span>
            </div>
            <p>
              SQL over your saved connections, run in this browser tab with SQLite (WebAssembly). Read-only;
              nothing is sent or saved anywhere, and note text is not loaded.
            </p>
          </div>
          {ready && (
            <p className="hint ins-stats">
              <Icon name="storage" />
              <span>
                {phase.rows.toLocaleString()} connections · built in {phase.buildMs.toFixed(0)} ms
                {phase.hasContext ? ' · with your profile data' : ''}
              </span>
            </p>
          )}
        </div>

        {phase.kind === 'loading' && <p className="muted">{phase.step}</p>}

        {phase.kind === 'error' && (
          <p role="alert" className="err ins-error">
            {phase.message}
          </p>
        )}

        {phase.kind === 'empty' && (
          <div className="panel panel-b ins-empty">
            <p>
              No saved connections yet. Import your LinkedIn data export (.zip) or Connections.csv in the
              Recommender and confirm it; Insights then runs over the saved copy.
            </p>
            <button onClick={() => navigate('/recommender')} className="btn primary">
              <Icon name="upload" />
              <span>Import in the Recommender</span>
            </button>
          </div>
        )}

        {ready && (
          <>
            <div className="ins-grid">
              {CARDS.map((c) => (
                <CardView key={c.id} card={c} outcome={cardOutcomes[c.id]} onRunInEditor={runInEditor} />
              ))}
            </div>

            <div ref={editorRef} className="panel ins-editor" data-testid="sql-editor">
              <div className="panel-h ins-editor-h">
                <div className="ins-heading-copy">
                  <h4>SQL editor</h4>
                  <p className="hint">
                    One SELECT (or WITH … SELECT) statement. Up to {MAX_ROWS} rows are shown; a query is
                    stopped after {EDITOR_TIMEOUT_MS / 1000} s. Ctrl+Enter runs it.
                  </p>
                </div>
                <button
                  onClick={() => runEditor(editorSql)}
                  disabled={editorBusy}
                  className="btn primary ins-action ins-run"
                >
                  <Icon name="send" />
                  <span>Run query</span>
                </button>
              </div>

              <div className="panel-b">
                <textarea
                  aria-label="SQL query"
                  value={editorSql}
                  onChange={(e) => setEditorSql(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                      e.preventDefault();
                      runEditor(editorSql);
                    }
                  }}
                  spellCheck={false}
                  rows={9}
                  className="input mono ins-query"
                />

                {(dbStatus === 'restarting' || dbStatus === 'broken') && (
                  <p className="hint ins-db-status" data-testid="sql-db-status">
                    {dbStatus === 'restarting'
                      ? 'Rebuilding the database after a stopped query…'
                      : 'The database could not be rebuilt; reload the page to try again.'}
                  </p>
                )}

                <div className="ins-result" data-testid="sql-result">
                  {editorBusy && (
                    <p className="muted" data-testid="sql-running">
                      Running…
                    </p>
                  )}
                  {!editorBusy && editorOutcome?.error !== undefined && (
                    <p
                      role="alert"
                      data-refused={editorOutcome.refused ? 'true' : 'false'}
                      data-stopped={editorOutcome.stopped ? 'true' : 'false'}
                      className="err ins-error"
                    >
                      <Icon
                        name={editorOutcome.refused ? 'lock' : editorOutcome.stopped ? 'stop' : 'alert'}
                      />
                      <span>
                        {editorOutcome.refused
                          ? `Not run: ${editorOutcome.error}`
                          : editorOutcome.stopped
                            ? editorOutcome.error
                            : `SQL error: ${editorOutcome.error}`}
                      </span>
                    </p>
                  )}
                  {!editorBusy && editorOutcome?.result && (
                    <>
                      <p className="hint ins-result-summary" data-testid="sql-result-summary">
                        {editorOutcome.result.capped
                          ? `Showing the first ${MAX_ROWS} rows (the query returned more).`
                          : `${editorOutcome.result.rows.length.toLocaleString()} row${editorOutcome.result.rows.length === 1 ? '' : 's'}`}
                        {` · ${editorOutcome.result.ms.toFixed(1)} ms`}
                      </p>
                      <ClipNote result={editorOutcome.result} />
                      <ResultTable result={editorOutcome.result} />
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="panel ins-schema" data-testid="sql-schema">
              <div className="panel-h ins-heading-copy">
                <h4 className="ins-title">
                  <Icon name="cols" />
                  Schema
                </h4>
                <p className="hint">Tables you can query. The database lives only in this tab.</p>
              </div>
              <div className="panel-b">
                <div className="ins-schema-grid">
                  {SCHEMA.map((t) => (
                    <div key={t.name} className="ins-schema-table">
                      <p className="mono ins-schema-name">{t.name}</p>
                      <p className="hint ins-schema-about">{t.about}</p>
                      <ul className="ins-columns">
                        {t.columns.map((c) => (
                          <li key={c.name}>
                            <span className="mono">{c.name}</span>
                            <span className="mono muted">{c.type}</span>
                            <span className="hint ins-column-about">{c.about}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
                <ul className="ins-functions">
                  {FUNCTIONS_ABOUT.map((f) => (
                    <li key={f} className="mono muted">
                      {f}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
};

export default InsightsScreen;
