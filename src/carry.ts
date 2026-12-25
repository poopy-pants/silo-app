/** Pictures held over the sidebar, to be let go on a board or another place there. */
import { foldBoard, openPanel } from './store';

export class Carry {
  private over: HTMLElement | null = null;
  private timer = 0;

  /** The hand is here now. Says whether that's over the sidebar. */
  move(x: number, y: number): boolean {
    const el = document.elementFromPoint(x, y);
    const place = el?.closest<HTMLElement>('[data-drop], [data-spring]') ?? null;
    if (place !== this.over) {
      this.leave();
      this.over = place;
      if (place) place.dataset.over = 'true';
      // a collapsed board opens up after a moment, to reach the ones inside
      const id = place?.dataset.folded;
      if (id) this.timer = window.setTimeout(() => foldBoard(id, false), 650);
      // and so do the boards, held over their button
      if (place?.dataset.spring) this.timer = window.setTimeout(() => openPanel('boards'), 300);
    }
    return !!el?.closest('[data-hud="sidebar"]');
  }
  /** Let go. The place it was over. */
  end(): string | null {
    const place = this.over?.dataset.drop ?? null;
    this.leave();
    return place;
  }
  private leave() {
    clearTimeout(this.timer);
    if (this.over) delete this.over.dataset.over;
    this.over = null;
  }
}
