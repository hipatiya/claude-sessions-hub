import * as vscode from 'vscode';
import { TagSelection } from './tags';
import { TagSelectionStore, SearchStore } from './sessionTree';

/** Data the Filter webview needs to render the tag chips. */
export interface TagData {
  all: number;
  tags: Array<{ tag: string; count: number }>;
  untagged: number;
}

export interface TagDataSource {
  tagData(): Promise<TagData>;
}

/**
 * Top panel webview: a search box that filters the *tag chips* (handy when
 * there are many tags) plus the chips themselves. Clicking a chip sets the
 * active tag filter for the Sessions tree below.
 */
export class FilterViewProvider implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;

  constructor(
    private readonly selection: TagSelectionStore,
    private readonly source: TagDataSource
  ) {}

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = { enableScripts: true };
    view.webview.html = this.html();
    view.webview.onDidReceiveMessage((msg) => {
      if (!msg) {
        return;
      }
      if (msg.type === 'ready') {
        void this.update();
      } else if (msg.type === 'select') {
        this.selection.set((msg.selection as TagSelection) ?? { kind: 'all' });
      }
    });
    view.onDidDispose(() => {
      this.view = undefined;
    });
    void this.update();
  }

  async update(): Promise<void> {
    if (!this.view) {
      return;
    }
    const data = await this.source.tagData();
    void this.view.webview.postMessage({
      type: 'state',
      data,
      selection: this.selection.get(),
    });
  }

  private html(): string {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>
  body { padding: 8px; font-family: var(--vscode-font-family); color: var(--vscode-foreground); }
  #tagq {
    width: 100%; box-sizing: border-box; padding: 4px 8px; margin-bottom: 8px;
    color: var(--vscode-input-foreground); background: var(--vscode-input-background);
    border: 1px solid var(--vscode-input-border, transparent); border-radius: 4px; outline: none;
  }
  #tagq:focus { border-color: var(--vscode-focusBorder); }
  .chips { display: flex; flex-wrap: wrap; gap: 4px; }
  .chip {
    cursor: pointer; border: none; border-radius: 10px; padding: 2px 9px; font-size: 0.85em;
    background: var(--vscode-badge-background); color: var(--vscode-badge-foreground);
  }
  .chip.active { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
  .chip .count { opacity: 0.7; margin-left: 4px; }
  .hint { color: var(--vscode-descriptionForeground); font-size: 0.85em; padding: 2px; }
</style>
</head>
<body>
  <input id="tagq" type="text" placeholder="Search tags…" />
  <div class="chips" id="chips"></div>

  <script>
    const vscode = acquireVsCodeApi();
    const tagq = document.getElementById('tagq');
    const chips = document.getElementById('chips');
    let state = { data: { all: 0, tags: [], untagged: 0 }, selection: { kind: 'all' } };

    tagq.addEventListener('input', render);

    function sameSel(a, b) {
      if (a.kind !== b.kind) return false;
      return a.kind === 'tag' ? a.tag === b.tag : true;
    }
    function chip(label, sel, count) {
      const b = document.createElement('button');
      b.className = 'chip' + (sameSel(sel, state.selection) ? ' active' : '');
      b.innerHTML = escapeHtml(label) + (count != null ? ' <span class="count">' + count + '</span>' : '');
      b.addEventListener('click', () => vscode.postMessage({ type: 'select', selection: sel }));
      chips.appendChild(b);
    }
    function render() {
      const f = tagq.value.trim().toLowerCase();
      chips.innerHTML = '';
      chip('All', { kind: 'all' }, state.data.all);
      const visible = state.data.tags.filter((t) => !f || t.tag.toLowerCase().includes(f));
      for (const t of visible) chip(t.tag, { kind: 'tag', tag: t.tag }, t.count);
      if (state.data.tags.length === 0) {
        const h = document.createElement('span');
        h.className = 'hint';
        h.textContent = 'Tag a workspace below to filter here';
        chips.appendChild(h);
      } else if (state.data.untagged > 0 && !f) {
        chip('Untagged', { kind: 'untagged' }, state.data.untagged);
      }
    }

    window.addEventListener('message', (e) => {
      if (e.data && e.data.type === 'state') {
        state = { data: e.data.data, selection: e.data.selection || { kind: 'all' } };
        render();
      }
    });

    function escapeHtml(s) {
      return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    render();
    vscode.postMessage({ type: 'ready' });
  </script>
</body>
</html>`;
  }
}

/**
 * Slim webview sitting directly above the Sessions tree: an always-visible
 * search box that filters the sessions live as you type.
 */
export class SessionSearchViewProvider implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;

  constructor(private readonly search: SearchStore) {}

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = { enableScripts: true };
    view.webview.html = this.html();
    view.webview.onDidReceiveMessage((msg) => {
      if (!msg) {
        return;
      }
      if (msg.type === 'ready') {
        this.update();
      } else if (msg.type === 'search') {
        this.search.set(typeof msg.query === 'string' ? msg.query : '');
      }
    });
    view.onDidDispose(() => {
      this.view = undefined;
    });
    void this.update();
  }

  /** Keep the box in sync when the query is changed programmatically. */
  update(): void {
    void this.view?.webview.postMessage({ type: 'query', query: this.search.get() });
  }

  private html(): string {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>
  body { padding: 6px 8px; font-family: var(--vscode-font-family); }
  .wrap { position: relative; }
  #q {
    width: 100%; box-sizing: border-box; padding: 4px 24px 4px 8px;
    color: var(--vscode-input-foreground); background: var(--vscode-input-background);
    border: 1px solid var(--vscode-input-border, transparent); border-radius: 4px; outline: none;
  }
  #q:focus { border-color: var(--vscode-focusBorder); }
  #clear {
    position: absolute; right: 6px; top: 50%; transform: translateY(-50%); cursor: pointer;
    color: var(--vscode-descriptionForeground); display: none; border: none; background: none;
    font-size: 14px; line-height: 1; padding: 0;
  }
  #clear.show { display: block; }
</style>
</head>
<body>
  <div class="wrap">
    <input id="q" type="text" placeholder="Search sessions…" />
    <button id="clear" title="Clear search">×</button>
  </div>

  <script>
    const vscode = acquireVsCodeApi();
    const q = document.getElementById('q');
    const clear = document.getElementById('clear');
    let timer;
    function emit() {
      clear.classList.toggle('show', q.value.length > 0);
      clearTimeout(timer);
      timer = setTimeout(() => vscode.postMessage({ type: 'search', query: q.value }), 120);
    }
    q.addEventListener('input', emit);
    clear.addEventListener('click', () => { q.value = ''; emit(); q.focus(); });
    window.addEventListener('message', (e) => {
      if (e.data && e.data.type === 'query' && document.activeElement !== q) {
        q.value = e.data.query || '';
        clear.classList.toggle('show', q.value.length > 0);
      }
    });

    vscode.postMessage({ type: 'ready' });
  </script>
</body>
</html>`;
  }
}
