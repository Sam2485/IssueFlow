import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

// Centralized CSS Design System (imported once in cascade order)
import './styles/variables.css';
import './styles/reset.css';
import './styles/typography.css';
import './styles/global.css';
import './styles/components.css';
import './styles/layout.css';
import './styles/utilities.css';
import './styles/auth.css';
import './styles/kanban.css';

import App from './App.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
