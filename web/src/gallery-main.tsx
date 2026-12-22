import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { Gallery } from './ui/Gallery.tsx';
import { Toaster } from './ui/index.ts';

// Temporary entry: until routing is ready, the gallery and shell preview open from here.
createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <Gallery />
    <Toaster />
  </StrictMode>,
);
