import { useEffect, useRef } from 'react';
import * as monaco from 'monaco-editor';
// Worker files by their path in the package (esm/vs/...): the same in every monaco-editor version (0.4x to 0.5x),
// whatever the package's export map allows. Root-relative paths are not pre-bundled by Vite.
import EditorWorker from '/node_modules/monaco-editor/esm/vs/editor/editor.worker.js?worker';
import TsWorker from '/node_modules/monaco-editor/esm/vs/language/typescript/ts.worker.js?worker';

/**
 * Monaco editor (frozen choice: "JavaScript editor - Monaco") for Custom JavaScript steps.
 * Loaded on demand (React.lazy), bundled locally - no CDN. The `app` API is declared for IntelliSense.
 */
self.MonacoEnvironment = {
  getWorker(_, label) {
    return label === 'typescript' || label === 'javascript' ? new TsWorker() : new EditorWorker();
  },
};

const APP_API = `
/** The screen, as seen by a Custom JavaScript step. Every call can be awaited. */
declare const app: {
  /** Screen parameters, e.g. app.params.orderId */
  params: Record<string, any>;
  /** Data passed by the event that started the action, e.g. app.event.row */
  event: Record<string, any>;
  /** Component value by name ('orderTitle'), or a property ('ordersGrid.rows'). */
  get(target: string): Promise<any>;
  /** Changes a component value ('orderTitle') or property ('saveButton.text'). */
  set(target: string, value: any): Promise<void>;
  /** Screen variable by name (without var_). */
  getVar(name: string): Promise<any>;
  setVar(name: string, value: any): Promise<void>;
  /** App variable (shared by all screens) by name, e.g. 'cart'. */
  getAppVar(name: string): Promise<any>;
  setAppVar(name: string, value: any): Promise<void>;
  /** Runs a data source by its id (bnd_...); resolves true when it succeeded. */
  callDataSource(id: string): Promise<boolean>;
  navigate(routeName: string, params?: Record<string, any>): Promise<void>;
  back(): Promise<void>;
  /** Toast message. */
  showMessage(message: any, title?: string): Promise<void>;
  /** Dialog with an OK button; resolves when it is closed. */
  alert(message: any, title?: string): Promise<void>;
  /** OK / Cancel question; resolves true for OK. */
  confirm(message: any, title?: string): Promise<boolean>;
  /** Writes to the preview's step log. */
  log(...values: any[]): Promise<void>;
};
`;

let configured = false;
function configure() {
  if (configured) return;
  configured = true;
  const ts = monaco.typescript || (monaco.languages && monaco.languages.typescript);
  const js = ts && ts.javascriptDefaults;
  if (!js) return;
  // jsx: component code (Component Library editor, file path *.jsx) is React Native with JSX.
  js.setCompilerOptions({ target: ts.ScriptTarget?.ES2020 ?? 7, allowNonTsExtensions: true, checkJs: true, lib: ['es2020'], jsx: ts.JsxEmit?.React ?? 2 });
  // The code is the body of an async function: top-level await and return are fine.
  js.setDiagnosticsOptions({ noSemanticValidation: false, noSyntaxValidation: false, diagnosticCodesToIgnore: [1108, 1308, 1375, 1378, 80004, 80005, 7044] });
  js.addExtraLib(APP_API, 'ts:rnlcs/app-api.d.ts');
}

export default function CodeEditor({ value, onChange, readOnly = false, language = 'javascript', ariaLabel = 'Custom JavaScript', height = 320, path = null }) {
  const host = useRef(null);
  const editor = useRef(null);
  const latest = useRef(onChange);
  latest.current = onChange;

  useEffect(() => {
    if (language === 'javascript') configure();
    // path (e.g. file:///components/TextBox.jsx): the file type the editor checks the code as.
    const model = monaco.editor.createModel(value || '', language, path ? monaco.Uri.parse(path) : undefined);
    editor.current = monaco.editor.create(host.current, {
      model,
      readOnly,
      domReadOnly: readOnly,
      ariaLabel,
      automaticLayout: true,
      minimap: { enabled: false },
      fontSize: 13,
      lineNumbersMinChars: 3,
      scrollBeyondLastLine: false,
      tabSize: 2,
      wordWrap: 'on',
      fixedOverflowWidgets: true,
    });
    const sub = model.onDidChangeContent(() => latest.current?.(model.getValue()));
    return () => {
      sub.dispose();
      editor.current.dispose();
      model.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const model = editor.current && editor.current.getModel();
    if (model && value !== model.getValue()) model.setValue(value || '');
  }, [value]);

  useEffect(() => {
    if (editor.current) editor.current.updateOptions({ readOnly });
  }, [readOnly]);

  return <div ref={host} className="code-editor" style={{ height }} data-testid="code-editor" />;
}
