/**
 * @jest-environment jsdom
 */

import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LoginForm } from "../components/login-form";
import * as oauth from "../lib/oauth";

// Mock the oauth module
jest.mock("../lib/oauth");

describe("OAuth Integration Tests", () => {
  const mockOAuth = oauth as jest.Mocked<typeof oauth>;

  beforeEach(() => {
    jest.clearAllMocks();
    mockOAuth.isFromOAuthFallback.mockReturnValue(false);
    mockOAuth.getStoredOAuthError.mockReturnValue(null);
  });

  describe("Complete OAuth Flow Integration", () => {
    test("should handle complete OAuth success flow", async () => {
      const user = userEvent.setup();
      mockOAuth.initiateGoogleOAuth.mockResolvedValue(undefined);

      render(<LoginForm />);

      const googleButton = screen.getByRole("button", {
        name: /sign in with google/i,
      });

      // Verify button is rendered correctly
      expect(googleButton).toBeInTheDocument();
      expect(googleButton).toBeEnabled();

      // Click button and verify OAuth initiation
      await user.click(googleButton);

      expect(mockOAuth.initiateGoogleOAuth).toHaveBeenCalledTimes(1);
    });

    test("should handle OAuth error with fallback to email auth", () => {
      const mockError = {
        code: "email_exists",
        message: "Email already exists",
        isRetryable: false,
        suggestedAction: "Use email/password login",
      };

      mockOAuth.isFromOAuthFallback.mockReturnValue(true);
      mockOAuth.getStoredOAuthError.mockReturnValue(mockError);
      mockOAuth.getOAuthErrorMessage.mockReturnValue(
        "Email already exists Use email/password login"
      );

      render(<LoginForm />);

      // Should display fallback message
      expect(screen.getByText(/google sign-in failed/i)).toBeInTheDocument();
      expect(screen.getByText(/email already exists/i)).toBeInTheDocument();

      // Should clean up stored error
      expect(mockOAuth.clearStoredOAuthError).toHaveBeenCalled();
      expect(mockOAuth.clearOAuthFallback).toHaveBeenCalled();
    });

    test("should maintain form functionality alongside OAuth", async () => {
      const user = userEvent.setup();
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        text: () => Promise.resolve('"jwt-token"'),
      });

      render(<LoginForm />);

      // Fill and submit form
      const emailInput = screen.getByLabelText(/email/i);
      const passwordInput = screen.getByLabelText(/password/i);
      const loginButton = screen.getByRole("button", { name: /^login$/i });

      await user.type(emailInput, "test@example.com");
      await user.type(passwordInput, "password123");
      await user.click(loginButton);

      // Verify form submission works independently of OAuth
      expect(global.fetch).toHaveBeenCalledWith(
        "http://localhost:8080/login",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            email: "test@example.com",
            password: "password123",
          }),
        })
      );
    });
  });

  describe("Error Recovery Scenarios", () => {
    test("should allow retry after OAuth failure", async () => {
      const user = userEvent.setup();
      mockOAuth.initiateGoogleOAuth
        .mockRejectedValueOnce(new Error("Network error"))
        .mockResolvedValueOnce(undefined);

      render(<LoginForm />);

      const googleButton = screen.getByRole("button", {
        name: /sign in with google/i,
      });

      // First attempt fails
      await user.click(googleButton);

      await waitFor(() => {
        expect(
          screen.getByText(/failed to initiate google sign-in/i)
        ).toBeInTheDocument();
      });

      // Second attempt should work
      await user.click(googleButton);

      expect(mockOAuth.initiateGoogleOAuth).toHaveBeenCalledTimes(2);
    });

    test("should clear error messages when switching auth modes", async () => {
      const user = userEvent.setup();
      mockOAuth.isFromOAuthFallback.mockReturnValue(true);
      mockOAuth.getStoredOAuthError.mockReturnValue({
        code: "test_error",
        message: "Test error",
        isRetryable: true,
      });
      mockOAuth.getOAuthErrorMessage.mockReturnValue("Test error");

      render(<LoginForm />);

      // Should show OAuth error
      expect(screen.getByText(/google sign-in failed/i)).toBeInTheDocument();

      // Switch to signup mode
      const toggleButton = screen.getByRole("button", { name: /sign up/i });
      await user.click(toggleButton);

      // Error should be cleared
      expect(
        screen.queryByText(/google sign-in failed/i)
      ).not.toBeInTheDocument();
    });
  });

  describe("Accessibility and UX", () => {
    test("should provide proper loading states", async () => {
      const user = userEvent.setup();
      let resolveOAuth: () => void;
      const oauthPromise = new Promise<void>((resolve) => {
        resolveOAuth = resolve;
      });
      mockOAuth.initiateGoogleOAuth.mockReturnValue(oauthPromise);

      render(<LoginForm />);

      const googleButton = screen.getByRole("button", {
        name: /sign in with google/i,
      });
      await user.click(googleButton);

      // Should show loading state
      expect(screen.getByText("Connecting to Google...")).toBeInTheDocument();
      expect(googleButton).toBeDisabled();

      // Should have loading spinner
      const spinner = screen.getByRole("status", { hidden: true });
      expect(spinner).toBeInTheDocument();

      resolveOAuth!();
      await waitFor(() => {
        expect(
          screen.queryByText("Connecting to Google...")
        ).not.toBeInTheDocument();
      });
    });

    test("should maintain keyboard accessibility", async () => {
      render(<LoginForm />);

      const googleButton = screen.getByRole("button", {
        name: /sign in with google/i,
      });

      // Should be focusable
      googleButton.focus();
      expect(googleButton).toHaveFocus();

      // Should have proper role and accessible name
      expect(googleButton).toHaveAttribute("type", "button");
      expect(googleButton).toHaveAccessibleName();
    });
  });
});
