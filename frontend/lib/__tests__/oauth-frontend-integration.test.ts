/**
 * @jest-environment jsdom
 */

import {
  initiateGoogleOAuth,
  generateCodeVerifier,
  generateCodeChallenge,
  generateState,
  handleOAuthCallback,
  isFromOAuthFallback,
  clearOAuthFallback,
  prepareAuthFallback,
} from '../oauth';

// Mock crypto for consistent testing
const mockDigest = new ArrayBuffer(32);
const mockCrypto = {
  getRandomValues: jest.fn((arr: Uint8Array) => {
    for (let i = 0; i < arr.length; i++) {
      arr[i] = i % 256;
    }
    return arr;
  }),
  subtle: {
    digest: jest.fn(() => Promise.resolve(mockDigest)),
  },
};

Object.defineProperty(global, 'crypto', {
  value: mockCrypto,
});

// Mock sessionStorage
const mockSessionStorage = {
  store: {} as Record<string, string>,
  getItem: jest.fn((key: string) => mockSessionStorage.store[key] || null),
  setItem: jest.fn((key: string, value: string) => {
    mockSessionStorage.store[key] = value;
  }),
  removeItem: jest.fn((key: string) => {
    delete mockSessionStorage.store[key];
  }),
  clear: jest.fn(() => {
    mockSessionStorage.store = {};
  }),
};

Object.defineProperty(window, 'sessionStorage', {
  value: mockSessionStorage,
});

// Mock window.location
delete (window as unknown as { location: unknown }).location;
window.location = {
  href: '',
} as Location;

// Mock fetch
global.fetch = jest.fn();

describe('OAuth Frontend Integration', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSessionStorage.clear();
    window.location.href = '';
    (global.fetch as jest.Mock).mockClear();
  });

  describe('Google OAuth Initiation', () => {
    test('should generate and store PKCE parameters', async () => {
      await initiateGoogleOAuth();

      expect(mockSessionStorage.setItem).toHaveBeenCalledWith(
        'oauth_code_verifier',
        expect.any(String)
      );
      expect(mockSessionStorage.setItem).toHaveBeenCalledWith(
        'oauth_state',
        expect.any(String)
      );
    });

    test('should redirect to backend OAuth endpoint with correct parameters', async () => {
      await initiateGoogleOAuth();

      expect(window.location.href).toMatch(/^\/api\/auth\/google\?/);
      expect(window.location.href).toMatch(/state=/);
      expect(window.location.href).toMatch(/code_challenge=/);
      expect(window.location.href).toMatch(/code_challenge_method=S256/);
    });

    test('should generate unique code verifiers', () => {
      const verifier1 = generateCodeVerifier();
      const verifier2 = generateCodeVerifier();
      
      expect(verifier1).not.toBe(verifier2);
      expect(verifier1.length).toBeGreaterThan(40);
      expect(verifier2.length).toBeGreaterThan(40);
    });

    test('should generate code challenge from verifier', async () => {
      const verifier = 'test-code-verifier';
      const challenge = await generateCodeChallenge(verifier);
      
      expect(challenge).toBeDefined();
      expect(typeof challenge).toBe('string');
      expect(mockCrypto.subtle.digest).toHaveBeenCalledWith(
        'SHA-256',
        expect.any(Uint8Array)
      );
    });

    test('should generate unique state parameters', () => {
      const state1 = generateState();
      const state2 = generateState();
      
      expect(state1).not.toBe(state2);
      expect(state1.length).toBeGreaterThan(20);
      expect(state2.length).toBeGreaterThan(20);
    });

    test('should handle OAuth initiation errors', async () => {
      mockCrypto.subtle.digest.mockRejectedValue(new Error('Crypto error'));

      await expect(initiateGoogleOAuth()).rejects.toThrow('Failed to initiate Google OAuth flow');
    });
  });

  describe('OAuth Callback Handling', () => {
    beforeEach(() => {
      mockSessionStorage.store['oauth_code_verifier'] = 'test-verifier';
      mockSessionStorage.store['oauth_state'] = 'test-state';
    });

    test('should successfully exchange code for JWT', async () => {
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: () => Promise.resolve('jwt-token-123'),
      });

      const result = await handleOAuthCallback('auth-code', 'test-state');

      expect(result.jwt).toBe('jwt-token-123');
      expect(result.error).toBeNull();
      expect(global.fetch).toHaveBeenCalledWith('/api/auth/google/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: 'auth-code',
          code_verifier: 'test-verifier',
          state: 'test-state',
        }),
      });
    });

    test('should clean up session storage on successful callback', async () => {
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: () => Promise.resolve('jwt-token'),
      });

      await handleOAuthCallback('auth-code', 'test-state');

      expect(mockSessionStorage.removeItem).toHaveBeenCalledWith('oauth_code_verifier');
      expect(mockSessionStorage.removeItem).toHaveBeenCalledWith('oauth_state');
    });

    test('should handle state validation failure', async () => {
      const result = await handleOAuthCallback('auth-code', 'wrong-state');

      expect(result.jwt).toBeNull();
      expect(result.error).toEqual({
        code: 'invalid_state',
        message: 'Security validation failed. This may be due to a browser issue or security concern.',
        isRetryable: true,
        suggestedAction: 'Please try signing in again.'
      });
    });

    test('should handle missing code verifier', async () => {
      mockSessionStorage.store = { oauth_state: 'test-state' }; // Missing verifier

      const result = await handleOAuthCallback('auth-code', 'test-state');

      expect(result.jwt).toBeNull();
      expect(result.error).toEqual({
        code: 'missing_verifier',
        message: 'Authentication session expired or corrupted.',
        isRetryable: true,
        suggestedAction: 'Please try signing in again.'
      });
    });

    test('should handle backend error responses', async () => {
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: false,
        status: 400,
        json: () => Promise.resolve({
          error: 'email_exists',
          message: 'Email already exists'
        }),
      });

      const result = await handleOAuthCallback('auth-code', 'test-state');

      expect(result.jwt).toBeNull();
      expect(result.error).toEqual({
        code: 'email_exists',
        message: 'An account with this email already exists.',
        isRetryable: false,
        suggestedAction: 'Please try signing in with your email and password instead.'
      });
    });

    test('should retry on network errors', async () => {
      (global.fetch as jest.Mock)
        .mockRejectedValueOnce(new Error('Network error'))
        .mockRejectedValueOnce(new Error('Network error'))
        .mockResolvedValue({
          ok: true,
          json: () => Promise.resolve('jwt-token'),
        });

      const result = await handleOAuthCallback('auth-code', 'test-state');

      expect(result.jwt).toBe('jwt-token');
      expect(global.fetch).toHaveBeenCalledTimes(3);
    });

    test('should handle maximum retry attempts', async () => {
      (global.fetch as jest.Mock).mockRejectedValue(new Error('Network error'));

      const result = await handleOAuthCallback('auth-code', 'test-state');

      expect(result.jwt).toBeNull();
      expect(result.error?.code).toBe('network_error');
      expect(global.fetch).toHaveBeenCalledTimes(3); // MAX_RETRIES
    });
  });

  describe('OAuth Fallback Handling', () => {
    test('should detect OAuth fallback state', () => {
      mockSessionStorage.store['oauth_fallback'] = 'true';
      
      expect(isFromOAuthFallback()).toBe(true);
    });

    test('should not detect fallback when flag is missing', () => {
      expect(isFromOAuthFallback()).toBe(false);
    });

    test('should clear OAuth fallback flag', () => {
      mockSessionStorage.store['oauth_fallback'] = 'true';
      
      clearOAuthFallback();
      
      expect(mockSessionStorage.removeItem).toHaveBeenCalledWith('oauth_fallback');
    });

    test('should prepare auth fallback', () => {
      mockSessionStorage.store['oauth_code_verifier'] = 'verifier';
      mockSessionStorage.store['oauth_state'] = 'state';
      mockSessionStorage.store['oauth_error'] = 'error';
      
      prepareAuthFallback();
      
      expect(mockSessionStorage.removeItem).toHaveBeenCalledWith('oauth_code_verifier');
      expect(mockSessionStorage.removeItem).toHaveBeenCalledWith('oauth_state');
      expect(mockSessionStorage.removeItem).toHaveBeenCalledWith('oauth_error');
      expect(mockSessionStorage.setItem).toHaveBeenCalledWith('oauth_fallback', 'true');
    });
  });

  describe('Parameter Validation', () => {
    test('should validate URL parameters correctly', async () => {
      // Test with valid parameters
      mockSessionStorage.store['oauth_code_verifier'] = 'test-verifier';
      mockSessionStorage.store['oauth_state'] = 'test-state';
      
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: () => Promise.resolve('jwt-token'),
      });

      const result = await handleOAuthCallback('valid-code', 'test-state');
      expect(result.jwt).toBe('jwt-token');
    });

    test('should reject null or empty parameters', async () => {
      const result1 = await handleOAuthCallback('', 'test-state');
      const result2 = await handleOAuthCallback('test-code', '');
      
      expect(result1.error?.code).toBe('invalid_state');
      expect(result2.error?.code).toBe('invalid_state');
    });
  });

  describe('Integration Error Scenarios', () => {
    test('should handle corrupted session data', async () => {
      mockSessionStorage.store['oauth_code_verifier'] = 'verifier';
      mockSessionStorage.store['oauth_state'] = 'state';
      
      // Simulate corrupted response
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(null),
      });

      const result = await handleOAuthCallback('code', 'state');
      
      expect(result.jwt).toBeNull();
      expect(result.error?.code).toBe('invalid_response');
    });

    test('should handle unexpected callback errors', async () => {
      mockSessionStorage.store['oauth_code_verifier'] = 'verifier';
      mockSessionStorage.store['oauth_state'] = 'state';
      
      (global.fetch as jest.Mock).mockImplementation(() => {
        throw new Error('Unexpected error');
      });

      const result = await handleOAuthCallback('code', 'state');
      
      expect(result.jwt).toBeNull();
      expect(result.error?.code).toBe('callback_error');
      
      // Should clean up session on error
      expect(mockSessionStorage.removeItem).toHaveBeenCalledWith('oauth_code_verifier');
      expect(mockSessionStorage.removeItem).toHaveBeenCalledWith('oauth_state');
    });
  });
});