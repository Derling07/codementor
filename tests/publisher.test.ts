import { describe, expect, it } from 'vitest';
import { COMMENT_MARKER } from '../src/comment/formatter.js';
import { upsertReviewComment } from '../src/comment/publisher.js';

describe('idempotent PR comment publisher', () => {
  const ctx = { owner: 'Derling07', repo: 'codementor', pullNumber: 7 };

  it('creates a new comment via POST when no marker comment exists', async () => {
    const methods: string[] = [];
    const mockFetch: typeof fetch = async (url, init) => {
      const method = init?.method ?? 'GET';
      methods.push(`${method} ${String(url)}`);
      if (method === 'GET') {
        return new Response(JSON.stringify([{ id: 1, body: 'comentario humano' }]), { status: 200 });
      }
      return new Response(JSON.stringify({ id: 99, html_url: 'https://github.com/Derling07/codementor/pull/7#issuecomment-99' }), {
        status: 201,
      });
    };

    const result = await upsertReviewComment(ctx, 'ghs_mocktoken123456', `${COMMENT_MARKER}\nhola`, mockFetch);
    expect(result.updated).toBe(false);
    expect(result.id).toBe(99);
    expect(methods[1]).toContain('POST');
  });

  it('updates the existing comment via PATCH when marker is present', async () => {
    const methods: string[] = [];
    const mockFetch: typeof fetch = async (url, init) => {
      const method = init?.method ?? 'GET';
      methods.push(`${method} ${String(url)}`);
      if (method === 'GET') {
        return new Response(
          JSON.stringify([{ id: 42, body: `${COMMENT_MARKER}\nversión anterior`, html_url: 'https://github.com/x#42' }]),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ id: 42, html_url: 'https://github.com/x#42' }), { status: 200 });
    };

    const result = await upsertReviewComment(ctx, 'ghs_mocktoken123456', `${COMMENT_MARKER}\nnueva versión`, mockFetch);
    expect(result.updated).toBe(true);
    expect(result.id).toBe(42);
    expect(methods[1]).toContain('PATCH');
    expect(methods[1]).toContain('/issues/comments/42');
  });
});
