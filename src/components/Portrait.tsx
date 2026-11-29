import { giverPortrait } from '../art';
import { GIVERS } from '../engine/givers';
import type { GiverId } from '../engine/types';

/** A questgiver's face. Until their portrait is drawn, a villager from their building stands in. */
export default function Portrait({ id, className = '' }: { id: GiverId; className?: string }) {
  const p = giverPortrait(id);
  return <img src={p.src} alt={GIVERS[id].name} className={`portrait ${p.standIn ? 'stand-in' : ''} ${className}`} />;
}
