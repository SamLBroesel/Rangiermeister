import { describe, expect, it, vi } from 'vitest';
import { DropboxClient, DropboxError, type TokenProvider } from '../src/sync/dropbox/api';
import { DropboxAuthError } from '../src/sync/dropbox/auth';
import {
  connectionTestPath,
  describeDropboxError,
  redirectUri,
  testDropboxConnection,
} from '../src/sync/dropbox/instance';

const tokens: TokenProvider = {
  getAccessToken: async () => 'token',
  refresh: async () => 'token',
};

function fakeDropbox() {
  const files = new Map<string, string>();
  const calls: string[] = [];
  const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const endpoint = url.replace(/^https:\/\/[^/]+\/2\//, '');
    calls.push(endpoint);
    const headers = new Headers(init?.headers);
    const arg = JSON.parse(headers.get('Dropbox-API-Arg') ?? 'null') as { path: string } | null;
    switch (endpoint) {
      case 'users/get_current_account':
        return Response.json({
          account_id: 'dbid:1',
          email: 'spieler@example.test',
          name: { display_name: 'Spieler' },
        });
      case 'files/list_folder':
        return Response.json({ entries: [], cursor: 'c', has_more: false });
      case 'files/upload':
        files.set(arg?.path ?? '', new TextDecoder().decode(init?.body as Uint8Array));
        return Response.json({ '.tag': 'file', name: 'verbindungstest.json' });
      case 'files/download':
        return new Response(files.get(arg?.path ?? '') ?? '', { status: 200 });
      default:
        return new Response('unbekannt', { status: 400 });
    }
  });
  return { client: new DropboxClient(tokens, fetchImpl as typeof fetch), files, calls };
}

describe('Dropbox-Verbindungsprüfung', () => {
  it('liest Konto und App-Ordner, schreibt und liest nur die eigene Testdatei', async () => {
    const { client, files, calls } = fakeDropbox();
    const result = await testDropboxConnection(client, () => '2026-12-11T10:00:00.000Z');
    expect(result).toEqual({
      accountName: 'Spieler',
      email: 'spieler@example.test',
      appFolderEntries: 0,
    });
    expect([...files.keys()]).toEqual([connectionTestPath]);
    expect(JSON.parse(files.get(connectionTestPath) ?? '{}')).toEqual({
      app: 'Rangiermeister',
      geprueftAm: '2026-12-11T10:00:00.000Z',
    });
    expect(calls).toEqual([
      'users/get_current_account',
      'files/list_folder',
      'files/upload',
      'files/download',
    ]);
  });

  it('meldet fehlende Berechtigungen verständlich', () => {
    const missingScope = new DropboxError('bad-request', 400, 'missing_scope/files.content.write');
    expect(describeDropboxError(missingScope)).toContain('Berechtigungen der Dropbox-App');
    expect(describeDropboxError(new DropboxError('network', 0, 'x'))).toContain('offline');
    expect(describeDropboxError(new DropboxAuthError('invalid_grant', ''))).toContain(
      'neu verbinden',
    );
  });

  it('verwendet das App-Verzeichnis als Rücksprungadresse', () => {
    const location = {
      origin: 'https://example.github.io',
      pathname: '/Rangiermeister/index.html',
    } as Location;
    expect(redirectUri(location)).toBe('https://example.github.io/Rangiermeister/');
  });
});
