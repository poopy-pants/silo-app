/** A few pointers for the canvas, the first time it opens with its examples on it. */
import { useEffect } from 'react';
import { Coach, type Step } from '../components/Tour';
import { useStore } from '../store';
import { endGuide, startGuide, useStudio } from './state';

const STEPS: Step[] = [
  { title: 'Add things', text: 'Pick a tool, then click where you want it. What’s here now are examples: move, change or delete them.', at: '[data-guide="tools"]' },
  { title: 'Bring in your images', text: 'Open your library at the side and drag pictures onto the canvas.', at: '[data-guide="library"]' },
  { title: 'Share it', text: 'In the menu under the workspace’s name: as a PDF, a picture, a web page anyone can open, or a board they can edit in Silo.', at: '[data-guide="workspace"]' },
  { title: 'Make it yours', text: 'Settings is in the same menu. Under Appearance, go light or dark and pick a colour, or take one from an image.', at: '[data-guide="workspace"]' },
];

export function Guide() {
  const n = useStudio((s) => s.guide), filled = useStudio((s) => s.filled);
  useEffect(() => {
    if (!filled) return;
    // a moment to see the canvas first, and never over something that's being asked
    const wait = setInterval(() => {
      const s = useStore.getState();
      if (s.info?.mode !== 'normal') return clearInterval(wait);
      if (!s.ready || s.confirm || s.configuring || s.menu || s.managing || s.tour !== null || useStudio.getState().guide !== null) return;
      clearInterval(wait);
      if (useStudio.getState().filled) startGuide();
    }, 900);
    return () => clearInterval(wait);
  }, [filled]);
  return n === null ? null : <Coach steps={STEPS} n={Math.min(n, STEPS.length - 1)} to={(guide) => useStudio.setState({ guide })} end={endGuide} />;
}
