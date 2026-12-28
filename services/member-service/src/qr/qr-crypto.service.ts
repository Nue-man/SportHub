import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { Injectable, InternalServerErrorException } from '@nestjs/common';

export interface EncryptedQrPayload {
  encryptedToken: string; // base64 ciphertext
  encryptionIv: string; // base64 12-byte IV
  encryptionAuthTag: string; // base64 16-byte GCM auth tag
}

const ALGORITHM = 'aes-256-gcm';
const KEY_BYTES = 32;
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;
const TOKEN_BYTES = 32; // 256-bit CSPRNG opaque token

/**
 * Dual QR crypto utility:
 * - hashToken(): SHA-256 hex digest stored in qr_tokens.token_hash for scan verification.
 * - encryptToken() / decryptToken(): AES-256-GCM (12-byte random IV + 16-byte auth tag)
 *   stored in qr_tokens so authorized members can view their active QR on any device.
 *
 * Key lives ONLY in env var QR_ENCRYPTION_KEY (32-byte base64 or 64-char hex).
 * NEVER log or persist raw tokens or the encryption key.
 */
@Injectable()
export class QrCryptoService {
  private loadKey(): Buffer {
    const rawKey = process.env.QR_ENCRYPTION_KEY?.trim();
    if (!rawKey) {
      throw new InternalServerErrorException('QR_ENCRYPTION_KEY is not configured');
    }

    const key = /^[0-9a-fA-F]{64}$/.test(rawKey)
      ? Buffer.from(rawKey, 'hex')
      : Buffer.from(rawKey, 'base64');

    if (key.length !== KEY_BYTES) {
      throw new InternalServerErrorException(
        'QR_ENCRYPTION_KEY must decode to exactly 32 bytes (base64 or 64-char hex)',
      );
    }
    return key;
  }

  generateRawToken(): string {
    return randomBytes(TOKEN_BYTES).toString('base64url');
  }

  hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken, 'utf8').digest('hex');
  }

  encryptToken(rawToken: string): EncryptedQrPayload {
    const key = this.loadKey();
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_BYTES });

    const encrypted = Buffer.concat([cipher.update(rawToken, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();

    return {
      encryptedToken: encrypted.toString('base64'),
      encryptionIv: iv.toString('base64'),
      encryptionAuthTag: authTag.toString('base64'),
    };
  }

  decryptToken(payload: EncryptedQrPayload): string {
    const key = this.loadKey();
    const iv = Buffer.from(payload.encryptionIv, 'base64');
    const authTag = Buffer.from(payload.encryptionAuthTag, 'base64');
    const ciphertext = Buffer.from(payload.encryptedToken, 'base64');

    if (iv.length !== IV_BYTES || authTag.length !== AUTH_TAG_BYTES) {
      throw new InternalServerErrorException('Stored QR encryption metadata is invalid');
    }

    try {
      const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_BYTES });
      decipher.setAuthTag(authTag);
      const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      return decrypted.toString('utf8');
    } catch {
      // Do NOT include ciphertext, IV, tag, or token details in error messages.
      throw new InternalServerErrorException('Unable to decrypt QR token');
    }
  }
}
