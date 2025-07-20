/**
 * @jest-environment jsdom
 */

import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LoginForm } from "../login-form";
import * as oauth from "@/lib/oauth";

// Mock the oauth module
jest.mock("@/lib/oauth", () => ({
  initiateGoogleOAuth: jest.fn(),
  isFromOAuthFallback: jest.fn(),
  clearOAuthFallback: jest.fn(),
  getStoredOAuthError: jest.fn(),
  clearStoredOAuthError: jest.fn(),
  getOAuthErrorMessage: jest.fn(),
}));

// Mock fetch globally
global.fetch = jest.fn();

describe("LoginForm", () => {
  const mockPush = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    (global.fetch as jest.Mock).mockClear();

    // Reset oauth mocks
    (oauth.isFromOAuthFallback as jest.Mock).mockReturnValue(false);
    (oauth.getStoredOAuthError as jest.Mock).mockReturnValue(null);

    // Mock useRouter
    jest.doMock("next/navigation", () => ({
      useRouter: () => ({
        push: mockPush,
      }),
    }));
  });

  describe("Google Sign-in Button", () => {
    test("should render Google sign-in button", () => {
      render(<LoginForm />);

      const googleButton = screen.getByRole("button", {
        name: /sign in with google/i,
      });
      expect(googleButton).toBeInTheDocument();
      expect(googleButton).toHaveTextContent("Sign in with Google");
    });

    test("should display Google icon in button", () => {
      render(<LoginForm />);

      const googleButton = screen.getByRole("button", {
        name: /sign in with google/i,
      });
      const googleIcon = googleButton.querySelector("svg");
      expect(googleIcon).toBeInTheDocument();
    });

    test("should call initiateGoogleOAuth when Google button is clicked", async () => {
      const user = userEvent.setup();
      (oauth.initiateGoogleOAuth as jest.Mock).mockResolvedValue(undefined);

      render(<LoginForm />);

      const googleButton = screen.getByRole("button", {
        name: /sign in with google/i,
      });
      await user.click(googleButton);

      expect(oauth.initiateGoogleOAuth).toHaveBeenCalledTimes(1);
    });

    test("should show loading state when Google OAuth is initiated", async () => {
      const user = userEvent.setup();
      (oauth.initiateGoogleOAuth as jest.Mock).mockImplementation(
        () => new Promise((resolve) => setTimeout(resolve, 100))
      );

      render(<LoginForm />);

      const googleButton = screen.getByRole("button", {
        name: /sign in with google/i,
      });
      await user.click(googleButton);

      expect(screen.getByText("Connecting to Google...")).toBeInTheDocument();
      expect(googleButton).toBeDisabled();
    });

    test("should handle Google OAuth initiation error", async () => {
      const user = userEvent.setup();
      (oauth.initiateGoogleOAuth as jest.Mock).mockRejectedValue(
        new Error("OAuth failed")
      );

      render(<LoginForm />);

      const googleButton = screen.getByRole("button", {
        name: /sign in with google/i,
      });
      await user.click(googleButton);

      await waitFor(() => {
        expect(
          screen.getByText(/failed to initiate google sign-in/i)
        ).toBeInTheDocument();
      });
    });

    test("should disable Google button when form is loading", async () => {
      const user = userEvent.setup();
      (global.fetch as jest.Mock).mockImplementation(
        () =>
          new Promise((resolve) =>
            setTimeout(
              () =>
                resolve({
                  ok: true,
                  text: () => Promise.resolve('"mock-jwt-token"'),
                }),
              100
            )
          )
      );

      render(<LoginForm />);

      // Start form submission
      const emailInput = screen.getByLabelText(/email/i);
      const passwordInput = screen.getByLabelText(/password/i);
      const loginButton = screen.getByRole("button", { name: /^login$/i });

      await user.type(emailInput, "test@example.com");
      await user.type(passwordInput, "password123");
      await user.click(loginButton);

      const googleButton = screen.getByRole("button", {
        name: /sign in with google/i,
      });
      expect(googleButton).toBeDisabled();
    });
  });

  describe("OAuth Flow Integration", () => {
    test("should display OAuth fallback message when coming from failed OAuth", () => {
      const mockError = {
        code: "authorization_failed",
        message: "Authorization failed",
        isRetryable: true,
        suggestedAction: "Try again",
      };

      (oauth.isFromOAuthFallback as jest.Mock).mockReturnValue(true);
      (oauth.getStoredOAuthError as jest.Mock).mockReturnValue(mockError);
      (oauth.getOAuthErrorMessage as jest.Mock).mockReturnValue(
        "Authorization failed Try again"
      );

      render(<LoginForm />);

      expect(screen.getByText(/google sign-in failed/i)).toBeInTheDocument();
      expect(
        screen.getByText(/authorization failed try again/i)
      ).toBeInTheDocument();
      expect(oauth.clearStoredOAuthError).toHaveBeenCalled();
      expect(oauth.clearOAuthFallback).toHaveBeenCalled();
    });

    test("should display generic fallback message when no stored error", () => {
      (oauth.isFromOAuthFallback as jest.Mock).mockReturnValue(true);
      (oauth.getStoredOAuthError as jest.Mock).mockReturnValue(null);

      render(<LoginForm />);

      expect(
        screen.getByText(/google sign-in encountered an issue/i)
      ).toBeInTheDocument();
      expect(oauth.clearOAuthFallback).toHaveBeenCalled();
    });

    test("should clear OAuth fallback message when Google button is clicked", async () => {
      const user = userEvent.setup();
      (oauth.isFromOAuthFallback as jest.Mock).mockReturnValue(true);
      (oauth.getStoredOAuthError as jest.Mock).mockReturnValue(null);
      (oauth.initiateGoogleOAuth as jest.Mock).mockResolvedValue(undefined);

      render(<LoginForm />);

      expect(
        screen.getByText(/google sign-in encountered an issue/i)
      ).toBeInTheDocument();

      const googleButton = screen.getByRole("button", {
        name: /sign in with google/i,
      });
      await user.click(googleButton);

      await waitFor(() => {
        expect(
          screen.queryByText(/google sign-in encountered an issue/i)
        ).not.toBeInTheDocument();
      });
    });
  });

  describe("OAuth Parameter Handling", () => {
    test("should handle OAuth initiation with proper parameters", async () => {
      const user = userEvent.setup();
      (oauth.initiateGoogleOAuth as jest.Mock).mockResolvedValue(undefined);

      render(<LoginForm />);

      const googleButton = screen.getByRole("button", {
        name: /sign in with google/i,
      });
      await user.click(googleButton);

      expect(oauth.initiateGoogleOAuth).toHaveBeenCalledWith();
    });

    test("should not interfere with regular form submission", async () => {
      const user = userEvent.setup();
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        text: () => Promise.resolve('"mock-jwt-token"'),
      });

      render(<LoginForm />);

      const emailInput = screen.getByLabelText(/email/i);
      const passwordInput = screen.getByLabelText(/password/i);
      const loginButton = screen.getByRole("button", { name: /^login$/i });

      await user.type(emailInput, "test@example.com");
      await user.type(passwordInput, "password123");
      await user.click(loginButton);

      expect(global.fetch).toHaveBeenCalledWith(
        "http://localhost:8080/login",
        expect.objectContaining({
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: "test@example.com",
            password: "password123",
          }),
        })
      );
    });
  });

  describe("Integration with Existing Authentication", () => {
    test("should toggle between login and signup modes", async () => {
      const user = userEvent.setup();

      render(<LoginForm />);

      expect(
        screen.getByRole("button", { name: /^login$/i })
      ).toBeInTheDocument();
      expect(screen.getByText(/don't have an account/i)).toBeInTheDocument();

      const toggleButton = screen.getByRole("button", { name: /sign up/i });
      await user.click(toggleButton);

      expect(
        screen.getByRole("button", { name: /^sign up$/i })
      ).toBeInTheDocument();
      expect(screen.getByText(/already have an account/i)).toBeInTheDocument();
    });

    test("should clear error messages when toggling modes", async () => {
      const user = userEvent.setup();
      (oauth.isFromOAuthFallback as jest.Mock).mockReturnValue(true);
      (oauth.getStoredOAuthError as jest.Mock).mockReturnValue(null);

      render(<LoginForm />);

      expect(
        screen.getByText(/google sign-in encountered an issue/i)
      ).toBeInTheDocument();

      const toggleButton = screen.getByRole("button", { name: /sign up/i });
      await user.click(toggleButton);

      expect(
        screen.queryByText(/google sign-in encountered an issue/i)
      ).not.toBeInTheDocument();
    });

    test("should maintain Google button functionality in signup mode", async () => {
      const user = userEvent.setup();
      (oauth.initiateGoogleOAuth as jest.Mock).mockResolvedValue(undefined);

      render(<LoginForm />);

      // Switch to signup mode
      const toggleButton = screen.getByRole("button", { name: /sign up/i });
      await user.click(toggleButton);

      // Google button should still work
      const googleButton = screen.getByRole("button", {
        name: /sign in with google/i,
      });
      await user.click(googleButton);

      expect(oauth.initiateGoogleOAuth).toHaveBeenCalledTimes(1);
    });
  });

  describe("Error Handling", () => {
    test("should display network error for Google OAuth", async () => {
      const user = userEvent.setup();
      (oauth.initiateGoogleOAuth as jest.Mock).mockRejectedValue(
        new Error("Network error")
      );

      render(<LoginForm />);

      const googleButton = screen.getByRole("button", {
        name: /sign in with google/i,
      });
      await user.click(googleButton);

      await waitFor(() => {
        expect(
          screen.getByText(/failed to initiate google sign-in/i)
        ).toBeInTheDocument();
        expect(
          screen.getByText(/check your internet connection/i)
        ).toBeInTheDocument();
      });
    });

    test("should reset Google loading state on error", async () => {
      const user = userEvent.setup();
      (oauth.initiateGoogleOAuth as jest.Mock).mockRejectedValue(
        new Error("OAuth failed")
      );

      render(<LoginForm />);

      const googleButton = screen.getByRole("button", {
        name: /sign in with google/i,
      });
      await user.click(googleButton);

      await waitFor(() => {
        expect(
          screen.getByText(/failed to initiate google sign-in/i)
        ).toBeInTheDocument();
      });

      // Button should be enabled again
      expect(googleButton).not.toBeDisabled();
      expect(
        screen.queryByText("Connecting to Google...")
      ).not.toBeInTheDocument();
    });
  });
});
