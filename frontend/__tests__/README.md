# Frontend Component Tests for Google OAuth Authentication

This directory contains comprehensive tests for the Google OAuth authentication frontend components.

## Test Coverage

### 1. Login Form Component Tests (`components/__tests__/login-form.test.tsx`)

- **Google Sign-in Button Rendering**: Tests button display, styling, and accessibility
- **OAuth Flow Integration**: Tests OAuth initiation and parameter handling
- **Error Handling**: Tests network errors, OAuth failures, and error recovery
- **OAuth Fallback Integration**: Tests fallback messages and error display
- **Button State Management**: Tests loading states and button interactions
- **Integration with Existing Authentication**: Tests form submission alongside OAuth

### 2. OAuth Callback Page Tests (`app/auth/callback/__tests__/page.test.tsx`)

- **OAuth Callback Success Flow**: Tests successful token exchange and redirection
- **OAuth Callback Error Handling**: Tests various error scenarios and user feedback
- **Callback Page Functionality**: Tests loading states, success/error displays
- **Error Recovery and Retry**: Tests retry functionality and fallback preparation
- **Session Cleanup**: Tests proper cleanup of OAuth session data

### 3. OAuth Frontend Integration Tests (`lib/__tests__/oauth-frontend-integration.test.ts`)

- **Google OAuth Initiation**: Tests PKCE parameter generation and storage
- **OAuth Callback Handling**: Tests token exchange and error handling
- **OAuth Fallback Handling**: Tests fallback state detection and management
- **Parameter Validation**: Tests URL parameter validation and security
- **Integration Error Scenarios**: Tests corrupted data and unexpected errors

### 4. Google Sign-in Integration Tests (`components/__tests__/google-signin-integration.test.tsx`)

- **Google Sign-in Button Rendering**: Tests button appearance and accessibility
- **OAuth Flow Initiation**: Tests OAuth flow start and loading states
- **Error Handling**: Tests various error scenarios and recovery
- **OAuth Fallback Integration**: Tests error message display and cleanup
- **Button State Management**: Tests button states during different operations
- **Parameter Handling**: Tests OAuth parameter management

### 5. Complete OAuth Integration Tests (`__tests__/oauth-integration.test.tsx`)

- **Complete OAuth Flow Integration**: Tests end-to-end OAuth functionality
- **Error Recovery Scenarios**: Tests retry mechanisms and error handling
- **Accessibility and UX**: Tests loading states and keyboard accessibility

## Test Setup

### Configuration Files

- `jest.config.js`: Jest configuration with Next.js integration
- `jest.setup.js`: Global test setup with mocks and utilities
- `__tests__/setup.test.ts`: Basic setup verification test

### Mocked Dependencies

- **Next.js Navigation**: `useRouter`, `useSearchParams`, `usePathname`
- **js-cookie**: Cookie management functions
- **Crypto API**: For PKCE parameter generation
- **sessionStorage**: Browser storage for OAuth state
- **fetch**: HTTP requests for token exchange
- **OAuth Library**: All OAuth utility functions

## Key Test Scenarios

### 1. Google Sign-in Button Functionality

- ✅ Button renders with correct styling and Google icon
- ✅ Button initiates OAuth flow when clicked
- ✅ Button shows loading state during OAuth initiation
- ✅ Button handles OAuth initiation errors gracefully
- ✅ Button is disabled during form submission

### 2. OAuth Flow Parameter Handling

- ✅ PKCE parameters are generated and stored correctly
- ✅ OAuth initiation redirects to correct backend endpoint
- ✅ State parameter validation prevents CSRF attacks
- ✅ Code verifier is properly managed in session storage

### 3. Callback Page Functionality

- ✅ Successful OAuth callback exchanges code for JWT
- ✅ JWT token is stored in cookies and user is redirected
- ✅ Missing or invalid parameters are handled with user-friendly errors
- ✅ OAuth errors from Google are displayed appropriately
- ✅ Retry functionality allows users to attempt authentication again

### 4. Error Handling and Recovery

- ✅ Network errors during OAuth initiation show appropriate messages
- ✅ OAuth fallback messages are displayed when coming from failed OAuth
- ✅ Error messages are cleared when switching between login/signup modes
- ✅ Session cleanup occurs properly on errors and success

### 5. Integration with Existing Authentication

- ✅ OAuth functionality doesn't interfere with email/password authentication
- ✅ Form state is maintained when OAuth operations occur
- ✅ Button states are properly managed across different operations
- ✅ Error states are isolated between OAuth and form authentication

## Requirements Coverage

This test suite addresses all requirements specified in task 16:

- ✅ **Test Google sign-in button rendering and functionality**
- ✅ **Test OAuth flow initiation and parameter handling**
- ✅ **Test callback page functionality and error handling**
- ✅ **Test integration with existing authentication components**

All tests follow the requirements from the specification:

- Requirements 1.1: User authentication via Google OAuth
- Requirements 5.1: OAuth error handling and user feedback
- Requirements 5.2: OAuth parameter validation and security
- Requirements 5.4: Integration with existing authentication system

## Running Tests

```bash
# Run all tests
npm test

# Run tests in watch mode
npm run test:watch

# Run specific test file
npm test -- login-form.test.tsx

# Run tests with coverage
npm test -- --coverage
```

## Test Dependencies

- **Jest**: Test framework
- **@testing-library/react**: React component testing utilities
- **@testing-library/jest-dom**: Additional Jest matchers for DOM
- **@testing-library/user-event**: User interaction simulation
- **jest-environment-jsdom**: DOM environment for tests
