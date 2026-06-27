import * as vscode from 'vscode';
import { readSessionDetail, SessionMeta, SessionDetail } from './sessionReader';

let panel: vscode.WebviewPanel | undefined;

export async function showSessionDetail(session: SessionMeta): Promise<void> {
  const detail = await readSessionDetail(session.filePath);

  if (!panel) {
    panel = vscode.window.createWebviewPanel(
      'claudeSessionDetail',
      'Claude Session',
      vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true }
    );
    panel.onDidDispose(() => {
      panel = undefined;
    });
    panel.webview.onDidReceiveMessage((msg) => {
      if (msg && msg.command === 'resume') {
        vscode.commands.executeCommand('claudeSessionsHub.resumeNewWindow', {
          cwd: msg.cwd,
          sessionId: msg.sessionId,
        });
      }
    });
  }

  panel.title = detail.title.slice(0, 40) || 'Claude Session';
  panel.webview.html = renderHtml(detail);
  panel.reveal(vscode.ViewColumn.Active, false);
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderHtml(d: SessionDetail): string {
  const when = d.lastActivity ? new Date(d.lastActivity).toLocaleString() : 'unknown';
  const files =
    d.filesTouched.length > 0
      ? d.filesTouched.map((f) => `<li><code>${escapeHtml(f)}</code></li>`).join('')
      : '<li class="muted">No file edits recorded.</li>';
  const cwdJson = JSON.stringify(d.cwd);
  const idJson = JSON.stringify(d.id);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<style>
  body { font-family: var(--vscode-font-family); color: var(--vscode-foreground); padding: 16px 20px; }
  h1 { font-size: 1.2em; margin: 0 0 4px; }
  .meta { color: var(--vscode-descriptionForeground); font-size: 0.85em; margin-bottom: 16px; }
  .meta code { background: var(--vscode-textBlockQuote-background); padding: 1px 4px; border-radius: 3px; }
  h2 { font-size: 0.95em; text-transform: uppercase; letter-spacing: 0.04em; color: var(--vscode-descriptionForeground); margin: 20px 0 6px; }
  .prompt { white-space: pre-wrap; background: var(--vscode-textBlockQuote-background); border-left: 3px solid var(--vscode-textBlockQuote-border); padding: 8px 12px; border-radius: 4px; }
  ul { margin: 6px 0; padding-left: 18px; }
  li { margin: 2px 0; }
  .muted { color: var(--vscode-descriptionForeground); list-style: none; margin-left: -18px; }
  button { margin-top: 22px; padding: 8px 16px; font-size: 0.95em; cursor: pointer;
    background: var(--vscode-button-background); color: var(--vscode-button-foreground);
    border: none; border-radius: 4px; }
  button:hover { background: var(--vscode-button-hoverBackground); }
</style>
</head>
<body>
  <h1>${escapeHtml(d.title)}</h1>
  <div class="meta">
    <div>Workspace: <code>${escapeHtml(d.cwd)}</code></div>
    <div>Session: <code>${escapeHtml(d.id)}</code></div>
    <div>${d.messageCount} messages · last active ${escapeHtml(when)}</div>
  </div>

  <h2>First prompt</h2>
  <div class="prompt">${escapeHtml(d.firstPrompt || '(none)')}</div>

  <h2>Files touched (${d.filesTouched.length})</h2>
  <ul>${files}</ul>

  <button id="resume">Open in New Window &amp; Resume</button>

  <script>
    const vscode = acquireVsCodeApi();
    document.getElementById('resume').addEventListener('click', () => {
      vscode.postMessage({ command: 'resume', cwd: ${cwdJson}, sessionId: ${idJson} });
    });
  </script>
</body>
</html>`;
}
