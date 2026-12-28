import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const Module = require("node:module");
const React = require("react");
const { act, create } = require("react-test-renderer");
const THREE = require("three");
const originalResolveFilename = Module._resolveFilename;

for (const extension of [".ts", ".tsx"]) {
  require.extensions[extension] = (module, filename) => {
    const output = ts.transpileModule(readFileSync(filename, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true
      },
      fileName: filename
    }).outputText;
    module._compile(output, filename);
  };
}
Module._resolveFilename = function resolveAlias(request, parent, isMain, options) {
  if (request.startsWith("@/")) {
    request = path.resolve(process.cwd(), request.slice(2));
  }
  return originalResolveFilename.call(this, request, parent, isMain, options);
};

let viewMode = "split";
let rendererAttempts = 0;
const store = {
  entities: [], layers: [], selectedIds: [],
  setSelectedIds() {},
  setViewMode(mode) { viewMode = mode; },
  terrain: { enabled: false },
  plantingSettings: { growthYears: 5 },
  renderSettings: { preset: "daylight", quality: "high" }
};
// Isolate the real viewport from project persistence and emulate a browser
// whose canvas refuses all WebGL contexts.
const storePath = require.resolve("@/stores/projectStore");
require.cache[storePath] = { id: storePath, filename: storePath, loaded: true,
  exports: { useProjectStore: () => store } };
globalThis.document = {
  createElementNS() {
    rendererAttempts += 1;
    return {
      style: {},
      addEventListener() {},
      removeEventListener() {},
      getContext() { return null; }
    };
  }
};

const { ThreeViewport } = require("@/components/render/ThreeViewport");
const mount = { clientWidth: 800, clientHeight: 600 };
const renderStudio = () => React.createElement("main", null,
  React.createElement("div", { id: "2d-editor" }),
  React.createElement(ThreeViewport)
);
const originalError = console.error;
const originalWarn = console.warn;
let tree;
try {
  // Expected Three.js diagnostics for a failed context.
  console.error = (...args) => {
    if (!String(args[0]).includes("THREE.WebGLRenderer: Error creating WebGL context")) originalError(...args);
  };
  console.warn = (...args) => {
    if (!String(args[0]).includes("AL Green: 3D-Renderer")) originalWarn(...args);
  };
  act(() => { tree = create(renderStudio(), { createNodeMock: () => mount }); });
  assert.equal(rendererAttempts, 1, "WebGL must be attempted once");
  assert.equal(tree.root.findByProps({ role: "status" }).findByType("strong").children[0], "3D-Ansicht nicht verfügbar");
  assert.equal(tree.root.findByProps({ id: "2d-editor" }).type, "div", "2D must remain mounted");
  act(() => { tree.root.findByType("button").props.onClick(); });
  assert.equal(viewMode, "2d", "Fallback button must select the 2D editor");
  store.selectedIds = ["changed-selection"];
  act(() => { tree.update(renderStudio()); });
  assert.equal(rendererAttempts, 1, "Project updates must not retry failed WebGL initialization");
  act(() => { tree.unmount(); });
  act(() => { tree = create(renderStudio(), { createNodeMock: () => mount }); });
  assert.equal(rendererAttempts, 2, "Reopening the viewport must allow a retry");
  act(() => { tree.unmount(); });
  tree = undefined;

  // Verify the normal renderer path with a renderer double and real Three.js
  // scene objects. No GPU is required by CI.
  const originalRenderer = THREE.WebGLRenderer;
  let attached = false;
  let rendered = false;
  let disposed = false;
  let cancelled = false;
  const canvas = { addEventListener() {}, removeEventListener() {} };
  const normalMount = {
    clientWidth: 800, clientHeight: 600,
    appendChild(child) { assert.equal(child, canvas); attached = true; },
    replaceChildren() { attached = false; }
  };
  THREE.WebGLRenderer = class {
    domElement = canvas;
    shadowMap = {};
    setPixelRatio() {}
    setSize() {}
    render() { rendered = true; }
    dispose() { disposed = true; }
  };
  globalThis.devicePixelRatio = 1;
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => { cancelled = true; };
  try {
    act(() => { tree = create(renderStudio(), { createNodeMock: () => normalMount }); });
    assert.ok(attached && rendered, "Working renderer must attach and render");
    assert.equal(tree.root.findAllByProps({ role: "status" }).length, 0, "No fallback when renderer works");
    act(() => { tree.unmount(); });
    tree = undefined;
    assert.ok(disposed && cancelled && !attached, "Normal renderer must be cleaned up on unmount");
  } finally {
    THREE.WebGLRenderer = originalRenderer;
  }
} finally {
  if (tree) act(() => { tree.unmount(); });
  console.error = originalError;
  console.warn = originalWarn;
}

console.log("WebGL: fehlenden Kontext, 2D-Wechsel, erneuten Versuch und normalen Renderpfad erfolgreich geprüft.");
