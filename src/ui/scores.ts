// The scores on one climb: everybody's counted run, best first, with the player's own
// among them.
import { ghostSprite } from '../scene/ghost.ts';
import type { Look } from '../shared/look.ts';
import { dailySeed } from '../shared/run.ts';
import type { Route } from '../shared/run.ts';
import { listScores, shownRows } from '../shared/standing.ts';
import type { Score } from '../shared/standing.ts';
import { avatarImg, myAvatar } from './avatar.ts';
import { el } from './dom.ts';
import { routeName } from './names.ts';

/** A player's king, small, for their row. */
function kingPicture(look: Look): HTMLCanvasElement {
  const sprite = ghostSprite(look);
  const h = 30;
  const w = Math.round((h * sprite.width) / sprite.height);
  const canvas = el('canvas', { width: w * 2, height: h * 2 });
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  canvas.getContext('2d')?.drawImage(sprite, 0, 0, w * 2, h * 2);
  return canvas;
}

export class ScoresSheet {
  readonly el: HTMLElement;
  onClose: () => void = () => {};

  private title: HTMLElement;
  private list: HTMLElement;
  private note: HTMLElement;

  constructor() {
    this.title = el('h2');
    this.list = el('div', { class: 'scores-list' });
    this.note = el('p', { class: 'fine' });
    const done = el('button', { class: 'btn gold', text: 'Done' });
    done.addEventListener('click', () => this.onClose());
    this.el = el('div', { class: 'paper sheet scores' }, [
      this.title,
      el('p', { class: 'fine lead', text: "Everyone's highest floor on their first run." }),
      this.list,
      this.note,
      done,
    ]);
  }

  /**
   * `others`: the other players' counted scores on the climb. `mine`: the player's own, or
   * null if they have not played it. `standIns`: the others are bots (the demo).
   */
  show(route: Route, others: Score[], mine: { floor: number; look: Look } | null, standIns: boolean): void {
    const today = route.kind === 'daily' && route.date === dailySeed().date;
    this.title.textContent = today ? "Today's scores" : routeName(route);

    const scores = listScores(others, mine && { ...mine, avatar: myAvatar() });
    const at = scores.findIndex((row) => row.me);
    let own: HTMLElement | null = null;
    this.list.replaceChildren(
      ...shownRows(scores.length, at).map((index) => {
        if (index < 0) return el('div', { class: 'scores-gap', text: '…' });
        const score = scores[index];
        const row = el('div', { class: `scores-row${score.me ? ' me' : ''}${score.rank <= 3 ? ` top top-${score.rank}` : ''}` }, [
          el('span', { class: 'rank', text: String(score.rank) }),
          // Their Reddit avatar where they have one, or else their king.
          score.avatar
            ? avatarImg(score.avatar, 28, () => (score.look ? kingPicture(score.look) : el('span')))
            : score.look
              ? kingPicture(score.look)
              : el('span'),
          el('span', { class: 'name', text: score.name }),
          el('span', { class: 'fl', text: String(score.floor) }),
        ]);
        if (score.me) own = row;
        return row;
      }),
    );

    const notes: string[] = [];
    if (!mine) notes.push('Your first run on this one is the one that counts.');
    if (standIns && others.length) notes.push('In the demo the other players are bots.');
    this.note.textContent = notes.join(' ');
    this.note.hidden = notes.length === 0;

    // Open with the player's own row in the middle. (Once it is laid out: the sheet may
    // only just be showing.)
    const mineRow = own as HTMLElement | null;
    this.list.scrollTop = 0;
    if (mineRow) {
      requestAnimationFrame(() => {
        this.list.scrollTop = mineRow.offsetTop - (this.list.clientHeight - mineRow.offsetHeight) / 2;
      });
    }
  }
}
