"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { CheckCircle, XCircle, Loader2, Mail, ArrowRight } from "lucide-react";

function VerifyEmailContent() {
  const [status, setStatus] = useState<"loading" | "success" | "error">(
    "loading"
  );
  const [message, setMessage] = useState("");
  const [countdown, setCountdown] = useState<number | null>(null);
  const searchParams = useSearchParams();
  const router = useRouter();

  useEffect(() => {
    const token = searchParams.get("jwt_token");
    if (!token) {
      setStatus("error");
      setMessage("No verification token found");
      return;
    }

    const verifyEmail = async () => {
      try {
        const baseUrl =
          process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";
        const response = await fetch(
          `${baseUrl}/verify-email?jwt_token=${token}`
        );
        const result = await response.json();

        if (response.ok && result.success) {
          setStatus("success");
          setMessage("Email verified successfully! You can now log in.");
        } else {
          setStatus("error");
          // Map backend error messages to user-friendly display messages
          const backendMessage = result.message || "Unknown error";
          setMessage(mapErrorMessage(backendMessage));
        }
      } catch {
        setStatus("error");
        setMessage("An error occurred during verification. Please try again.");
      }
    };

    verifyEmail();
  }, [searchParams]);

  // Automatic redirect effect with 10-second countdown
  useEffect(() => {
    if (status === "success" || status === "error") {
      setCountdown(10);

      const countdownInterval = setInterval(() => {
        setCountdown((prev) => {
          if (prev === null || prev <= 1) {
            clearInterval(countdownInterval);
            router.push("/login");
            return null;
          }
          return prev - 1;
        });
      }, 1000);

      return () => clearInterval(countdownInterval);
    }
  }, [status, router]);

  // Function to map backend error messages to user-friendly display messages
  const mapErrorMessage = (backendMessage: string): string => {
    switch (backendMessage) {
      case "This verification link has expired":
        return "This verification link has expired. Please sign up again to receive a new verification email.";
      case "This email has already been verified":
        return "This email has already been verified. You can now log in to your account.";
      case "This verification link is invalid or has expired":
        return "This verification link is invalid or has expired. Please sign up again to receive a new verification email.";
      case "An error occurred during verification. Please try again":
        return "An error occurred during verification. Please try again or contact support if the problem persists.";
      default:
        // Fallback error message for unexpected errors
        return "An unexpected error occurred during verification. Please try again or contact support if the problem persists.";
    }
  };

  const handleGoToLogin = () => {
    router.push("/login");
  };

  return (
    <div className="bg-background min-h-screen flex items-center justify-center p-6">
      <Card className="w-full max-w-lg">
        <CardHeader className="text-center">
          <div className="flex justify-center mb-6">
            {status === "loading" && (
              <div className="bg-blue-100 dark:bg-blue-900 p-4 rounded-full">
                <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
              </div>
            )}
            {status === "success" && (
              <div className="bg-green-100 dark:bg-green-900 p-4 rounded-full">
                <CheckCircle className="h-8 w-8 text-green-600" />
              </div>
            )}
            {status === "error" && (
              <div className="bg-red-100 dark:bg-red-900 p-4 rounded-full">
                <XCircle className="h-8 w-8 text-red-600" />
              </div>
            )}
          </div>
          <CardTitle className="text-2xl font-bold mb-2">
            {status === "loading" && "Verifying Email"}
            {status === "success" && "Email Verified Successfully!"}
            {status === "error" && "Verification Failed"}
          </CardTitle>
          <CardDescription className="text-base">
            {status === "loading" && "Verifying your email..."}
            {status === "success" &&
              "Your email has been successfully verified. You can now access your account."}
            {status === "error" &&
              "There was an issue verifying your email address."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Status Message */}
          {status === "success" && (
            <Alert className="border-green-500 bg-green-50 dark:bg-green-950">
              <Mail className="h-4 w-4 text-green-600" />
              <AlertDescription className="text-green-700 dark:text-green-300">
                Great! Your email address has been confirmed. You can now log in
                to your account.
                {countdown !== null && (
                  <div className="mt-2 text-sm">
                    Redirecting to login in {countdown} second
                    {countdown !== 1 ? "s" : ""}...
                  </div>
                )}
              </AlertDescription>
            </Alert>
          )}

          {status === "error" && (
            <Alert className="border-red-500 bg-red-50 dark:bg-red-950">
              <XCircle className="h-4 w-4 text-red-600" />
              <AlertDescription className="text-red-700 dark:text-red-300">
                {message ||
                  "The verification link may be invalid or expired. Please try signing up again."}
                {countdown !== null && (
                  <div className="mt-2 text-sm">
                    Redirecting to login in {countdown} second
                    {countdown !== 1 ? "s" : ""}...
                  </div>
                )}
              </AlertDescription>
            </Alert>
          )}

          {/* Action Buttons */}
          {status !== "loading" && (
            <div className="flex flex-col gap-3">
              {status === "success" && (
                <Button onClick={handleGoToLogin} className="w-full" size="lg">
                  <ArrowRight className="mr-2 h-4 w-4" />
                  Continue to Login
                </Button>
              )}

              {status === "error" && (
                <>
                  <Button
                    onClick={handleGoToLogin}
                    className="w-full"
                    size="lg"
                  >
                    Go to Login
                  </Button>
                  <Button
                    onClick={() => router.push("/login")}
                    variant="outline"
                    className="w-full"
                  >
                    Try Signing Up Again
                  </Button>
                </>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <VerifyEmailContent />
    </Suspense>
  );
}
