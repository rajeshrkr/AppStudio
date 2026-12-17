import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import 'bootstrap/dist/css/bootstrap.min.css';
import 'bootstrap-icons/font/bootstrap-icons.css';
import './shared/styles/theme.css';
import './shared/styles/density.css';
import './shared/styles/page-polish.css';
import './shared/styles/actions-polish.css';
import './shared/styles/professional-workspace.css';
import './shared/styles/admin-compact-workspace.css';
import './shared/styles/designer-workspace-compact.css';
import './shared/styles/laptop-fit.css';
import './shared/styles/studio-pro.css';
import App from './App';
import { AuthProvider } from './shared/auth/AuthContext';
import { ToastProvider } from './shared/components/feedback/ToastContext';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
