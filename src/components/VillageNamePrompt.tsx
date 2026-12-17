import { useState } from 'react';
import type { Ctx } from '../App';
import { doNameVillage } from '../engine/game';

/**
 * Asks for the village's name. Shown on its own on first launch (and once for older saves);
 * `onDone` makes it a rename from Settings, which can be cancelled.
 */
export default function VillageNamePrompt({ ctx, onDone }: { ctx: Ctx; onDone?: () => void }) {
  const [name, setName] = useState(ctx.game.villageName ?? '');
  const save = () => {
    if (ctx.update((g) => doNameVillage(g, name))) onDone?.();
  };
  return (
    <div className="sheet-backdrop">
      <form
        className="sheet name-prompt"
        role="dialog"
        aria-modal="true"
        aria-label="Name your village"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <h3>{onDone ? 'Rename your village' : 'Name your village'}</h3>
        <p className="muted">{onDone ? 'The new name shows at the top of the town page.' : 'The settlers have landed. What will they call this place?'}</p>
        <input
          type="text"
          value={name}
          maxLength={30}
          autoFocus
          placeholder="e.g. Hollowmere"
          onChange={(e) => setName(e.target.value)}
          aria-label="Village name"
        />
        <button className="btn" type="submit" disabled={!name.trim()}>
          Save
        </button>
        {onDone && (
          <button className="btn ghost" type="button" onClick={onDone}>
            Cancel
          </button>
        )}
      </form>
    </div>
  );
}
