/** The icons a folder can wear. */
import { Bookmark, Briefcase, Camera, Clapperboard, Coffee, Gem, Heart, Home, Lightbulb, Music, Palette, PenTool, Plane, ShoppingBag, Sparkles, Star, Type, Users } from 'lucide-react';

export const ICONS = {
  star: Star, heart: Heart, bookmark: Bookmark, sparkles: Sparkles, lightbulb: Lightbulb, palette: Palette,
  pen: PenTool, type: Type, camera: Camera, film: Clapperboard, music: Music, gem: Gem,
  briefcase: Briefcase, people: Users, home: Home, plane: Plane, shop: ShoppingBag, coffee: Coffee,
} as const;
export type IconName = keyof typeof ICONS;
