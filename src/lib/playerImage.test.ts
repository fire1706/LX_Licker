import { describe, expect, it } from 'vitest';
import { MAX_UPLOADED_IMAGE_LENGTH, validatePlayerImageUrl } from './playerImage';

describe('validatePlayerImageUrl', () => {
  it('accepts empty values', () => {
    expect(validatePlayerImageUrl(undefined)).toBeNull();
    expect(validatePlayerImageUrl(null)).toBeNull();
    expect(validatePlayerImageUrl('')).toBeNull();
  });

  it('accepts http(s) links and uploaded images', () => {
    expect(validatePlayerImageUrl('https://example.com/a.jpg')).toBeNull();
    expect(validatePlayerImageUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg==')).toBeNull();
  });

  it('rejects other schemes, scripts and non-strings', () => {
    expect(validatePlayerImageUrl('javascript:alert(1)')).toMatch(/http/);
    expect(validatePlayerImageUrl('data:text/html;base64,PHA+')).toMatch(/http/);
    expect(validatePlayerImageUrl('data:image/svg+xml;base64,PHN2Zz4=')).toMatch(/http/);
    expect(validatePlayerImageUrl(42)).toMatch(/http/);
  });

  it('rejects oversized uploads', () => {
    const big = `data:image/jpeg;base64,${'A'.repeat(MAX_UPLOADED_IMAGE_LENGTH)}`;
    expect(validatePlayerImageUrl(big)).toMatch(/too large/);
  });
});
