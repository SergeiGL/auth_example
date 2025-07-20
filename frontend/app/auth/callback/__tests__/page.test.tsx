/**
 * @jest-environment jsdom
 */

import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import OAuthCallback from "../page";
import * as oauth from "@/lib/oauth";
import Cookies from "js-cookie";

// Mock the oauth module
jest.mock("@/lib/oauth", () => ({
  handleOAuthCallback: jest.fn(),
  clearOAuthSession: jest.fn(),
  getOAuthErrorMessage: jest.fn(),
  storeOAuthError: jest.fn(),
  shouldFallbackToEmailAuth: jest.fn(),
  prepareAuthFallback: jest.fn(),
  getStoredOAuthError: jest.fn(),
}));

// Mock js-cookie
jest.mock("js-cookie");

// Mock Next.js navigation
const mockPush = jest.fn();
const mockSearchParams = new Map();

jest.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
  }),
  useSearchParams: () => ({
    get: (key: string) => mockSearchParams.get(key),
  }),
}));

describe("OAuthCallback", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSearchParams.clear();
    mockPush.mockClear();
  });

  describe("OAuth Callback Success Flow", () => {
    test("should handle successful OAuth callback", async () => {
      mockSearchParams.set("code", "test-auth-code");
      mockSearchParams.set("state", "test-state");

      (oauth.handleOAuthCallback as jest.Mock).mockResolvedValue({
        jwt: "test-jwt-token",
        error: null,
      });

      render(<OAuthCallback />);

      // Should show loading state initially
      expect(
        screen.getByText("Processing authentication...")
      ).toBeInTheDocument();
      expect(screen.getByText("Completing Sign In")).toBeInTheDocument();

      // Wait for success state
      await waitFor(() => {
        expect(
          screen.getByText("Authentication successful!")
        ).toBeInTheDocument();
      });

      // Should set JWT cookie
      expect(Cookies.set).toHaveBeenCalledWith("jwt", "test-jwt-token", {
        expires: 1,
      });

      // Should redirect to profile after delay
      await waitFor(
        () => {
          expect(mockPush).toHaveBeenCalledWith("/profile");
        },
        { timeout: 2000 }
      );
    });

    test("should call handleOAuthCallback with correct parameters", async () => {
      mockSearchParams.set("code", "auth-code-123");
      mockSearchParams.set("state", "state-456");

      (oauth.handleOAuthCallback as jest.Mock).mockResolvedValue({
        jwt: "jwt-token",
        error: null,
      });

      render(<OAuthCallback />);

      await waitFor(() => {
        expect(oauth.handleOAuthCallback).toHaveBeenCalledWith(
          "auth-code-123",
          "state-456"
        );
      });
    });
  });

  describe("OAuth Callback Error Handling", () => {
    test("should handle OAuth error from Google", async () => {
      mockSearchParams.set("error", "access_denied");

      render(<OAuthCallback />);

      await waitFor(() => {
        expect(screen.getByText("Authentication Failed")).toBeInTheDocument();
        expect(
          screen.getByText("Authentication failed: access_denied")
        ).toBeInTheDocument();
      });
    });

    test("should handle missing required parameters", async () => {
      // Missing both code and state
      render(<OAuthCallback />);

      await waitFor(() => {
        expect(screen.getByText("Authentication Failed")).toBeInTheDocument();
        expect(
          screen.getByText(/missing required parameters/i)
        ).toBeInTheDocument();
      });
    });

    test("should handle missing code parameter", async () => {
      mockSearchParams.set("state", "test-state");
      // Missing code

      render(<OAuthCallback />);

      await waitFor(() => {
        expect(screen.getByText("Authentication Failed")).toBeInTheDocument();
        expect(
          screen.getByText(/missing required parameters/i)
        ).toBeInTheDocument();
      });
    });

    test("should handle missing state parameter", async () => {
      mockSearchParams.set("code", "test-code");
      // Missing state

      render(<OAuthCallback />);

      await waitFor(() => {
        expect(screen.getByText("Authentication Failed")).toBeInTheDocument();
        expect(
          screen.getByText(/missing required parameters/i)
        ).toBeInTheDocument();
      });
    });

    test("should handle OAuth callback error with user-friendly message", async () => {
      mockSearchParams.set("code", "test-code");
      mockSearchParams.set("state", "test-state");

      const mockError = {
        code: "authorization_failed",
        message: "Authorization failed",
        isRetryable: true,
        suggestedAction: "Please try again",
      };

      (oauth.handleOAuthCallback as jest.Mock).mockResolvedValue({
        jwt: null,
        error: mockError,
      });

      (oauth.getOAuthErrorMessage as jest.Mock).mockReturnValue(
        "Authorization failed Please try again"
      );

      render(<OAuthCallback />);

      await waitFor(() => {
        expect(screen.getByText("Authentication Failed")).toBeInTheDocument();
        expect(
          screen.getByText("Authorization failed Please try again")
        ).toBeInTheDocument();
      });

      expect(oauth.storeOAuthError).toHaveBeenCalledWith(mockError);
    });

    test("should handle unexpected errors", async () => {
      mockSearchParams.set("code", "test-code");
      mockSearchParams.set("state", "test-state");

      (oauth.handleOAuthCallback as jest.Mock).mockRejectedValue(
        new Error("Unexpected error")
      );

      render(<OAuthCallback />);

      await waitFor(() => {
        expect(screen.getByText("Authentication Failed")).toBeInTheDocument();
        expect(screen.getByText("Unexpected error")).toBeInTheDocument();
      });
    });
  });

  describe("Callback Page Functionality", () => {
    test("should display loading spinner and message initially", () => {
      mockSearchParams.set("code", "test-code");
      mockSearchParams.set("state", "test-state");

      (oauth.handleOAuthCallback as jest.Mock).mockImplementation(
        () =>
          new Promise((resolve) =>
            setTimeout(() => resolve({ jwt: "token", error: null }), 100)
          )
      );

      render(<OAuthCallback />);

      expect(screen.getByText("Completing Sign In")).toBeInTheDocument();
      expect(
        screen.getByText(
          "Please wait while we complete your Google authentication..."
        )
      ).toBeInTheDocument();
      expect(
        screen.getByText("Processing authentication...")
      ).toBeInTheDocument();

      // Should show loading spinner
      const spinner = screen.getByRole("status", { hidden: true });
      expect(spinner).toBeInTheDocument();
    });

    test("should show success state with check icon", async () => {
      mockSearchParams.set("code", "test-code");
      mockSearchParams.set("state", "test-state");

      (oauth.handleOAuthCallback as jest.Mock).mockResolvedValue({
        jwt: "test-token",
        error: null,
      });

      render(<OAuthCallback />);

      await waitFor(() => {
        expect(
          screen.getByText("Authentication successful!")
        ).toBeInTheDocument();
      });
    });

    test("should show error state with alert icon", async () => {
      mockSearchParams.set("error", "access_denied");

      render(<OAuthCallback />);

      await waitFor(() => {
        expect(screen.getByText("Authentication Failed")).toBeInTheDocument();
      });
    });
  });

  describe("Error Recovery and Retry", () => {
    test("should provide retry functionality", async () => {
      const user = userEvent.setup();
      mockSearchParams.set("error", "access_denied");

      render(<OAuthCallback />);

      await waitFor(() => {
        expect(screen.getByText("Authentication Failed")).toBeInTheDocument();
      });

      const retryButton = screen.getByRole("button", { name: /try again/i });
      expect(retryButton).toBeInTheDocument();

      await user.click(retryButton);

      expect(oauth.clearOAuthSession).toHaveBeenCalled();
      expect(mockPush).toHaveBeenCalledWith("/login");
    });

    test("should prepare auth fallback for specific errors", async () => {
      const user = userEvent.setup();
      mockSearchParams.set("code", "test-code");
      mockSearchParams.set("state", "test-state");

      const mockError = {
        code: "email_exists",
        message: "Email already exists",
        isRetryable: false,
      };

      (oauth.handleOAuthCallback as jest.Mock).mockResolvedValue({
        jwt: null,
        error: mockError,
      });

      (oauth.getStoredOAuthError as jest.Mock).mockReturnValue(mockError);
      (oauth.shouldFallbackToEmailAuth as jest.Mock).mockReturnValue(true);

      render(<OAuthCallback />);

      await waitFor(() => {
        expect(screen.getByText("Authentication Failed")).toBeInTheDocument();
      });

      const retryButton = screen.getByRole("button", { name: /try again/i });
      await user.click(retryButton);

      expect(oauth.prepareAuthFallback).toHaveBeenCalled();
      expect(mockPush).toHaveBeenCalledWith("/login");
    });

    test("should clear OAuth session for non-fallback errors", async () => {
      const user = userEvent.setup();
      mockSearchParams.set("code", "test-code");
      mockSearchParams.set("state", "test-state");

      const mockError = {
        code: "network_error",
        message: "Network failed",
        isRetryable: true,
      };

      (oauth.handleOAuthCallback as jest.Mock).mockResolvedValue({
        jwt: null,
        error: mockError,
      });

      (oauth.getStoredOAuthError as jest.Mock).mockReturnValue(mockError);
      (oauth.shouldFallbackToEmailAuth as jest.Mock).mockReturnValue(false);

      render(<OAuthCallback />);

      await waitFor(() => {
        expect(screen.getByText("Authentication Failed")).toBeInTheDocument();
      });

      const retryButton = screen.getByRole("button", { name: /try again/i });
      await user.click(retryButton);

      expect(oauth.clearOAuthSession).toHaveBeenCalled();
      expect(oauth.prepareAuthFallback).not.toHaveBeenCalled();
      expect(mockPush).toHaveBeenCalledWith("/login");
    });
  });

  describe("Session Cleanup", () => {
    test("should clear OAuth session on error unmount", async () => {
      mockSearchParams.set("error", "access_denied");

      const { unmount } = render(<OAuthCallback />);

      await waitFor(() => {
        expect(screen.getByText("Authentication Failed")).toBeInTheDocument();
      });

      unmount();

      expect(oauth.clearOAuthSession).toHaveBeenCalled();
    });

    test("should not clear OAuth session on success unmount", async () => {
      mockSearchParams.set("code", "test-code");
      mockSearchParams.set("state", "test-state");

      (oauth.handleOAuthCallback as jest.Mock).mockResolvedValue({
        jwt: "test-token",
        error: null,
      });

      const { unmount } = render(<OAuthCallback />);

      await waitFor(() => {
        expect(
          screen.getByText("Authentication successful!")
        ).toBeInTheDocument();
      });

      unmount();

      // Should not clear session on successful authentication
      expect(oauth.clearOAuthSession).not.toHaveBeenCalled();
    });
  });
});
