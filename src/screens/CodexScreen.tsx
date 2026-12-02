import type { Ctx } from '../App';
import { CODEX } from '../engine/codex';
import { art } from '../art';
import Portrait from '../components/Portrait';

const SECTION = { mechanics: 'Mechanics', lore: 'Lore', townsfolk: 'Townsfolk' } as const;

export default function CodexScreen({ ctx }: { ctx: Ctx }) {
  const open = new Set(ctx.game.codex);
  const count = CODEX.filter((p) => open.has(p.id)).length;
  const libraryBuilt = ctx.game.town.buildings.some((b) => b.kind === 'library' && b.status === 'active');
  return (
    <div className="stack">
      <h1 className="title">Codex</h1>
      <div className="panel codex-head">
        <img src={art(libraryBuilt ? 'vc_bldg_library_active' : 'vc_ruin_library_base')} alt="" />
        <p className="muted">
          {count} of {CODEX.length} pages found.{' '}
          {libraryBuilt ? 'The Library is open.' : 'Build the Library to unlock the mechanics pages.'}
        </p>
      </div>
      {(['mechanics', 'lore', 'townsfolk'] as const).map((kind) => (
        <section key={kind}>
          <h2 className="subtitle">{SECTION[kind]}</h2>
          <ul className="codex">
            {CODEX.filter((p) => p.kind === kind).map((p) =>
              open.has(p.id) ? (
                <li key={p.id}>
                  <details>
                    <summary>{p.title}</summary>
                    {p.giver && <Portrait id={p.giver} className="codex-portrait" />}
                    {p.body.map((para, i) => (
                      <p key={i}>{para}</p>
                    ))}
                  </details>
                </li>
              ) : (
                <li key={p.id} className="locked">
                  <span>Locked page</span>
                  <small>{p.hint}</small>
                </li>
              ),
            )}
          </ul>
        </section>
      ))}
    </div>
  );
}
