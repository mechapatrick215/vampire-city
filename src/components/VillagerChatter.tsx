import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import commentsText from '../content/villager-comments.md?raw';
import { FIRST_MS, GAP_MS, parseComments, pickComment, SHOW_MS, SPEAKER_FOR, TYPE_MS, type TownTopic } from '../engine/chatter';
import type { Color, CrowdKind, TownNews } from '../engine/types';

const BOOK = parseComments(commentsText);
/** Space kept between the speech box and the edge of the map, in pixels. */
const EDGE = 6;
/** Gap between the speech box and the speaker's head. */
const LIFT = 6;

interface Props {
  mapRef: RefObject<HTMLDivElement | null>;
  /** The villager pictures on the map, by crowd index. */
  speakers: RefObject<(HTMLElement | null)[]>;
  /** Role of each villager in the crowd (null = ordinary villager). */
  roles: (CrowdKind | null)[];
  color: Color;
  today: string;
  news: TownNews[];
  /** Who is saying it, by the speaker's role and look (true = a woman's sprite, null = can't tell). */
  nameFor?: (role: CrowdKind | null, female: boolean | null) => string | null;
  /** Man or woman for each villager in the crowd, where the sprite shows it. */
  female?: (boolean | null)[];
  /** The ship is away fetching settlers. */
  newcomers?: boolean;
  /** Settlers landed today. */
  arrivals?: boolean;
}

interface Saying {
  who: number;
  text: string;
  shown: number;
  name: string | null;
}

/**
 * One villager at a time says something above their head: typed out letter by letter,
 * kept for 5 seconds, then a 15 second pause before the next. The speaker stops walking while talking.
 */
export default function VillagerChatter({ mapRef, speakers, roles, color, today, news, nameFor, female, newcomers, arrivals }: Props) {
  const [say, setSay] = useState<Saying | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number; tail: number; below: boolean } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const live = useRef({ roles, color, today, news, nameFor, female, newcomers, arrivals });
  live.current = { roles, color, today, news, nameFor, female, newcomers, arrivals };
  const newsKey = news.map((n) => `${n.kind}:${n.change}`).join(',');

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let paused: HTMLElement | null = null;
    let count = 0;
    const recent: string[] = [];
    const later = (fn: () => void, ms: number) => {
      timer = setTimeout(fn, ms);
    };
    const release = () => {
      if (paused) paused.style.animationPlayState = '';
      paused = null;
    };

    const next = () => {
      const { roles: crowd, color: c, today: d, news: n } = live.current;
      const els = speakers.current ?? [];
      // The Coven's witches keep to themselves.
      const present = crowd.map((_, i) => i).filter((i) => els[i] && crowd[i] !== 'coven');
      if (!present.length) return later(next, GAP_MS);
      const who = present[Math.floor(Math.random() * present.length)];
      const role = crowd[who];
      // Witches or prospectors walking the town give the villagers something to talk about.
      const topics: TownTopic[] = [];
      if (crowd.includes('coven')) topics.push('witches');
      if (crowd.includes('outpost')) topics.push('prospectors');
      const speaker = role && role !== 'coven' ? SPEAKER_FOR[role] : 'villager';
      const line = pickComment(BOOK, speaker, { color: c, today: d, news: n, count, topics, newcomers: live.current.newcomers, arrivals: live.current.arrivals }, Math.random, recent);
      if (!line) return;
      count++;
      recent.push(line.text);
      if (recent.length > 40) recent.shift();

      paused = els[who] ?? null;
      if (paused) paused.style.animationPlayState = 'paused';
      setPos(null);
      const name = live.current.nameFor?.(role, live.current.female?.[who] ?? null) ?? null;
      setSay({ who, text: line.text, shown: 0, name });

      let k = 0;
      const type = () => {
        k++;
        setSay((s) => (s ? { ...s, shown: k } : s));
        if (k < line.text.length) later(type, TYPE_MS);
        else
          later(() => {
            setSay(null);
            release();
            later(next, GAP_MS);
          }, SHOW_MS);
      };
      later(type, TYPE_MS);
    };

    later(next, FIRST_MS);
    return () => {
      clearTimeout(timer);
      release();
      setSay(null);
    };
    // Start over when the mood or the news changes; crowd changes are read live.
  }, [color, today, newsKey, speakers, arrivals]);

  // Place the box above the speaker, kept inside the map.
  useLayoutEffect(() => {
    if (!say) return;
    const map = mapRef.current;
    const el = speakers.current?.[say.who];
    const b = box.current;
    if (!map || !el || !b) return;
    const m = map.getBoundingClientRect();
    const v = el.getBoundingClientRect();
    const w = b.offsetWidth;
    const h = b.offsetHeight;
    const cx = v.left + v.width / 2 - m.left;
    const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
    const left = clamp(cx - w / 2, EDGE, m.width - w - EDGE);
    let top = v.top - m.top - h - LIFT;
    let below = false;
    if (top < EDGE) {
      // No room above (speaker near the top of the map): say it below their feet instead.
      top = v.bottom - m.top + LIFT;
      below = true;
    }
    top = clamp(top, EDGE, m.height - h - EDGE);
    setPos({ left, top, tail: clamp(cx - left, 10, w - 10), below });
    // Only re-measure for a new comment: the box is full size from the first letter.
  }, [say?.who, say?.text]);

  if (!say) return null;
  return (
    <div
      ref={box}
      className={`chatter${pos?.below ? ' below' : ''}`}
      style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos ? 'visible' : 'hidden', '--tail': `${pos?.tail ?? 0}px` } as React.CSSProperties}
      role="status"
      aria-live="polite"
    >
      <span>{say.text.slice(0, say.shown)}</span>
      {/* the rest of the line, invisible, so the box doesn't grow while typing */}
      <span className="chatter-rest" aria-hidden="true">
        {say.text.slice(say.shown)}
      </span>
      {say.name && <span className="chatter-who">{say.name}</span>}
    </div>
  );
}
