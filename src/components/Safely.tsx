/** If a part of Silo breaks while drawing, this shows instead of an empty window. What you made is saved as you go. */
import { Component, type ReactNode } from 'react';
import { flushSaves } from '../store';
import { flushStudio } from '../studio/state';

export class Safely extends Component<{ children: ReactNode }, { problem: string | null }> {
  state = { problem: null as string | null };
  static getDerivedStateFromError(e: unknown) { return { problem: String((e as Error)?.stack ?? e).slice(0, 4000) }; }
  componentDidCatch() { void flushSaves(); void flushStudio(); }
  render() {
    const { problem } = this.state;
    if (!problem) return this.props.children;
    return (
      <div data-broken className="fixed inset-0 grid place-items-center bg-bg text-fg">
        <div data-tauri-drag-region className="absolute inset-x-0 top-0 h-12" />
        <div role="alert" className="w-[400px] max-w-[calc(100vw-40px)]">
          <h1 className="text-big font-semibold">Something in Silo broke</h1>
          <p className="mt-1.5 text-title leading-[20px] text-muted">Your work is saved. Opening Silo again usually sorts it out.</p>
          <div className="mt-5 flex gap-2">
            <button autoFocus onClick={() => location.reload()} className="h-9 rounded-full bg-accent px-5 text-title font-medium text-(--on-accent) hover:brightness-110">Open again</button>
            <button onClick={(e) => { void navigator.clipboard.writeText(problem); e.currentTarget.textContent = 'Copied'; }} className="h-9 rounded-full px-4 text-title text-muted hover:bg-[var(--pill-on)] hover:text-fg">Copy the details</button>
          </div>
        </div>
      </div>
    );
  }
}
