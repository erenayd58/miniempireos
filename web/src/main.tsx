import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import './styles.css';
import { Root } from './screens/Root.tsx';
import { Toaster } from './ui/index.ts';
import { Gallery } from './ui/Gallery.tsx';

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <Routes>
        <Route path="/galeri" element={<><Gallery /><Toaster /></>} />
        <Route path="*" element={<Root />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
