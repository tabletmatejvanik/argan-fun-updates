'use strict';

const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const https = require('https');
const crypto = require('crypto');

const MAX_UPLOAD_BYTES_DEFAULT = 1024 * 1024 * 1024; // 1 GiB
const CHANNELS = ['dev', 'beta', 'stable', 'backend', 'sdk'];
const CONFIG_FILE = path.join(os.homedir(), '.config', 'vsargan', 'config.json');

function loadCliConfig() {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    }
  } catch (_) {}
  return {};
}

function getSettings(secretToken) {
  const cfg = vscode.workspace.getConfiguration('vsargan');
  const cli = loadCliConfig();
  return {
    syncUrl: (cfg.get('syncUrl') || process.env.VSARGAN_SYNC_URL || cli.sync_url || '').replace(/\/+$/, ''),
    mcpUrl: (cfg.get('mcpUrl') || process.env.VSARGAN_MCP_URL || cli.mcp_url || 'https://argan.fun/api/mcp').replace(/\/+$/, ''),
    token: secretToken || process.env.VSARGAN_TOKEN || cli.sync_token || cli.mcp_token || '',
    defaultChannel: cfg.get('defaultChannel') || cli.default_channel || 'dev',
    maxUploadBytes: Number(cfg.get('maxUploadBytes') || MAX_UPLOAD_BYTES_DEFAULT),
    chunkSizeBytes: Math.max(1, Number(cfg.get('chunkSizeMB') || 8)) * 1024 * 1024,
    autoSyncOnSave: Boolean(cfg.get('autoSyncOnSave')),
    confirmStablePush: cfg.get('confirmStablePush') !== false,
  };
}

function parseJsonOrSse(raw) {
  const txt = String(raw || '').trim();
  if (!txt) return {};
  try { return JSON.parse(txt); } catch (_) {
    for (const line of txt.split(/\r?\n/)) {
      if (line.startsWith('data:')) {
        const part = line.slice(5).trim();
        if (part && part !== '[DONE]') {
          try { return JSON.parse(part); } catch (__) {}
        }
      }
    }
    return { raw: txt };
  }
}

function httpJson(urlStr, method, headers, bodyObj) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const mod = u.protocol === 'https:' ? https : http;
    const payload = bodyObj !== undefined ? Buffer.from(JSON.stringify(bodyObj), 'utf8') : null;
    const req = mod.request({
      hostname: u.hostname,
      port: u.port || (u.protocol === 'https:' ? 443 : 80),
      path: u.pathname + u.search,
      method,
      headers: Object.assign(
        {
          'Content-Type': 'application/json',
          'Accept': 'application/json, text/event-stream',
          'User-Agent': 'VSArgan/1.0 (VSCodium; +https://argan.fun)',
        },
        payload ? { 'Content-Length': payload.length } : {},
        headers || {}
      ),
      timeout: 60000,
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        const parsed = parseJsonOrSse(raw);
        if (res.statusCode >= 200 && res.statusCode < 300) resolve(parsed);
        else {
          let errMsg = (parsed && (parsed.error && (parsed.error.message || parsed.error) || parsed.message)) || raw.slice(0, 240);
          if (typeof errMsg === 'object') errMsg = JSON.stringify(errMsg);
          if (res.statusCode === 502) errMsg += ' (sync server offline — nech vsargan.syncUrl prázdné pro Remote MCP https://argan.fun/api/mcp)';
          else if (res.statusCode === 401) errMsg += ' (zkontroluj token přes "VSArgan: Set Server Token")';
          reject(new Error(`HTTP ${res.statusCode}: ${errMsg}`));
        }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(new Error('Request timed out')); });
    if (payload) req.write(payload);
    req.end();
  });
}

function httpBinaryPut(urlStr, headers, buf) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.request({
      hostname: u.hostname,
      port: u.port || (u.protocol === 'https:' ? 443 : 80),
      path: u.pathname + u.search,
      method: 'PUT',
      headers: Object.assign(
        {
          'Content-Type': 'application/octet-stream',
          'Content-Length': buf.length,
          'User-Agent': 'VSArgan/1.0 (VSCodium; +https://argan.fun)',
        },
        headers || {}
      ),
      timeout: 120000,
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        const parsed = parseJsonOrSse(raw);
        if (res.statusCode >= 200 && res.statusCode < 300) resolve(parsed);
        else reject(new Error(`HTTP ${res.statusCode}: ${(parsed && parsed.error) || raw.slice(0, 240)}`));
      });
    });
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('Chunk upload timed out')));
    req.write(buf);
    req.end();
  });
}

async function callMcpTool(settings, toolName, args) {
  if (!settings.token) {
    throw new Error('Missing token. Run "VSArgan: Set Server Token" or configure ~/.config/vsargan/config.json.');
  }
  const rpc = {
    jsonrpc: '2.0',
    id: Date.now(),
    method: 'tools/call',
    params: { name: toolName, arguments: args || {} },
  };
  const headers = { Authorization: `Bearer ${settings.token}`, 'X-Argan-MCP-Token': settings.token };
  const res = await httpJson(settings.mcpUrl, 'POST', headers, rpc);
  if (res.error) throw new Error(res.error.message || JSON.stringify(res.error));
  const result = res.result || {};
  const txt = result.content && result.content[0] && result.content[0].text;
  if (result.isError) throw new Error(txt || JSON.stringify(result));
  if (!txt) return result;
  try { return JSON.parse(txt); } catch (_) { return { text: txt }; }
}

async function apiListFiles(settings, channel, subpath) {
  if (settings.syncUrl) {
    const q = new URLSearchParams({ channel, subpath: subpath || '' });
    return httpJson(`${settings.syncUrl}/api/vsargan/list?${q}`, 'GET', { Authorization: `Bearer ${settings.token}` });
  }
  return callMcpTool(settings, 'argan_list_files', { channel, subpath: subpath || '', recursive: false });
}

async function apiReadFile(settings, channel, relPath) {
  if (settings.syncUrl) {
    const q = new URLSearchParams({ channel, path: relPath });
    return httpJson(`${settings.syncUrl}/api/vsargan/read?${q}`, 'GET', { Authorization: `Bearer ${settings.token}` });
  }
  return callMcpTool(settings, 'argan_read_file', { channel, rel_path: relPath });
}

async function apiPushText(settings, channel, relPath, content) {
  if (settings.syncUrl) {
    return httpJson(`${settings.syncUrl}/api/vsargan/write`, 'POST', { Authorization: `Bearer ${settings.token}` }, {
      channel, path: relPath, content, encoding: 'utf-8',
    });
  }
  if (!['dev', 'beta', 'stable'].includes(channel)) {
    throw new Error(`Channel "${channel}" requires VSArgan Sync Server (vsargan.syncUrl).`);
  }
  return callMcpTool(settings, 'argan_push_file', { channel, rel_path: relPath, content });
}

async function apiPromote(settings, fromCh, toCh, relPath) {
  if (settings.syncUrl) {
    return httpJson(`${settings.syncUrl}/api/vsargan/promote`, 'POST', { Authorization: `Bearer ${settings.token}` }, {
      from_channel: fromCh, to_channel: toCh, path: relPath,
    });
  }
  return callMcpTool(settings, 'argan_promote_file', { from_channel: fromCh, to_channel: toCh, rel_path: relPath });
}

async function apiDelete(settings, channel, relPath) {
  if (settings.syncUrl) {
    const q = new URLSearchParams({ channel, path: relPath });
    return httpJson(`${settings.syncUrl}/api/vsargan/file?${q}`, 'DELETE', { Authorization: `Bearer ${settings.token}` });
  }
  return callMcpTool(settings, 'argan_delete_file', { channel, rel_path: relPath });
}

async function apiReload(settings) {
  if (settings.syncUrl) {
    return httpJson(`${settings.syncUrl}/api/vsargan/reload`, 'POST', { Authorization: `Bearer ${settings.token}` }, {});
  }
  return callMcpTool(settings, 'argan_reload_backend', {});
}

async function computeFileSha256(filePath) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    const rs = fs.createReadStream(filePath);
    rs.on('data', (chunk) => h.update(chunk));
    rs.on('end', () => resolve(h.digest('hex')));
    rs.on('error', reject);
  });
}

async function uploadLargeChunked(settings, filePath, channel, relPath, progress, tokenCancel) {
  if (!settings.syncUrl) {
    throw new Error('1 GiB chunked upload requires VSArgan Sync Server (set vsargan.syncUrl).');
  }
  const stat = fs.statSync(filePath);
  if (stat.size > settings.maxUploadBytes) {
    throw new Error(`File exceeds limit (${stat.size} B > ${settings.maxUploadBytes} B = 1 GiB).`);
  }
  progress.report({ message: 'Calculating SHA-256...' });
  const sha256 = await computeFileSha256(filePath);
  const auth = { Authorization: `Bearer ${settings.token}` };
  const init = await httpJson(`${settings.syncUrl}/api/vsargan/upload/init`, 'POST', auth, {
    channel,
    path: relPath,
    size: stat.size,
    sha256,
    chunk_size: settings.chunkSizeBytes,
  });
  const uploadId = init.upload_id;
  const chunkSize = Number(init.chunk_size || settings.chunkSizeBytes);
  const totalChunks = Math.max(1, Math.ceil(stat.size / chunkSize));
  const received = new Set(init.received_chunks || []);

  const fd = fs.openSync(filePath, 'r');
  try {
    const startMs = Date.now();
    let uploadedBytes = 0;
    for (let idx = 0; idx < totalChunks; idx++) {
      if (tokenCancel.isCancellationRequested) {
        throw new Error('Upload cancelled by user.');
      }
      const offset = idx * chunkSize;
      const len = Math.min(chunkSize, stat.size - offset);
      if (received.has(idx)) {
        uploadedBytes += len;
        continue;
      }
      const buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, offset);
      await httpBinaryPut(
        `${settings.syncUrl}/api/vsargan/upload/${encodeURIComponent(uploadId)}/chunk/${idx}`,
        Object.assign({}, auth, { 'X-Chunk-Sha256': crypto.createHash('sha256').update(buf).digest('hex') }),
        buf
      );
      uploadedBytes += len;
      const elapsedSec = Math.max(0.05, (Date.now() - startMs) / 1000);
      const speed = (uploadedBytes / (1024 * 1024)) / elapsedSec;
      progress.report({
        increment: (len / Math.max(1, stat.size)) * 100,
        message: `${idx + 1}/${totalChunks} chunks (${speed.toFixed(1)} MB/s)`,
      });
    }
  } finally {
    fs.closeSync(fd);
  }

  progress.report({ message: 'Verifying SHA-256 and committing...' });
  return httpJson(`${settings.syncUrl}/api/vsargan/upload/${encodeURIComponent(uploadId)}/complete`, 'POST', auth, { sha256 });
}

const DEPLOY_CHANNELS = ['dev', 'beta', 'stable'];

class ArganTreeProvider {
  constructor(getTokFn, getActiveChannelFn) {
    this.getTokFn = getTokFn;
    this.getActiveChannelFn = getActiveChannelFn || (() => 'dev');
    this._onDidChangeTreeData = new vscode.EventEmitter();
    this.onDidChangeTreeData = this._onDidChangeTreeData.event;
  }
  refresh() { this._onDidChangeTreeData.fire(); }
  getTreeItem(el) { return el; }
  async getChildren(el) {
    if (!el) {
      const active = this.getActiveChannelFn();
      return CHANNELS.map((ch) => {
        const isActive = ch === active;
        const label = isActive ? `★ ${ch}` : ch;
        const item = new vscode.TreeItem(label, vscode.TreeItemCollapsibleState.Collapsed);
        item.contextValue = 'channel';
        item.channelName = ch;
        item.relPath = '';
        if (isActive) item.description = 'aktivní';
        item.iconPath = new vscode.ThemeIcon(ch === 'stable' ? 'shield' : (ch === 'backend' ? 'server' : 'folder'));
        return item;
      });
    }
    try {
      const settings = getSettings(await this.getTokFn());
      const res = await apiListFiles(settings, el.channelName, el.relPath);
      const entries = (res && res.entries) || [];
      return entries.map((ent) => {
        const isDir = ent.type === 'dir';
        const name = path.posix.basename(ent.path);
        const item = new vscode.TreeItem(name, isDir ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None);
        item.channelName = el.channelName;
        item.relPath = ent.path;
        item.contextValue = isDir ? 'remoteDir' : 'remoteFile';
        if (!isDir) {
          item.description = ent.size !== undefined ? `${(ent.size / 1024).toFixed(ent.size > 1024 ? 1 : 0)} KB` : '';
          item.command = { command: 'vsargan.openRemoteFile', title: 'Open', arguments: [item] };
          item.iconPath = new vscode.ThemeIcon('file-code');
        } else {
          item.iconPath = new vscode.ThemeIcon('folder');
        }
        return item;
      });
    } catch (err) {
      const errItem = new vscode.TreeItem(`⚠ ${err.message}`);
      errItem.tooltip = err.message;
      return [errItem];
    }
  }
}

function activate(context) {
  const remoteMap = new Map(); // localFilePath -> { channel, relPath }
  const out = vscode.window.createOutputChannel('VSArgan');

  const getTok = async () => (await context.secrets.get('vsargan.token')) || '';
  const getActiveChannel = () => {
    const saved = context.globalState.get('vsargan.activeChannel');
    if (DEPLOY_CHANNELS.includes(saved)) return saved;
    const cfgCh = getSettings('').defaultChannel;
    return DEPLOY_CHANNELS.includes(cfgCh) ? cfgCh : 'dev';
  };

  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  const updateStatusBar = (extraText) => {
    const ch = getActiveChannel();
    const label = ch.toUpperCase();
    statusBar.text = extraText || `$(zap) VSArgan: ${label} · 1 GiB`;
    statusBar.tooltip = `Aktivní kanál: ${ch} (klikni pro přepnutí dev / beta / stable)`;
    statusBar.backgroundColor = ch === 'stable'
      ? new vscode.ThemeColor('statusBarItem.warningBackground')
      : undefined;
  };
  statusBar.command = 'vsargan.selectChannel';
  updateStatusBar();
  statusBar.show();
  context.subscriptions.push(statusBar);

  const tree = new ArganTreeProvider(getTok, getActiveChannel);
  context.subscriptions.push(vscode.window.registerTreeDataProvider('vsargan.channelsView', tree));

  const pickChannelWithActive = async (placeHolder, includeBackend) => {
    const active = getActiveChannel();
    const list = includeBackend ? ['dev', 'beta', 'stable', 'backend'] : [...DEPLOY_CHANNELS];
    const ordered = [active, ...list.filter((c) => c !== active)];
    const descriptions = {
      dev: '/projekty/argan/frontend/dev',
      beta: '/projekty/argan/frontend/beta',
      stable: '/projekty/argan/frontend (produkce)',
      backend: '/projekty/argan/backend (--allow-backend)',
    };
    const items = ordered.map((ch) => ({
      label: ch === active ? `★ ${ch}` : ch,
      channel: ch,
      description: ch === active ? `aktivní · ${descriptions[ch]}` : descriptions[ch],
    }));
    const picked = await vscode.window.showQuickPick(items, { placeHolder });
    return picked ? picked.channel : null;
  };

  const cacheDir = path.join(os.homedir(), '.cache', 'vsargan', 'remote');

  context.subscriptions.push(
    vscode.commands.registerCommand('vsargan.selectChannel', async () => {
      const ch = await pickChannelWithActive('Vyber aktivní kanál VSArgan (dev / beta / stable)', false);
      if (!ch) return;
      await context.globalState.update('vsargan.activeChannel', ch);
      try {
        await vscode.workspace.getConfiguration('vsargan').update('defaultChannel', ch, vscode.ConfigurationTarget.Global);
      } catch (_) {}
      updateStatusBar();
      tree.refresh();
      const msg = ch === 'stable'
        ? 'VSArgan: Aktivní kanál přepnut na STABLE (produkce — zápisy vyžadují potvrzení).'
        : `VSArgan: Aktivní kanál přepnut na ${ch.toUpperCase()}.`;
      if (ch === 'stable') vscode.window.showWarningMessage(msg);
      else vscode.window.showInformationMessage(msg);
    }),
    vscode.commands.registerCommand('vsargan.setToken', async () => {
      const val = await vscode.window.showInputBox({
        prompt: 'Enter VSArgan Sync / Argan Remote MCP Bearer token (stored securely in SecretStorage)',
        password: true,
        ignoreFocusOut: true,
      });
      if (val !== undefined) {
        await context.secrets.store('vsargan.token', val.trim());
        vscode.window.showInformationMessage('VSArgan: Token saved in SecretStorage.');
        tree.refresh();
      }
    }),
    vscode.commands.registerCommand('vsargan.refreshTree', () => tree.refresh()),
    vscode.commands.registerCommand('vsargan.openRemoteFile', async (item) => {
      if (!item || !item.channelName || !item.relPath) return;
      try {
        const settings = getSettings(await getTok());
        const res = await apiReadFile(settings, item.channelName, item.relPath);
        if (!res || res.encoding === 'base64') {
          vscode.window.showWarningMessage(`VSArgan: ${item.relPath} is binary (base64). Use CLI to download.`);
          return;
        }
        const localPath = path.join(cacheDir, item.channelName, item.relPath);
        fs.mkdirSync(path.dirname(localPath), { recursive: true });
        fs.writeFileSync(localPath, res.content || '', 'utf8');
        remoteMap.set(localPath, { channel: item.channelName, relPath: item.relPath });
        const doc = await vscode.workspace.openTextDocument(localPath);
        await vscode.window.showTextDocument(doc);
        statusBar.text = `$(zap) VSArgan: ${item.channelName}/${item.relPath}`;
      } catch (err) {
        vscode.window.showErrorMessage(`VSArgan read failed: ${err.message}`);
      }
    }),
    vscode.commands.registerCommand('vsargan.pushActiveFile', async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showWarningMessage('VSArgan: No active editor file.');
        return;
      }
      await editor.document.save();
      const settings = getSettings(await getTok());
      const fp = editor.document.uri.fsPath;
      const mapped = remoteMap.get(fp);
      let channel = mapped ? mapped.channel : settings.defaultChannel;
      let relPath = mapped ? mapped.relPath : path.basename(fp);
      if (!mapped) {
        channel = await pickChannelWithActive(`Cílový kanál (aktivní: ${getActiveChannel()})`, true);
        if (!channel) return;
        relPath = await vscode.window.showInputBox({ prompt: 'Remote relative path', value: path.basename(fp) });
        if (!relPath) return;
      }
      if (channel === 'stable' && settings.confirmStablePush) {
        const ok = await vscode.window.showWarningMessage(`Push "${relPath}" directly to STABLE?`, { modal: true }, 'Push to STABLE');
        if (ok !== 'Push to STABLE') return;
      }
      try {
        const res = await apiPushText(settings, channel, relPath, editor.document.getText());
        out.appendLine(`[PUSH] ${channel}/${relPath} -> ${JSON.stringify(res)}`);
        vscode.window.showInformationMessage(`VSArgan: Pushed ${channel}/${relPath}`);
        tree.refresh();
      } catch (err) {
        vscode.window.showErrorMessage(`VSArgan push failed: ${err.message}`);
      }
    }),
    vscode.commands.registerCommand('vsargan.uploadLargeFile', async () => {
      const picks = await vscode.window.showOpenDialog({ canSelectMany: false, openLabel: 'Upload (max 1 GiB)' });
      if (!picks || !picks[0]) return;
      const filePath = picks[0].fsPath;
      const settings = getSettings(await getTok());
      const channel = await pickChannelWithActive(`Cílový kanál pro 1 GiB upload (aktivní: ${getActiveChannel()})`, true);
      if (!channel) return;
      const relPath = await vscode.window.showInputBox({ prompt: 'Remote path inside channel', value: `uploads/${path.basename(filePath)}` });
      if (!relPath) return;
      if (channel === 'stable' && settings.confirmStablePush) {
        const ok = await vscode.window.showWarningMessage(`Upload "${relPath}" directly to STABLE?`, { modal: true }, 'Upload');
        if (ok !== 'Upload') return;
      }
      try {
        const res = await vscode.window.withProgress({
          location: vscode.ProgressLocation.Notification,
          title: `VSArgan 1 GiB Upload: ${path.basename(filePath)}`,
          cancellable: true,
        }, (progress, cancel) => uploadLargeChunked(settings, filePath, channel, relPath, progress, cancel));
        out.appendLine(`[UPLOAD] ${channel}/${relPath} -> ${JSON.stringify(res)}`);
        vscode.window.showInformationMessage(`VSArgan: Uploaded ${channel}/${relPath} (SHA-256 verified)`);
        tree.refresh();
      } catch (err) {
        vscode.window.showErrorMessage(`VSArgan upload failed: ${err.message}`);
      }
    }),
    vscode.commands.registerCommand('vsargan.promoteActiveFile', async () => {
      const editor = vscode.window.activeTextEditor;
      const mapped = editor ? remoteMap.get(editor.document.uri.fsPath) : null;
      const fromCh = mapped ? mapped.channel : getActiveChannel();
      const relPath = mapped ? mapped.relPath : await vscode.window.showInputBox({ prompt: 'Relative path to promote' });
      if (!relPath) return;
      const toCh = await vscode.window.showQuickPick(['beta', 'stable', 'dev'].filter((c) => c !== fromCh), { placeHolder: `Promote ${fromCh}/${relPath} to...` });
      if (!toCh) return;
      try {
        const settings = getSettings(await getTok());
        await apiPromote(settings, fromCh, toCh, relPath);
        vscode.window.showInformationMessage(`VSArgan: Promoted ${fromCh}/${relPath} -> ${toCh}/${relPath}`);
        tree.refresh();
      } catch (err) {
        vscode.window.showErrorMessage(`VSArgan promote failed: ${err.message}`);
      }
    }),
    vscode.commands.registerCommand('vsargan.deleteRemoteFile', async (item) => {
      if (!item || !item.channelName || !item.relPath) return;
      const ok = await vscode.window.showWarningMessage(`Delete ${item.channelName}/${item.relPath}?`, { modal: true }, 'Delete');
      if (ok !== 'Delete') return;
      try {
        const settings = getSettings(await getTok());
        await apiDelete(settings, item.channelName, item.relPath);
        vscode.window.showInformationMessage(`VSArgan: Deleted ${item.channelName}/${item.relPath}`);
        tree.refresh();
      } catch (err) {
        vscode.window.showErrorMessage(`VSArgan delete failed: ${err.message}`);
      }
    }),
    vscode.commands.registerCommand('vsargan.reloadBackend', async () => {
      try {
        const settings = getSettings(await getTok());
        const res = await apiReload(settings);
        out.appendLine(`[RELOAD] ${JSON.stringify(res)}`);
        vscode.window.showInformationMessage('VSArgan: Backend reload signal sent.');
      } catch (err) {
        vscode.window.showErrorMessage(`VSArgan reload failed: ${err.message}`);
      }
    }),
    vscode.commands.registerCommand('vsargan.syncWorkspace', async () => {
      const ch = getActiveChannel();
      const term = vscode.window.createTerminal(`VSArgan Sync (${ch})`);
      term.show();
      term.sendText(`vsargan status && echo "Use: vsargan sync ./workspace --channel ${ch}"`);
    }),
    vscode.commands.registerCommand('vsargan.openTerminalAI', async () => {
      const term = vscode.window.createTerminal('VSArgan AI CLI');
      term.show();
      term.sendText('vsargan --help');
    }),
    vscode.workspace.onDidSaveTextDocument(async (doc) => {
      const settings = getSettings(await getTok());
      if (!settings.autoSyncOnSave) return;
      const mapped = remoteMap.get(doc.uri.fsPath);
      if (!mapped || mapped.channel === 'stable') return;
      try {
        await apiPushText(settings, mapped.channel, mapped.relPath, doc.getText());
        statusBar.text = `$(check) VSArgan synced: ${mapped.channel}/${mapped.relPath}`;
      } catch (err) {
        out.appendLine(`[AUTO-SYNC ERROR] ${err.message}`);
      }
    })
  );
}

function deactivate() {}

module.exports = { activate, deactivate };
