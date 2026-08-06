import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { TrayWindow } from './components/TrayWindow';
import { ErrorBoundary } from './components/ErrorBoundary';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import JsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker';
import CssWorker from 'monaco-editor/esm/vs/language/css/css.worker?worker';
import HtmlWorker from 'monaco-editor/esm/vs/language/html/html.worker?worker';
import TypeScriptWorker from 'monaco-editor/esm/vs/language/typescript/ts.worker?worker';

self.MonacoEnvironment = {
  getWorker(_moduleId, label) {
    if (label === 'json') return new JsonWorker();
    if (label === 'css' || label === 'scss' || label === 'less') return new CssWorker();
    if (label === 'html' || label === 'handlebars' || label === 'razor') return new HtmlWorker();
    if (label === 'typescript' || label === 'javascript') return new TypeScriptWorker();
    return new EditorWorker();
  },
};

loader.config({ monaco });

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

let isTray = false;
try {
  // Check window label safely
  const currentWindow = getCurrentWindow();
  isTray = currentWindow.label === 'tray';
  if (isTray) {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
  }
} catch (e) {
  console.warn('Failed to get window label, defaulting to App', e);
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <ErrorBoundary>
      {isTray ? <TrayWindow /> : <App />}
    </ErrorBoundary>
  </React.StrictMode>
);
