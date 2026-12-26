import { createRoot } from 'react-dom/client';
import { start } from './app';
import { App } from './ui/App';
import './ui/styles.css';

void start().finally(() => createRoot(document.getElementById('root')!).render(<App />));
