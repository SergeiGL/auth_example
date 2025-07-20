/**
 * @jest-environment jsdom
 */

import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LoginForm } from "../login-form";
import * as oauth from "@/lib/oauth";

// Mock the oauth module
jest.mock("@/lib/oauth");

describe("Google Sign-in Integration Tests", () => {
  const mockOAuth = oauth as jest.Mocked<typeof oauth>;

  beforeEach(() => {
    jest.clearAllMocks();
    mockOAuth.isFromOAuthFallback.mockReturnValue(false);
    mockOAuth.getStoredOAuthError.mockReturnValue(null);
  });

  describe("Google Sign-in Button Rendering", () => {
    test("should render Google sign-in button with correct styling", () => {
      render(<LoginForm />);

      const googleButton = screen.getByRole("button", {
        name: /sign in with google/i,
      });
      expect(googleButton).toBeInTheDocument();
      expect(googleButton).toHaveClass("w-full");
      expect(googleButton).toHaveAttribute("type", "button");
    });

    test("should display Google icon in button", () => {
      render(<LoginForm />);

      const googleButton = screen.getByRole("button", {
        name: /sign in with google/i,
      });
      const svgIcon = googleButton.querySelector("svg");
      expect(svgIcon).toBeInTheDocument();
      expect(svgIcon).toHaveAttribute("viewBox", "0 0 24 24");
    });

    test("should have proper accessibility attributes", () => {
      render(<LoginForm />);

      const googleButton = screen.getByRole("button", {
        name: /sign in with google/i,
      });
      expect(googleButton).toBeEnabled();
      expect(googleButton).toHaveAccessibleName();
    });
  });

  describe("OAuth Flow Initiation", () => {
    test("should initiate OAuth flow when button is clicked", async () => {
      const user = userEvent.setup();
      mockOAuth.initiateGoogleOAuth.mockResolvedValue(undefined);

      render(<LoginForm />);

      const googleButton = screen.getByRole("button", {
        name: /sign in with google/i,
      });
      await user.click(googleButton);

      expect(mockOAuth.initiateGoogleOAuth).toHaveBeenCalledTimes(1);
    });

    test("should show loading state during OAuth initiation", async () => {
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

      expect(screen.getByText("Connecting to Google...")).toBeInTheDocument();
      expect(googleButton).toBeDisabled();

      resolveOAuth!();
      await waitFor(() => {
        expect(
          screen.queryByText("Connecting to Google...")
        ).not.toBeInTheDocument();
      });
    });

    test("should clear existing error messages when initiating OAuth", async () => {
      const user = userEvent.setup();
      mockOAuth.isFromOAuthFallback.mockReturnValue(true);
      mockOAuth.getStoredOAuthError.mockReturnValue(null);
      mockOAuth.initiateGoogleOAuth.mockResolvedValue(undefined);

      render(<LoginForm />);

      // Should show fallback message initially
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

  describe("Error Handling", () => {
    test("should display error message when OAuth initiation fails", async () => {
      const user = userEvent.setup();
      mockOAuth.initiateGoogleOAuth.mockRejectedValue(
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
        expect(
          screen.getByText(/check your internet connection/i)
        ).toBeInTheDocument();
      });
    });

    test("should reset loading state after error", async () => {
      const user = userEvent.setup();
      mockOAuth.initiateGoogleOAuth.mockRejectedValue(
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

      expect(googleButton).not.toBeDisabled();
      expect(
        screen.queryByText("Connecting to Google...")
      ).not.toBeInTheDocument();
    });

    test("should handle network errors gracefully", async () => {
      const user = userEvent.setup();
      mockOAuth.initiateGoogleOAuth.mockRejectedValue(
        new Error("Network error")
      );

      render(<LoginForm />);

      const googleButton = screen.getByRole("button", {
        name: /sign in with google/i,
      });
      await user.click(googleButton);

      await waitFor(() => {
        const errorMessage = screen.getByText(
          /failed to initiate google sign-in/i
        );
        expect(errorMessage).toBeInTheDocument();
      });
    });
  });

  describe("OAuth Fallback Integration", () => {
    test("should display OAuth error message from stored error", () => {
      const mockError = {
        code: "email_exists",
        message: "Email already exists",
        isRetryable: false,
        suggestedAction: "Try email/password login",
      };

      mockOAuth.isFromOAuthFallback.mockReturnValue(true);
      mockOAuth.getStoredOAuthError.mockReturnValue(mockError);
      mockOAuth.getOAuthErrorMessage.mockReturnValue(
        "Email already exists Try email/password login"
      );

      render(<LoginForm />);

      expect(screen.getByText(/google sign-in failed/i)).toBeInTheDocument();
      expect(
        screen.getByText(/email already exists try email\/password login/i)
      ).toBeInTheDocument();
      expect(mockOAuth.clearStoredOAuthError).toHaveBeenCalled();
      expect(mockOAuth.clearOAuthFallback).toHaveBeenCalled();
    });

    test("should display generic message when no stored error", () => {
      mockOAuth.isFromOAuthFallback.mockReturnValue(true);
      mockOAuth.getStoredOAuthError.mockReturnValue(null);

      render(<LoginForm />);

      expect(
        screen.getByText(/google sign-in encountered an issue/i)
      ).toBeInTheDocument();
      expect(mockOAuth.clearOAuthFallback).toHaveBeenCalled();
    });

    test("should clear fallback message when switching between login/signup", async () => {
      const user = userEvent.setup();
      mockOAuth.isFromOAuthFallback.mockReturnValue(true);
      mockOAuth.getStoredOAuthError.mockReturnValue(null);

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
  });

  describe("Button State Management", () => {
    test("should disable Google button when form is submitting", async () => {
      const user = userEvent.setup();

      // Mock form submission to take time
      global.fetch = jest.fn().mockImplementation(
        () =>
          new Promise((resolve) =>
            setTimeout(
              () =>
                resolve({
                  ok: true,
                  text: () => Promise.resolve('"jwt-token"'),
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

    test("should disable form submit button when Google OAuth is loading", async () => {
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

      const loginButton = screen.getByRole("button", { name: /^login$/i });
      expect(loginButton).toBeDisabled();

      resolveOAuth!();
      await waitFor(() => {
        expect(loginButton).not.toBeDisabled();
      });
    });
  });

  describe("Parameter Handling", () => {
    test("should not pass any parameters to initiateGoogleOAuth", async () => {
      const user = userEvent.setup();
      mockOAuth.initiateGoogleOAuth.mockResolvedValue(undefined);

      render(<LoginForm />);

      const googleButton = screen.getByRole("button", {
        name: /sign in with google/i,
      });
      await user.click(googleButton);

      expect(mockOAuth.initiateGoogleOAuth).toHaveBeenCalledWith();
      expect(mockOAuth.initiateGoogleOAuth).toHaveBeenCalledTimes(1);
    });

    test("should handle OAuth initiation without affecting form state", async () => {
      const user = userEvent.setup();
      mockOAuth.initiateGoogleOAuth.mockResolvedValue(undefined);

      render(<LoginForm />);

      // Fill form first
      const emailInput = screen.getByLabelText(/email/i);
      const passwordInput = screen.getByLabelText(/password/i);

      await user.type(emailInput, "test@example.com");
      await user.type(passwordInput, "password123");

      // Click Google button
      const googleButton = screen.getByRole("button", {
        name: /sign in with google/i,
      });
      await user.click(googleButton);

      // Form values should remain
      expect(emailInput).toHaveValue("test@example.com");
      expect(passwordInput).toHaveValue("password123");
    });
  });
});
