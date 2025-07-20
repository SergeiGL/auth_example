"use client";

import { useEffect, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Cookies from "js-cookie";
import { Loader2, AlertCircle, CheckCircle2 } from "lucide-react";
import {
  handleOAuthCallback,
  clearOAuthSession,
  getOAuthErrorMessage,
  storeOAuthError,
  shouldFallbackToEmailAuth,
  prepareAuthFallback,
  getStoredOAuthError,
} from "@/lib/oauth";

/**
 * OAuth Callback Component
 * Handles the OAuth redirect from Google, validates parameters,
 * exchanges authorization code for JWT token, and redirects to profile
 */
function OAuthCallbackContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [status, setStatus] = useState<"loading" | "success" | "error">(
    "loading"
  );
  const [errorMessage, setErrorMessage] = useState<string>("");

  useEffect(() => {
    const handleCallback = async () => {
      try {
        // Extract parameters from URL
        const code = searchParams.get("code");
        const state = searchParams.get("state");
        const error = searchParams.get("error");

        // Handle OAuth error responses from Google
        if (error) {
          console.error("OAuth error from Google:", error);
          setErrorMessage(`Authentication failed: ${error}`);
          setStatus("error");
          return;
        }

        // Validate required parameters
        if (!code || !state) {
          console.error("Missing required OAuth parameters:", {
            code: !!code,
            state: !!state,
          });
          setErrorMessage(
            "Invalid OAuth callback - missing required parameters"
          );
          setStatus("error");
          return;
        }

        // Handle OAuth callback and get JWT token
        const result = await handleOAuthCallback(code, state);

        if (result.jwt) {
          // Store JWT token in cookie (same pattern as login form)
          Cookies.set("jwt", result.jwt, { expires: 1 });
          setStatus("success");

          // Redirect to profile page after brief success indication
          setTimeout(() => {
            router.push("/profile");
          }, 1000);
        } else if (result.error) {
          // Handle specific OAuth errors with appropriate user messaging
          const errorMsg = getOAuthErrorMessage(result.error);
          setErrorMessage(errorMsg);
          setStatus("error");

          // Store error for potential display on login page
          storeOAuthError(result.error);
        } else {
          setErrorMessage(
            "Authentication failed - unable to process OAuth callback"
          );
          setStatus("error");
        }
      } catch (error) {
        console.error("OAuth callback error:", error);
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "An unexpected error occurred"
        );
        setStatus("error");
      }
    };

    handleCallback();
  }, [searchParams, router]);

  // Cleanup function to clear OAuth session on component unmount
  useEffect(() => {
    return () => {
      if (status === "error") {
        clearOAuthSession();
      }
    };
  }, [status]);

  // Handle retry by redirecting back to login with appropriate fallback
  const handleRetry = () => {
    // Check if we should suggest email/password fallback
    const storedError = getStoredOAuthError();
    if (storedError && shouldFallbackToEmailAuth(storedError)) {
      prepareAuthFallback();
    } else {
      clearOAuthSession();
    }
    router.push("/login");
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="mx-auto max-w-sm space-y-6 p-6">
        <div className="space-y-2 text-center">
          <h1 className="text-2xl font-bold">Completing Sign In</h1>
          <p className="text-muted-foreground">
            Please wait while we complete your Google authentication...
          </p>
        </div>

        <div className="flex flex-col items-center space-y-4">
          {status === "loading" && (
            <>
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-sm text-muted-foreground">
                Processing authentication...
              </p>
            </>
          )}

          {status === "success" && (
            <>
              <CheckCircle2 className="h-8 w-8 text-green-600" />
              <p className="text-sm text-green-600">
                Authentication successful! Redirecting to your profile...
              </p>
            </>
          )}

          {status === "error" && (
            <>
              <AlertCircle className="h-8 w-8 text-destructive" />
              <div className="space-y-2 text-center">
                <p className="text-sm text-destructive font-medium">
                  Authentication Failed
                </p>
                <p className="text-xs text-muted-foreground">{errorMessage}</p>
                <button
                  onClick={handleRetry}
                  className="text-sm text-primary hover:underline"
                >
                  Try again with a different method
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * OAuth Callback Page with Suspense boundary
 * Wraps the callback content in Suspense to handle useSearchParams()
 */
export default function OAuthCallback() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background">
          <div className="mx-auto max-w-sm space-y-6 p-6">
            <div className="space-y-2 text-center">
              <h1 className="text-2xl font-bold">Completing Sign In</h1>
              <p className="text-muted-foreground">
                Please wait while we complete your Google authentication...
              </p>
            </div>
            <div className="flex flex-col items-center space-y-4">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-sm text-muted-foreground">
                Loading authentication...
              </p>
            </div>
          </div>
        </div>
      }
    >
      <OAuthCallbackContent />
    </Suspense>
  );
}
