/**
 * @jest-environment jsdom
 */

import {
  validateState,
  isOAuthRetryable,
  getOAuthErrorMessage,
  shouldFallbackToEmailAuth,
  clearOAuthSession,
  isOAuthFlowActive,
  storeOAuthError,
  getStoredOAuthError,
  clearStoredOAuthError,
  type OAuthError,
} from '../oauth';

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

describe('OAuth Error Handling', () => {
  beforeEach(() => {
    mockSessionStorage.clear();
    jest.clearAllMocks();
  });

  describe('State Validation', () => {
    test('should validate matching states', () => {
      expect(validateState('test_state', 'test_state')).toBe(true);
    });

    test('should reject mismatched states', () => {
      expect(validateState('wrong_state', 'test_state')).toBe(false);
    });

    test('should reject null states', () => {
      expect(validateState(null, 'test_state')).toBe(false);
      expect(validateState('test_state', null)).toBe(false);
      expect(validateState(null, null)).toBe(false);
    });
  });

  describe('Error Categorization', () => {
    test('should identify retryable errors', () => {
      const retryableError: OAuthError = {
        code: 'network_error',
        message: 'Network connection failed',
        isRetryable: true,
      };
      expect(isOAuthRetryable(retryableError)).toBe(true);
    });

    test('should identify non-retryable errors', () => {
      const nonRetryableError: OAuthError = {
        code: 'email_not_verified',
        message: 'Email not verified',
        isRetryable: false,
      };
      expect(isOAuthRetryable(nonRetryableError)).toBe(false);
    });

    test('should not retry email_exists errors even if marked retryable', () => {
      const emailExistsError: OAuthError = {
        code: 'email_exists',
        message: 'Email already exists',
        isRetryable: true, // Even if marked retryable
      };
      expect(isOAuthRetryable(emailExistsError)).toBe(false);
    });
  });

  describe('Error Messages', () => {
    test('should format error message with suggested action', () => {
      const error: OAuthError = {
        code: 'network_error',
        message: 'Network connection failed',
        isRetryable: true,
        suggestedAction: 'Please check your connection and try again.',
      };
      
      const message = getOAuthErrorMessage(error);
      expect(message).toBe('Network connection failed Please check your connection and try again.');
    });

    test('should format error message without suggested action', () => {
      const error: OAuthError = {
        code: 'unknown_error',
        message: 'An unknown error occurred',
        isRetryable: false,
      };
      
      const message = getOAuthErrorMessage(error);
      expect(message).toBe('An unknown error occurred');
    });
  });

  describe('Fallback Logic', () => {
    test('should recommend email auth fallback for specific errors', () => {
      const emailExistsError: OAuthError = {
        code: 'email_exists',
        message: 'Email already exists',
        isRetryable: false,
      };
      expect(shouldFallbackToEmailAuth(emailExistsError)).toBe(true);

      const emailNotVerifiedError: OAuthError = {
        code: 'email_not_verified',
        message: 'Email not verified',
        isRetryable: false,
      };
      expect(shouldFallbackToEmailAuth(emailNotVerifiedError)).toBe(true);

      const authFailedError: OAuthError = {
        code: 'authorization_failed',
        message: 'Authorization failed',
        isRetryable: true,
      };
      expect(shouldFallbackToEmailAuth(authFailedError)).toBe(true);
    });

    test('should not recommend email auth fallback for network errors', () => {
      const networkError: OAuthError = {
        code: 'network_error',
        message: 'Network connection failed',
        isRetryable: true,
      };
      expect(shouldFallbackToEmailAuth(networkError)).toBe(false);
    });
  });

  describe('Session Management', () => {
    test('should detect active OAuth flow', () => {
      mockSessionStorage.setItem('oauth_code_verifier', 'test_verifier');
      mockSessionStorage.setItem('oauth_state', 'test_state');
      
      expect(isOAuthFlowActive()).toBe(true);
    });

    test('should detect inactive OAuth flow', () => {
      expect(isOAuthFlowActive()).toBe(false);
      
      // Only one parameter present
      mockSessionStorage.setItem('oauth_code_verifier', 'test_verifier');
      expect(isOAuthFlowActive()).toBe(false);
    });

    test('should clear OAuth session', () => {
      mockSessionStorage.setItem('oauth_code_verifier', 'test_verifier');
      mockSessionStorage.setItem('oauth_state', 'test_state');
      
      clearOAuthSession();
      
      expect(mockSessionStorage.removeItem).toHaveBeenCalledWith('oauth_code_verifier');
      expect(mockSessionStorage.removeItem).toHaveBeenCalledWith('oauth_state');
    });
  });

  describe('Error Storage', () => {
    test('should store and retrieve OAuth error', () => {
      const error: OAuthError = {
        code: 'test_error',
        message: 'Test error message',
        isRetryable: true,
        suggestedAction: 'Try again',
      };

      storeOAuthError(error);
      const retrieved = getStoredOAuthError();

      expect(retrieved).toEqual(error);
    });

    test('should return null for non-existent stored error', () => {
      const retrieved = getStoredOAuthError();
      expect(retrieved).toBeNull();
    });

    test('should handle corrupted stored error data', () => {
      mockSessionStorage.setItem('oauth_error', 'invalid_json');
      const retrieved = getStoredOAuthError();
      expect(retrieved).toBeNull();
    });

    test('should clear stored OAuth error', () => {
      const error: OAuthError = {
        code: 'test_error',
        message: 'Test error message',
        isRetryable: true,
      };

      storeOAuthError(error);
      expect(getStoredOAuthError()).toEqual(error);

      clearStoredOAuthError();
      expect(getStoredOAuthError()).toBeNull();
    });
  });

  describe('Error Recovery Scenarios', () => {
    test('should handle complete OAuth failure recovery', () => {
      // Simulate OAuth flow start
      mockSessionStorage.setItem('oauth_code_verifier', 'test_verifier');
      mockSessionStorage.setItem('oauth_state', 'test_state');
      
      // Simulate error occurrence
      const error: OAuthError = {
        code: 'authorization_failed',
        message: 'Authorization failed',
        isRetryable: true,
        suggestedAction: 'Try email/password authentication',
      };
      
      storeOAuthError(error);
      
      // Verify error is stored and OAuth session is active
      expect(getStoredOAuthError()).toEqual(error);
      expect(isOAuthFlowActive()).toBe(true);
      
      // Clear session for recovery
      clearOAuthSession();
      
      // Verify cleanup
      expect(isOAuthFlowActive()).toBe(false);
      
      // Error should still be available for display
      expect(getStoredOAuthError()).toEqual(error);
      
      // Clear error after display
      clearStoredOAuthError();
      expect(getStoredOAuthError()).toBeNull();
    });

    test('should categorize errors for appropriate user guidance', () => {
      const testCases = [
        {
          error: { code: 'network_error', message: 'Network failed', isRetryable: true },
          shouldRetry: true,
          shouldFallback: false,
        },
        {
          error: { code: 'email_exists', message: 'Email exists', isRetryable: false },
          shouldRetry: false,
          shouldFallback: true,
        },
        {
          error: { code: 'rate_limit_exceeded', message: 'Rate limited', isRetryable: true },
          shouldRetry: true,
          shouldFallback: false,
        },
        {
          error: { code: 'email_not_verified', message: 'Email not verified', isRetryable: false },
          shouldRetry: false,
          shouldFallback: true,
        },
      ];

      testCases.forEach(({ error, shouldRetry, shouldFallback }) => {
        expect(isOAuthRetryable(error)).toBe(shouldRetry);
        expect(shouldFallbackToEmailAuth(error)).toBe(shouldFallback);
      });
    });
  });
});