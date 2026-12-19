// Do not import `../index.css` here — Tailwind cold compile wedges the Vite child
// and 502s this module, leaving the splash stuck. Full CSS loads with `main.tsx`.
import { attachBootSplashOrbit } from './bootSplashOrbitPaint';

attachBootSplashOrbit();
