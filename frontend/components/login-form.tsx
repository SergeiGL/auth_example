"use client";

import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import Cookies from "js-cookie";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  GalleryVerticalEnd,
  Loader2,
} from "lucide-react";
import {
  initiateGoogleOAuth,
  isFromOAuthFallback,
  clearOAuthFallback,
  getStoredOAuthError,
  clearStoredOAuthError,
  getOAuthErrorMessage,
} from "@/lib/oauth";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";

// Google Icon Component
const GoogleIcon = ({ className }: { className?: string }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
  >
    <path
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      fill="#4285F4"
    />
    <path
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      fill="#34A853"
    />
    <path
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      fill="#FBBC05"
    />
    <path
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      fill="#EA4335"
    />
  </svg>
);

const FormSchema = z.object({
  email: z.string().email(),
  password: z.string().min(5),
});

export function LoginForm({
  className,
  ...props
}: React.ComponentProps<"div">) {
  const [isSignup, setIsSignup] = useState(false);
  const router = useRouter();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [oauthFallbackMessage, setOauthFallbackMessage] = useState<
    string | null
  >(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(FormSchema),
  });

  // Check for OAuth fallback on component mount
  useEffect(() => {
    if (isFromOAuthFallback()) {
      const storedError = getStoredOAuthError();
      if (storedError) {
        setOauthFallbackMessage(
          `Google sign-in failed: ${getOAuthErrorMessage(
            storedError
          )} You can try signing in with your email and password below.`
        );
        clearStoredOAuthError();
      } else {
        setOauthFallbackMessage(
          "Google sign-in encountered an issue. You can try signing in with your email and password below."
        );
      }
      clearOAuthFallback();
    }
  }, []);

  const handleGoogleSignIn = async () => {
    try {
      setGoogleLoading(true);
      setErrorMessage(null);
      setOauthFallbackMessage(null); // Clear any previous OAuth messages
      await initiateGoogleOAuth();
    } catch (error) {
      console.error("Google OAuth initiation failed:", error);
      setErrorMessage(
        "Failed to initiate Google sign-in. Please check your internet connection and try again, or use email/password authentication below."
      );
      setGoogleLoading(false);
    }
  };

  const onSubmit = async (data: { email: string; password: string }) => {
    const startTime = Date.now();
    setLoading(true);

    const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";
    const endpoint = isSignup ? `${baseUrl}/signup` : `${baseUrl}/login`;
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(data),
      });

      if (response.ok) {
        const result = await response.text();
        if (!isSignup) {
          // For login, the response is the JWT token as a string
          const token = result.replace(/"/g, ""); // Remove quotes if present
          Cookies.set("jwt", token, { expires: 1 });
          router.push("/profile");
        } else {
          // For signup, show success message
          setSuccessMessage("Please check your email to verify your account.");
        }
      } else {
        const errorText = await response.text();

        // For login errors, check if it's a password error or other error
        if (!isSignup) {
          const isPasswordError =
            errorText.toLowerCase().includes("password") ||
            errorText.toLowerCase().includes("incorrect") ||
            errorText.toLowerCase().includes("wrong");

          if (isPasswordError) {
            // Show password error message
            setErrorMessage(errorText);
          } else {
            // For other errors (user not found, not verified, etc.), redirect to signup
            setErrorMessage(
              "Account not found or not verified. Please sign up."
            );
            setTimeout(() => {
              setIsSignup(true);
              setErrorMessage(null);
            }, 2000);
          }
        } else {
          // For signup errors, just show the error
          setErrorMessage(errorText);
        }
      }
    } catch (error) {
      console.error("Error:", error);
      setErrorMessage("An error occurred. Please try again.");
    } finally {
      const endTime = Date.now();
      const duration = endTime - startTime;
      const remainingTime = 750 - duration;

      if (remainingTime > 0) {
        setTimeout(() => setLoading(false), remainingTime);
      } else {
        setLoading(false);
      }
    }
  };

  return (
    <div className={cn("flex flex-col gap-6", className)} {...props}>
      <form onSubmit={handleSubmit(onSubmit)}>
        <div className="flex flex-col gap-6">
          <div className="flex flex-col items-center gap-2">
            <a
              href="#"
              className="flex flex-col items-center gap-2 font-medium"
            >
              <div className="flex size-8 items-center justify-center rounded-md">
                <GalleryVerticalEnd className="size-6" />
              </div>
              <span className="sr-only">Sergei&apos;s Site</span>
            </a>
            <h1 className="text-xl font-bold">Welcome to Sergei&apos;s Site</h1>
            <div className="text-center text-sm">
              {isSignup ? "Already have an account?" : "Don't have an account?"}{" "}
              <button
                type="button"
                onClick={() => {
                  setIsSignup(!isSignup);
                  setErrorMessage(null);
                  setSuccessMessage(null);
                  setOauthFallbackMessage(null);
                }}
                className="underline underline-offset-4"
              >
                {isSignup ? "Login" : "Sign up"}
              </button>
            </div>
          </div>
          <div className="flex flex-col gap-6">
            <div className="grid gap-3">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="your.email@example.com"
                {...register("email")}
              />
              {errors.email && (
                <span className="text-red-500 text-sm">
                  This field is required
                </span>
              )}
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                placeholder="**************"
                {...register("password")}
              />
              {errors.password && (
                <span className="text-red-500 text-sm">
                  Password must be at least 5 characters
                </span>
              )}
            </div>

            {/* OAuth Fallback Message */}
            {oauthFallbackMessage && (
              <Alert className="border-amber-500 bg-amber-50 dark:bg-amber-950">
                <AlertCircle className="h-4 w-4 text-amber-500" />
                <AlertDescription className="text-amber-600 dark:text-amber-400">
                  {oauthFallbackMessage}
                </AlertDescription>
              </Alert>
            )}

            {/* Error Message */}
            {errorMessage && (
              <Alert className="border-red-500 bg-red-50 dark:bg-red-950">
                <AlertCircle className="h-4 w-4 text-red-500" />
                <AlertDescription className="text-red-600 dark:text-red-400">
                  {errorMessage}
                </AlertDescription>
              </Alert>
            )}

            {/* Success Message */}
            {successMessage && (
              <Alert className="border-green-500 bg-green-50 dark:bg-green-950">
                <CheckCircle2 className="h-4 w-4 text-green-500" />
                <AlertDescription className="text-green-600 dark:text-green-400">
                  {successMessage}
                </AlertDescription>
              </Alert>
            )}

            <Button
              type="submit"
              className="w-full"
              disabled={loading || googleLoading}
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {isSignup ? "Signing up..." : "Logging in..."}
                </>
              ) : isSignup ? (
                "Sign up"
              ) : (
                "Login"
              )}
            </Button>

            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-background px-2 text-muted-foreground">
                  Or
                </span>
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={handleGoogleSignIn}
              disabled={loading || googleLoading}
            >
              {googleLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Connecting to Google...
                </>
              ) : (
                <>
                  <GoogleIcon className="mr-2 h-4 w-4" />
                  Sign in with Google
                </>
              )}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
