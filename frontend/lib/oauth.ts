/**
 * OAuth utilities for Google authentication
 * Implements PKCE (Proof Key for Code Exchange) flow for secure OAuth 2.0
 */

/**
 * Generate a cryptographically secure random string for PKCE code verifier
 * @param length - Length of the code verifier (43-128 characters)
 * @returns Base64URL encoded random string
 */
export function generateCodeVerifier(length: number = 128): string {
  const array = new Uint8Array(length);
  crypto.getRandomValues(array);
  return base64URLEncode(array);
}

/**
 * Generate code challenge from code verifier using SHA256
 * @param codeVerifier - The code verifier string
 * @returns Base64URL encoded SHA256 hash of the code verifier
 */
export async function generateCodeChallenge(codeVerifier: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(codeVerifier);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return base64URLEncode(new Uint8Array(digest));
}

/**
 * Generate a cryptographically secure random state parameter for CSRF protection
 * @returns Base64URL encoded random string
 */
export function generateState(): string {
  const array = new Uint8Array(32);
  crypto.getRandomValues(array);
  return base64URLEncode(array);
}

/**
 * Validate state parameter to prevent CSRF attacks
 * @param receivedState - State parameter received from OAuth callback
 * @param storedState - State parameter stored before OAuth initiation
 * @returns True if states match, false otherwise
 */
export function validateState(receivedState: string | null, storedState: string | null): boolean {
  if (!receivedState || !storedState) {
    return false;
  }
  return receivedState === storedState;
}

/**
 * Base64URL encode a Uint8Array (without padding)
 * @param array - Uint8Array to encode
 * @returns Base64URL encoded string
 */
function base64URLEncode(array: Uint8Array): string {
  return btoa(String.fromCharCode(...array))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}

/**
 * Initiate Google OAuth flow from frontend
 * Generates PKCE parameters, stores them securely, and redirects to backend OAuth endpoint
 */
export async function initiateGoogleOAuth(): Promise<void> {
  try {
    // Generate PKCE parameters
    const codeVerifier = generateCodeVerifier();
    const codeChallenge = await generateCodeChallenge(codeVerifier);
    const state = generateState();

    // Store PKCE parameters securely in sessionStorage
    sessionStorage.setItem('oauth_code_verifier', codeVerifier);
    sessionStorage.setItem('oauth_state', state);

    // Build OAuth initiation URL with PKCE parameters
    const params = new URLSearchParams({
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256'
    });

    // Get the backend URL from environment or default to localhost:8080
    const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";
    
    // Redirect to backend OAuth initiation endpoint
    window.location.href = `${baseUrl}/auth/google?${params.toString()}`;
  } catch (error) {
    console.error('Failed to initiate Google OAuth:', error);
    throw new Error('Failed to initiate Google OAuth flow');
  }
}

/**
 * OAuth error types for better error handling
 */
export interface OAuthError {
  code: string;
  message: string;
  isRetryable: boolean;
  suggestedAction?: string;
}

/**
 * Handle OAuth callback and exchange authorization code for JWT token with comprehensive error handling
 * @param code - Authorization code from OAuth callback
 * @param state - State parameter from OAuth callback
 * @returns Object with JWT token and error information
 */
export async function handleOAuthCallback(code: string, state: string): Promise<{
  jwt: string | null;
  error: OAuthError | null;
}> {
  try {
    // Retrieve stored PKCE parameters
    const storedCodeVerifier = sessionStorage.getItem('oauth_code_verifier');
    const storedState = sessionStorage.getItem('oauth_state');

    // Validate state parameter for CSRF protection
    if (!validateState(state, storedState)) {
      console.error('OAuth state validation failed');
      return {
        jwt: null,
        error: {
          code: 'invalid_state',
          message: 'Security validation failed. This may be due to a browser issue or security concern.',
          isRetryable: true,
          suggestedAction: 'Please try signing in again.'
        }
      };
    }

    if (!storedCodeVerifier) {
      console.error('Code verifier not found in session storage');
      return {
        jwt: null,
        error: {
          code: 'missing_verifier',
          message: 'Authentication session expired or corrupted.',
          isRetryable: true,
          suggestedAction: 'Please try signing in again.'
        }
      };
    }

    // Exchange authorization code for JWT token with retry logic
    const result = await exchangeCodeForJWTWithRetry(code, storedCodeVerifier, state);

    // Clean up stored PKCE parameters on success
    if (result.jwt) {
      sessionStorage.removeItem('oauth_code_verifier');
      sessionStorage.removeItem('oauth_state');
    }

    return result;
  } catch (error) {
    console.error('OAuth callback handling failed:', error);
    // Clean up stored parameters on error
    sessionStorage.removeItem('oauth_code_verifier');
    sessionStorage.removeItem('oauth_state');
    
    return {
      jwt: null,
      error: {
        code: 'callback_error',
        message: 'An unexpected error occurred during authentication.',
        isRetryable: true,
        suggestedAction: 'Please try signing in again or use email/password authentication.'
      }
    };
  }
}

/**
 * Exchange authorization code for JWT token with retry logic and comprehensive error handling
 * @param code - Authorization code from Google
 * @param codeVerifier - PKCE code verifier
 * @param state - State parameter for validation
 * @returns Object with JWT token and error information
 */
async function exchangeCodeForJWTWithRetry(
  code: string, 
  codeVerifier: string, 
  state: string
): Promise<{ jwt: string | null; error: OAuthError | null }> {
  const MAX_RETRIES = 3;
  let lastError: OAuthError | null = null;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      // Get the backend URL from environment or default to localhost:8080
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";
      
      const response = await fetch(`${baseUrl}/auth/google/token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          code,
          code_verifier: codeVerifier,
          state,
        }),
      });

      if (response.ok) {
        const data: string | { token?: string } = await response.json();
        
        // The backend returns the JWT token directly as a JSON string
        let jwt: string;
        if (typeof data === 'string') {
          jwt = data.replace(/"/g, ''); // Remove quotes if present
        } else if (data.token) {
          jwt = data.token;
        } else {
          return {
            jwt: null,
            error: {
              code: 'invalid_response',
              message: 'Invalid response format from server.',
              isRetryable: false,
              suggestedAction: 'Please try signing in again or contact support.'
            }
          };
        }

        return { jwt, error: null };
      }

      // Handle specific error responses
      const errorData: Record<string, string> = await response.json().catch(() => ({ error: 'unknown', message: 'Unknown error' }));
      lastError = mapBackendErrorToOAuthError(response.status, errorData);

      // Don't retry for certain errors
      if (!lastError.isRetryable || attempt === MAX_RETRIES) {
        break;
      }

      // Wait before retry (exponential backoff)
      await new Promise(resolve => setTimeout(resolve, Math.pow(2, attempt) * 1000));

    } catch (networkError) {
      console.error(`Token exchange attempt ${attempt} failed:`, networkError);
      
      lastError = {
        code: 'network_error',
        message: 'Network connection failed.',
        isRetryable: true,
        suggestedAction: 'Please check your internet connection and try again.'
      };

      if (attempt === MAX_RETRIES) {
        break;
      }

      // Wait before retry
      await new Promise(resolve => setTimeout(resolve, Math.pow(2, attempt) * 1000));
    }
  }

  return { jwt: null, error: lastError };
}

/**
 * Map backend error responses to user-friendly OAuth errors
 */
function mapBackendErrorToOAuthError(status: number, errorData: Record<string, string>): OAuthError {
  const errorCode = errorData.error || 'unknown';
  const errorMessage = errorData.message || 'Unknown error occurred';

  switch (errorCode) {
    case 'invalid_state':
      return {
        code: 'invalid_state',
        message: 'Security validation failed.',
        isRetryable: true,
        suggestedAction: 'Please try signing in again.'
      };
    
    case 'authorization_expired':
      return {
        code: 'authorization_expired',
        message: 'Authorization expired.',
        isRetryable: true,
        suggestedAction: 'Please try signing in again.'
      };
    
    case 'authorization_failed':
      return {
        code: 'authorization_failed',
        message: 'Google authorization failed.',
        isRetryable: true,
        suggestedAction: 'Please try signing in again or use email/password authentication.'
      };
    
    case 'email_not_verified':
      return {
        code: 'email_not_verified',
        message: 'Your Google email is not verified.',
        isRetryable: false,
        suggestedAction: 'Please verify your email with Google first, then try again.'
      };
    
    case 'email_exists':
      return {
        code: 'email_exists',
        message: 'An account with this email already exists.',
        isRetryable: false,
        suggestedAction: 'Please try signing in with your email and password instead.'
      };
    
    case 'service_unavailable':
      return {
        code: 'service_unavailable',
        message: 'Authentication service is temporarily unavailable.',
        isRetryable: true,
        suggestedAction: 'Please try again in a few minutes.'
      };
    
    case 'rate_limit_exceeded':
      return {
        code: 'rate_limit_exceeded',
        message: 'Too many authentication attempts.',
        isRetryable: true,
        suggestedAction: 'Please wait a moment and try again.'
      };
    
    case 'network_error':
      return {
        code: 'network_error',
        message: 'Network connection issue.',
        isRetryable: true,
        suggestedAction: 'Please check your connection and try again.'
      };
    
    default:
      return {
        code: errorCode,
        message: errorMessage,
        isRetryable: status >= 500, // Retry server errors
        suggestedAction: status >= 500 
          ? 'Please try again in a moment.' 
          : 'Please try signing in with email/password authentication.'
      };
  }
}

/**
 * Clear OAuth-related data from session storage
 * Useful for cleanup on logout or error scenarios
 */
export function clearOAuthSession(): void {
  sessionStorage.removeItem('oauth_code_verifier');
  sessionStorage.removeItem('oauth_state');
}

/**
 * Check if OAuth flow is in progress
 * @returns True if PKCE parameters are stored, indicating OAuth flow is active
 */
export function isOAuthFlowActive(): boolean {
  return !!(sessionStorage.getItem('oauth_code_verifier') && sessionStorage.getItem('oauth_state'));
}

/**
 * Check if an error is recoverable and OAuth should be retried
 * @param error - OAuth error object
 * @returns True if the error suggests OAuth can be retried
 */
export function isOAuthRetryable(error: OAuthError): boolean {
  return error.isRetryable && !['email_not_verified', 'email_exists'].includes(error.code);
}

/**
 * Get user-friendly error message with fallback suggestion
 * @param error - OAuth error object
 * @returns Formatted error message with suggested action
 */
export function getOAuthErrorMessage(error: OAuthError): string {
  let message = error.message;
  if (error.suggestedAction) {
    message += ` ${error.suggestedAction}`;
  }
  return message;
}

/**
 * Determine if user should be redirected to email/password authentication
 * @param error - OAuth error object
 * @returns True if fallback to email/password is recommended
 */
export function shouldFallbackToEmailAuth(error: OAuthError): boolean {
  return ['email_exists', 'email_not_verified', 'authorization_failed'].includes(error.code);
}

/**
 * Clean up OAuth session and prepare for fallback authentication
 */
export function prepareAuthFallback(): void {
  clearOAuthSession();
  
  // Store a flag indicating OAuth failed for UI feedback
  sessionStorage.setItem('oauth_fallback', 'true');
  
  // Clear any existing error states
  sessionStorage.removeItem('oauth_error');
}

/**
 * Check if user came from OAuth fallback
 * @returns True if user was redirected from failed OAuth
 */
export function isFromOAuthFallback(): boolean {
  return sessionStorage.getItem('oauth_fallback') === 'true';
}

/**
 * Clear OAuth fallback flag
 */
export function clearOAuthFallback(): void {
  sessionStorage.removeItem('oauth_fallback');
}

/**
 * Store OAuth error for display on login page
 * @param error - OAuth error to store
 */
export function storeOAuthError(error: OAuthError): void {
  sessionStorage.setItem('oauth_error', JSON.stringify(error));
}

/**
 * Retrieve stored OAuth error
 * @returns Stored OAuth error or null
 */
export function getStoredOAuthError(): OAuthError | null {
  const stored = sessionStorage.getItem('oauth_error');
  if (!stored) return null;
  
  try {
    return JSON.parse(stored);
  } catch {
    return null;
  }
}

/**
 * Clear stored OAuth error
 */
export function clearStoredOAuthError(): void {
  sessionStorage.removeItem('oauth_error');
}