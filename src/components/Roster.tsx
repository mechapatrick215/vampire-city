import { useMemo, useState } from 'react';
import { rosterRoles, shortDate, tradeLabel, villagerStory } from '../engine/roster';
import type { LostVillager, Town } from '../engine/types';

const FIRST_ROWS = 10;
type Sort = 'newest' | 'name';

/** The townsfolk under the map: one card, a row per villager. Tap a row for their story. */
export function Roster({ town }: { town: Town }) {
  const [open, setOpen] = useState<number | null>(null);
  const [all, setAll] = useState(false);
  const [sort, setSort] = useState<Sort>('newest');
  const roles = useMemo(() => rosterRoles(town), [town]);
  const rows = useMemo(() => {
    const list = [...(town.roster ?? [])];
    if (sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
    else list.sort((a, b) => (a.arrived === b.arrived ? b.id - a.id : a.arrived < b.arrived ? 1 : -1));
    return list;
  }, [town.roster, sort]);
  if (!rows.length) return null;
  const shown = all ? rows : rows.slice(0, FIRST_ROWS);
  const seconds = rows.filter((v) => roles.has(v.id)).length;

  return (
    <section className="roster-wrap">
      <div className="roster-head">
        <div>
          <h2 className="subtitle">Townsfolk</h2>
          <p className="muted small">
            {rows.length} villagers{seconds ? ` · ${seconds} with a second trade` : ''}
          </p>
        </div>
        <button className="btn ghost small" onClick={() => setSort(sort === 'newest' ? 'name' : 'newest')}>
          {sort === 'newest' ? 'Newest first' : 'By name'}
        </button>
      </div>
      <div className="roster">
        <div className="roster-row roster-cols" aria-hidden="true">
          <span>Name</span>
          <span>Trade</span>
          <span className="right">Arrived</span>
          <span />
        </div>
        {shown.map((v) => {
          const isOpen = open === v.id;
          return (
            <button key={v.id} className={`roster-item${isOpen ? ' open' : ''}`} onClick={() => setOpen(isOpen ? null : v.id)} aria-expanded={isOpen}>
              <span className="roster-row">
                <b>{v.name}</b>
                <span className="trade">{tradeLabel(v, roles.get(v.id))}</span>
                <span className="right date">{shortDate(v.arrived)}</span>
                <span className="caret" aria-hidden="true">
                  {isOpen ? '▴' : '▾'}
                </span>
              </span>
              {isOpen && <span className="story">{villagerStory(v)}</span>}
            </button>
          );
        })}
      </div>
      {rows.length > FIRST_ROWS && (
        <button className="btn ghost" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${rows.length} villagers`}
        </button>
      )}
    </section>
  );
}

/** The record of everyone the vampires have taken, newest first. Shown on the Town Hall's card. */
export function LostRecord({ lost }: { lost: LostVillager[] }) {
  const [all, setAll] = useState(false);
  const rows = [...lost].reverse();
  const shown = all ? rows : rows.slice(0, FIRST_ROWS);
  return (
    <div className="lost">
      <div className="lost-head">
        <b>The lost</b>
        <span className="muted">
          {rows.length ? `${rows.length} taken by the vampires` : 'Nobody yet. Keep it that way.'}
        </span>
      </div>
      {rows.length > 0 && (
        <>
          <div className="lost-row lost-cols" aria-hidden="true">
            <span>Name</span>
            <span className="right">Arrived</span>
            <span className="right">Died</span>
          </div>
          {shown.map((d, i) => (
            <div key={i} className="lost-row">
              <span className="name">{d.name}</span>
              <span className="right date">{shortDate(d.arrived)}</span>
              <span className="right died">{shortDate(d.died)}</span>
            </div>
          ))}
          {rows.length > FIRST_ROWS && (
            <button className="link" onClick={() => setAll(!all)}>
              {all ? 'Show fewer' : `Show all ${rows.length}`}
            </button>
          )}
        </>
      )}
    </div>
  );
}
