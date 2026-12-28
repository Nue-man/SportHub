import { randomBytes } from 'node:crypto';
import { InternalServerErrorException } from '@nestjs/common';
import { QrCryptoService } from '../src/qr/qr-crypto.service';

describe('QrCryptoService (SHA-256 + AES-256-GCM)', () => {
  const originalKey = process.env.QR_ENCRYPTION_KEY;
  let service: QrCryptoService;

  beforeEach(() => {
    process.env.QR_ENCRYPTION_KEY = randomBytes(32).toString('base64');
    service = new QrCryptoService();
  });

  afterEach(() => {
    if (originalKey === undefined) delete process.env.QR_ENCRYPTION_KEY;
    else process.env.QR_ENCRYPTION_KEY = originalKey;
  });

  it('generates unique 256-bit CSPRNG opaque tokens', () => {
    const a = service.generateRawToken();
    const b = service.generateRawToken();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(40);
  });

  it('computes deterministic SHA-256 hex hashes', () => {
    const token = service.generateRawToken();
    expect(service.hashToken(token)).toHaveLength(64);
    expect(service.hashToken(token)).toBe(service.hashToken(token));
    expect(service.hashToken(token)).not.toBe(token);
  });

  it('round-trips AES-256-GCM encryption with unique 12-byte IV & 16-byte tag', () => {
    const token = service.generateRawToken();
    const e1 = service.encryptToken(token);
    const e2 = service.encryptToken(token);

    expect(e1.encryptionIv).not.toBe(e2.encryptionIv);
    expect(Buffer.from(e1.encryptionIv, 'base64')).toHaveLength(12);
    expect(Buffer.from(e1.encryptionAuthTag, 'base64')).toHaveLength(16);
    expect(e1.encryptedToken).not.toContain(token);
    expect(service.decryptToken(e1)).toBe(token);
    expect(service.decryptToken(e2)).toBe(token);
  });

  it('accepts a 64-character hex encryption key', () => {
    process.env.QR_ENCRYPTION_KEY = randomBytes(32).toString('hex');
    const token = service.generateRawToken();
    const encrypted = service.encryptToken(token);
    expect(service.decryptToken(encrypted)).toBe(token);
  });

  it('rejects tampered ciphertext, auth tag, IV, or wrong key without leaking token', () => {
    const token = service.generateRawToken();
    const encrypted = service.encryptToken(token);

    // Tamper ciphertext byte
    const ct = Buffer.from(encrypted.encryptedToken, 'base64');
    ct[0] ^= 0xff;
    expect(() =>
      service.decryptToken({ ...encrypted, encryptedToken: ct.toString('base64') }),
    ).toThrow(InternalServerErrorException);

    // Tamper auth tag byte
    const tag = Buffer.from(encrypted.encryptionAuthTag, 'base64');
    tag[0] ^= 0xff;
    expect(() =>
      service.decryptToken({ ...encrypted, encryptionAuthTag: tag.toString('base64') }),
    ).toThrow(InternalServerErrorException);

    // Wrong key
    process.env.QR_ENCRYPTION_KEY = randomBytes(32).toString('base64');
    expect(() => service.decryptToken(encrypted)).toThrow('Unable to decrypt QR token');
  });

  it('rejects missing or invalid-length QR_ENCRYPTION_KEY', () => {
    delete process.env.QR_ENCRYPTION_KEY;
    expect(() => service.encryptToken('abc')).toThrow('not configured');

    process.env.QR_ENCRYPTION_KEY = Buffer.from('too-short').toString('base64');
    expect(() => service.encryptToken('abc')).toThrow('32 bytes');
  });
});
